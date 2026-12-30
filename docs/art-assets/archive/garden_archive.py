"""潮见岛庭园增补版。用 Blender 后台运行，指定独立的空暂存目录。

blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P garden_archive.py -- build SOURCE STAGE
node garden-catalog.mjs SOURCE STAGE
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P garden_archive.py -- check STAGE

SOURCE 含 manifest.json、自包含 GLB 2.0 和缩略图。保留原件、烘焙网格和场景采集静帧。
所有展示变换都在集合实例上，编辑集合、GLB 挂点和原始米制坐标保持不动。
"""
import json
import math
import re
import struct
import sys
import uuid
from itertools import product
from tempfile import TemporaryDirectory
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

import bpy
import numpy as np
from mathutils import Vector

ALL = "00-garden-all.blend"
TITLE = "00  潮见岛庭园图鉴"
VOLUMES = {
    "B": ("02-lamps.blend", "灯具与接待檐", str(uuid.uuid5(uuid.NAMESPACE_URL, "bor-onsen/02/lamps"))),
    "C": ("03-island-scenery.blend", "植被、车站与远景", "2563620d-655b-5c00-8576-026e77409f4a"),
    "D": ("04-terrain-samples.blend", "道路、挖坑与成池", "657cbb8b-e107-577a-b7f0-f40ae0478676"),
    "E": ("05-island-map.blend", "潮见岛实景", "a4c75d9b-18b8-5c80-9d52-27ce46d63bf8"),
    "G": ("07-garden.blend", "可放置庭院", str(uuid.uuid5(uuid.NAMESPACE_URL, "bor-onsen/07/garden"))),
}
NOTES = "潮见岛庭园 ｜ 使用说明"
VIEW = "00  分册总览"
TYPE = {"B": "布景道具", "C": "程序网格", "D": "铺装样例", "E": "场景快照", "G": "庭院装饰"}
CATALOGS = "blender_assets.cats.txt"


def require(valid, message):
    if not valid:
        raise ValueError(message)


def input_file(source, name):
    path = (source / name).resolve()
    require(path.is_relative_to(source) and path.is_file(), f"源件路径无效 {name}")
    return path


def glb_stats(path):
    """Compare the import with the captured triangle, UV and vertex-color channels."""
    with path.open("rb") as f:
        tag, version, n, size, kind = struct.unpack("<4sIII4s", f.read(20))
        require((tag, version, n, kind) == (b"glTF", 2, path.stat().st_size, b"JSON"), path)
        gltf = json.loads(f.read(size))
    for item in gltf.get("images", []) + gltf.get("buffers", []):
        require(not item.get("uri") or item["uri"].startswith("data:"), f"{path} 引用了库外文件")
    count = tri = colors = uv = 0
    for node in gltf["nodes"]:
        if "mesh" not in node:
            continue
        count += 1
        prims = gltf["meshes"][node["mesh"]]["primitives"]
        for p in prims:
            require(p.get("mode", 4) == 4, f"{path} 只接受三角网格")
            tri += gltf["accessors"][p.get("indices", p["attributes"]["POSITION"])]["count"] // 3
        colors += any("COLOR_0" in p["attributes"] for p in prims)
        uv += max(sum(k.startswith("TEXCOORD_") for k in p["attributes"]) for p in prims)
    return count, tri, colors, uv


def archival_glb(path, work):
    """Keep original glTF tangent values without editing geometry or any source file.

    Blender's glTF importer rebuilds shading tangents from UVs. Expose the source
    VEC4 as two attributes in a transient GLB. They reference the same bytes,
    and follow the importer's vertex mapping even with indexed or split meshes.
    """
    raw = path.read_bytes()
    size, = struct.unpack_from("<I", raw, 12)
    gltf = json.loads(raw[20:20+size])
    tangent_meshes = set()
    materials = gltf.get("materials", [])
    for mat in materials:
        extras = mat.setdefault("extras", {})
        extras["glTF_alphaMode"] = mat.get("alphaMode", "OPAQUE")
        if extras["glTF_alphaMode"] == "MASK":
            extras["glTF_alphaCutoff"] = float(mat.get("alphaCutoff", .5))
        extras["glTF_normalTexture"] = int("normalTexture" in mat)
    for mesh_index, mesh in enumerate(gltf["meshes"]):
        for prim in mesh["primitives"]:
            attrs = prim["attributes"]
            if "TANGENT" not in attrs:
                continue
            tangent_meshes.add(mesh_index)
            src = gltf["accessors"][attrs["TANGENT"]]
            require(src["type"] == "VEC4" and src["componentType"] == 5126 and
                    "bufferView" in src and "sparse" not in src, f"{path} 的切线格式不支持")
            view = gltf["bufferViews"][src["bufferView"]]
            stride = view.get("byteStride", 16)
            start = view.get("byteOffset", 0) + src.get("byteOffset", 0)
            length = (src["count"] - 1) * stride + 16
            require(src.get("byteOffset", 0) + length <= view["byteLength"], f"{path} 的切线范围异常")
            i = len(gltf["bufferViews"])
            gltf["bufferViews"].append(dict(buffer=view["buffer"], byteOffset=start,
                                            byteLength=length, byteStride=stride, target=34962))
            for key, kind, offset in [("_GLTF_TANGENT_XYZ", "VEC3", 0), ("_GLTF_TANGENT_W", "SCALAR", 12)]:
                require(key not in attrs, f"{path} 已有同名属性 {key}")
                attrs[key] = len(gltf["accessors"])
                gltf["accessors"].append(dict(bufferView=i, byteOffset=offset, componentType=5126,
                                               type=kind, count=src["count"]))
    expected = sum(n.get("mesh") in tangent_meshes for n in gltf["nodes"])
    payload = json.dumps(gltf, ensure_ascii=False, separators=(",", ":")).encode("utf8")
    payload += b" " * (-len(payload) % 4)
    unchanged = raw[20+size:]
    target = Path(work) / path.name
    target.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 20 + len(payload) + len(unchanged),
                                   len(payload), b"JSON") + payload + unchanged)
    return target, expected


def check_shading(code, meshes):
    """Verify source tangent channels, alpha clip thresholds and non-color normal maps."""
    total = 0
    for obj in meshes:
        mesh = obj.data
        xyz, sign = [mesh.attributes.get(k) for k in ("_GLTF_TANGENT_XYZ", "_GLTF_TANGENT_W")]
        if xyz or sign:
            require(xyz and sign and len(mesh.uv_layers) and xyz.domain == sign.domain == "POINT",
                    f"{code} 切线或 UV 不完整")
            t = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
            w = np.empty(len(mesh.vertices), dtype=np.float32)
            xyz.data.foreach_get("vector", t)
            sign.data.foreach_get("value", w)
            # In mixed meshes Blender initializes absent per-primitive attributes with zero.
            valid = abs(w) == 1
            require(valid.any() and np.all(valid | (w == 0)) and
                    np.allclose(np.linalg.norm(t.reshape(-1, 3)[valid], axis=1), 1, atol=1e-3),
                    f"{code} 切线长度或手性错误")
            total += 1
    for mat in {m for obj in meshes for m in obj.data.materials if m}:
        nodes = list(mat.node_tree.nodes) if mat.node_tree else []
        if mat.get("glTF_normalTexture"):
            normal_maps = [n for n in nodes if n.type == "NORMAL_MAP" and n.space == "TANGENT"]
            require(any(n.outputs["Normal"].is_linked and n.inputs["Color"].is_linked for n in normal_maps),
                    f"{code} 切线法线未接入 {mat.name}")
            for node in normal_maps:
                for link in node.inputs["Color"].links:
                    tex = link.from_node
                    if tex.type == "TEX_IMAGE":
                        require(tex.image.colorspace_settings.is_data, f"{code} 法线图颜色空间错误")
        if mat.get("glTF_alphaMode") == "MASK":
            cutoff = mat.get("glTF_alphaCutoff", .5)
            if 0 < cutoff <= 1:
                require(any(n.type == "MATH" and n.operation == "LESS_THAN" and
                            abs(n.inputs[1].default_value - cutoff) < 1e-5 and n.outputs[0].is_linked
                            for n in nodes), f"{code} 未保留裁切阈值 {mat.name}")
    return total


def bounds(meshes):
    lo, hi = np.full(3, np.inf), np.full(3, -np.inf)
    for o in meshes:
        coords = np.empty(len(o.data.vertices) * 3, dtype=np.float32)
        o.data.vertices.foreach_get("co", coords)
        matrix = np.asarray(o.matrix_world)
        verts = coords.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3]
        lo, hi = np.minimum(lo, verts.min(0)), np.maximum(hi, verts.max(0))
    require(np.isfinite([lo, hi]).all(), "网格坐标异常")
    return lo, hi


def counts(group):
    meshes = [o.data for o in group.all_objects if o.type == "MESH"]
    return [len(meshes), sum(len(m.loop_triangles) for m in meshes), sum(len(m.vertices) for m in meshes)]


def collect(parent, name):
    c = bpy.data.collections.new(name)
    parent.children.link(c)
    return c


def add(group, name, data=None):
    obj = bpy.data.objects.new(name, data)
    group.objects.link(obj)
    return obj


def layer_name(obj):
    parent = obj
    while parent:
        if parent.get("layer"):
            return str(parent["layer"])
        parent = parent.parent
    return "岛上布景"


def material_info(code, meshes, live=False):
    materials = {s.material for obj in meshes for s in obj.material_slots if s.material}
    rows = []
    for mat in sorted(materials, key=lambda m: m.name):
        nodes = list(mat.node_tree.nodes) if mat.node_tree else []
        tex = {n.image for n in nodes if n.type == "TEX_IMAGE" and n.image}
        vc = any(n.type in {"VERTEX_COLOR", "ATTRIBUTE"} for n in nodes)
        rows.append([code, mat.name, "是" if vc else "否", len(tex),
                     "\n".join(f"{im.name}  ({im.colorspace_settings.name})"
                               for im in sorted(tex, key=lambda im: im.name)) or None])
        if live:
            rows[-1].extend(["是" if mat.get("glTF_normalTexture") else "否",
                             mat.get("glTF_alphaMode", "OPAQUE"), mat.get("glTF_alphaCutoff")])
    return rows


def capture(scene, source, info, catalog, data):
    code, ident = info["id"], info["object"]
    glb, thumb = [input_file(source, info[k]) for k in ("file", "image")]
    expected = glb_stats(glb)
    previous, old_groups = set(bpy.data.objects), set(bpy.data.collections)
    bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection
    with TemporaryDirectory(prefix="onsen-import-") as work:
        src, tangents = archival_glb(glb, work) if data["live"] else (glb, 0)
        bpy.ops.import_scene.gltf(filepath=str(src), merge_vertices=False, import_pack_images=True,
                                  import_shading="NORMALS")
    nodes = [o for o in bpy.data.objects if o not in previous]
    temporary = set(bpy.data.collections) - old_groups
    meshes = [o for o in nodes if o.type == "MESH"]
    require(meshes and all(o.type in {"MESH", "EMPTY"} for o in nodes), f"{code} 应为静态模型")
    bpy.context.view_layer.update()
    require(check_shading(code, meshes) == tangents, f"{code} 原始切线通道遗漏")
    lo, hi = bounds(meshes)
    slug = ident.removeprefix(code + "_")
    group = collect(scene.collection, f"{code}  {info['name']}  {slug}")
    top = [o for o in nodes if not o.parent]
    # Only reuse an identity root. Never reset a pre-existing pivot or recenter the mesh.
    if len(top) == 1 and top[0].name == ident and np.allclose(top[0].matrix_world, np.eye(4)):
        root = top[0]
    else:
        for obj in top:
            if obj.name == ident:
                obj.name = ident + "_part"
        root = add(group, ident)
        root.empty_display_size = min(0.15, max(0.015, max(hi - lo) / 5))
        for o in top:
            o.parent = root
    require(root.name == ident, f"{code} 根对象名重复或过长")
    for owner in (group, root):
        owner["模型编号"] = code
        owner["中文名称"] = info["name"]
        owner["项目来源"] = info["source"]
        owner["编辑提示"] = info["edit"]
        if info.get("runtime"):
            owner["运行标识"] = info["runtime"]
        if info.get("key"):
            owner["放置标识"] = info["key"]
    layers = {}
    for o in nodes:
        for parent in list(o.users_collection):
            parent.objects.unlink(o)
        target = group
        if code.startswith("E") and o != root:
            name = layer_name(o)
            if name not in layers:
                layers[name] = collect(group, name)
            target = layers[name]
        target.objects.link(o)
        if o.type == "MESH" and not o.data.materials:
            raise ValueError(f"{code} 无材质 {o.name}")
    for c in temporary:
        bpy.data.collections.remove(c)
    bpy.context.view_layer.update()
    require(np.allclose(bounds(meshes), [lo, hi], atol=1e-5), f"{code} 原点或尺寸发生偏移")
    n, t, v = counts(group)
    nc = sum(bool(o.data.color_attributes) for o in meshes)
    nuv = sum(len(o.data.uv_layers) for o in meshes)
    require((n, t, nc, nuv) == expected, f"{code} 网格、面数、顶点色或 UV 不符 {(n,t,nc,nuv)} / {expected}")
    props = {k: info[k] for k in ("id", "name", "object", "use", "source", "edit", "image", "key", "runtime") if k in info}
    if data["live"] and info.get("runtime"):
        props["original"] = f"庭园源件/{code}.glb"
        props["baked"] = f"低模烘焙/{code}.glb"
    if code.startswith("E") and info.get("frame"):
        props["frame"] = info["frame"]
    if code == "D08":
        props["type"] = "草地样例"
    if code.startswith("D") and 9 <= int(code[1:]) <= 13:
        props["type"] = "开挖样例"
    props.update(slug=slug, type=info.get("type", props.get("type", TYPE[code[0]])), book=catalog["name"],
                 file=catalog["file"], scene=scene.name, collection=group.name, n=n, t=t, v=v,
                 colors=nc, uvs=nuv, tangents=tangents, size=(hi - lo).round(4).tolist(), center=((hi + lo) / 2).tolist())
    for owner in (group, root):
        owner["模型类型"] = props["type"]
    data["models"].append(props)
    data["materials"].extend(material_info(code, meshes, data["live"]))
    for name, sub in sorted(layers.items()):
        instances = [o.get("instances") for o in sub.all_objects if o.type == "MESH"]
        data["layers"].append([code, sub.name, sum(instances) if instances and all(instances) else None, *counts(sub)])
    readable_names = {
        "Hanging_Oxidized_Copper_Atlas": "灯笼上盖与吊环",
        "Hanging_Paper_SoftGlow_Atlas": "暖纸灯罩与骨架纹理",
        "Hanging_Surface_Atlas": "灯笼下盖与流苏",
        "Static_Oxidized_Copper_Atlas": "固定挂钩与柱脚金属",
        "Static_Surface_Atlas": "立柱、横梁与石基",
        "Lamp_Assembly": "整灯父级",
        "Lantern_Pivot_HangPoint": "灯笼悬挂转轴",
        "B04_reception": "接待檐、柜台与灯笼",
    }
    for obj in nodes:
        if code.startswith("E") and (obj.type == "MESH" or obj == root):
            continue
        mesh = obj.data if obj.type == "MESH" else None
        detail = (readable_names.get(obj.name) or obj.get("part") or obj.get("label") or obj.get("layer") or
                  (info["name"] if obj == root else obj.name))
        data["parts"].append([code, info["name"], obj.name, str(detail), "网格" if mesh else "空物体",
                              len(mesh.vertices) if mesh else None, len(mesh.loop_triangles) if mesh else None,
                              len(mesh.uv_layers) if mesh else None, mesh.name if mesh else None])
        for vg in obj.vertex_groups:
            data["groups"].append([code, info["name"], obj.name, vg.name, "源件顶点组", info["edit"]])
    group.asset_mark()
    group.asset_data.catalog_id = catalog["uuid"]
    group.asset_data.description = f"{info['use']}  {info['edit']}"
    group.asset_data.tags.new(code)
    group.asset_data.tags.new(info["name"])
    with bpy.context.temp_override(id=group):
        bpy.ops.ed.lib_id_load_custom_preview(filepath=str(thumb))
    require(group.preview and min(group.preview.image_size) >= 48, f"{code} 缺少集合预览")
    print(f"归档 {code} {n} 个网格，{t} 个三角面，{nc} 个顶点色网格", flush=True)


def lighting(scene, helper, target, width, elevation):
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.length_unit = "METERS"
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1200
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new("柔光")
    scene.world.color = (0.68, 0.74, 0.75)
    for name, power, xyz in (("左前暖光", 2.1, (-4, -5, 8)), ("后侧补光", 0.65, (3, 4, 6))):
        light = bpy.data.lights.new(name, "SUN")
        light.energy, light.angle = power, 0.27
        sun = add(helper, name, light)
        sun.location = target + Vector(xyz)
        sun.rotation_euler = Vector(xyz).to_track_quat("Z", "Y").to_euler()
    elev, yaw = math.radians(elevation), math.radians(24)
    normal = Vector((math.sin(yaw) * math.cos(elev), -math.cos(yaw) * math.cos(elev), math.sin(elev)))
    rotation = normal.to_track_quat("Z", "Y")
    camera = bpy.data.cameras.new("正交总览")
    camera.type = "ORTHO"
    camera.ortho_scale = width
    camera.clip_start, camera.clip_end = 0.01, 1000.0
    scene.camera = add(helper, scene.name[:2] + "  总览相机", camera)
    scene.camera.rotation_euler = rotation.to_euler()
    scene.camera.location = target + normal * (width * 2 + 30)
    return rotation


def ink(name, color):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    if mat.node_tree is None:
        mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    out, shader = nodes.new("ShaderNodeOutputMaterial"), nodes.new("ShaderNodeEmission")
    shader.inputs["Color"].default_value = (*color, 1.0)
    mat.node_tree.links.new(shader.outputs[0], out.inputs["Surface"])
    return mat


def make_gallery(scene, models, master=False):
    """Show collection instances in a camera-aligned contact sheet. Edit layers stay at 1:1."""
    bpy.context.window.scene = scene
    helper = collect(scene.collection, "相机与照明")
    base = scene.view_layers[0]
    if models[0]["id"].startswith("E"):
        # The ocean reaches 120 m past the island. Frame the playable centre.
        model = models[0]
        center = Vector(model["center"])
        if max(model["size"][:2]) > 180:
            center.z = 0
            width = 1.95 * max(model["size"][0] - 240, model["size"][1] - 240, 20)
        else:
            width = 1.95 * max(model["size"])
        lighting(scene, helper, center, width, 56)
        if "frame" in model:
            # The two stills share one set of meshes. Timeline markers switch only the camera.
            wide = scene.camera
            frame = model["frame"]
            x, y, z = frame["focus"]
            yaw, tilt = math.radians(frame["yaw"]), math.radians(frame["tilt"])
            normal = Vector((math.sin(yaw) * math.cos(tilt), -math.cos(yaw) * math.cos(tilt), math.sin(tilt)))
            camera = wide.data.copy()
            camera.ortho_scale = frame["height"] * scene.render.resolution_x / scene.render.resolution_y
            detail = add(helper, "05  庭园近景", camera)
            detail.rotation_euler = normal.to_track_quat("Z", "Y").to_euler()
            detail.location = Vector((x, -z, y)) + 23 * normal
            scene.timeline_markers.new("庭园近景", frame=1).camera = detail
            scene.timeline_markers.new("主岛全景", frame=2).camera = wide
            scene.frame_start, scene.frame_end = 1, 2
            scene.camera = detail
        base.name = model["id"] + "  " + model["name"]
        return
    display = collect(scene.collection, "展示辅助  仅陈列实例与编号")
    base.name = VIEW if not master else "00  庭园总览"
    cols = max(1, round(math.sqrt(len(models) * 1.30)))
    if len(models) in (7, 8):
        cols = 4
    elif master and len(models) == 32:
        cols = 7
    rows = math.ceil(len(models) / cols)
    dx, dy = 3.1, 2.5
    width = max(dx * cols, dy * rows * 1.6) * 1.04
    rot = lighting(scene, helper, Vector(), width, 36)
    panel = bpy.data.meshes.new("图鉴底板")
    panel.from_pydata([(-1.49, -1.19, 0), (1.49, -1.19, 0), (1.49, 1.19, 0), (-1.49, 1.19, 0)],
                      [], [[0, 1, 2, 3]])
    panel.materials.append(ink("暖白纸", (0.87, 0.89, 0.84)))
    text_color = ink("松墨", (0.022, 0.115, 0.105))
    for i, m in enumerate(models):
        code = m["id"]
        group = bpy.data.collections[m["collection"]]
        row_size = min(cols, len(models) - i // cols * cols)
        x = (i % cols - (row_size - 1) / 2) * dx
        y = ((rows - 1) / 2 - i // cols) * dy
        half = [v / 2 for v in m["size"]]
        corners = [rot.inverted() @ Vector(pt) for pt in product(*[(-a, a) for a in half])]
        w, h = [max(abs(v[k]) for v in corners) for k in (0, 1)]
        s = min(1.33 / max(w, 1e-6), 0.92 / max(h, 1e-6))
        inst = add(display, "陈列  " + code)
        inst.instance_type, inst.instance_collection = "COLLECTION", group
        inst.location = rot @ Vector((x, y + 0.10, 0)) - Vector(m["center"]) * s
        inst.scale = (s, s, s)
        inst.empty_display_size = 0.02
        plate = add(display, "底板  " + code, panel)
        plate.rotation_euler, plate.location = rot.to_euler(), rot @ Vector((x, y, -5))
        font = bpy.data.curves.new("编号  " + code, "FONT")
        font.body, font.size = code, 0.23
        font.align_x, font.align_y = "CENTER", "CENTER"
        font.materials.append(text_color)
        label = add(display, "编号  " + code, font)
        label.rotation_euler, label.location = rot.to_euler(), rot @ Vector((x, y - 0.986, 2.2))
        for obj in (plate, label):
            obj.hide_select = True
        if not master:
            base.layer_collection.children[group.name].exclude = True
            layer = scene.view_layers.new(code + "  " + m["name"])
            layer.use = False
            for child in layer.layer_collection.children:
                child.exclude = child.collection not in (group, helper)
            layer.active_layer_collection = layer.layer_collection.children[group.name]
            # Numpad period frames all selected source meshes immediately.
            for o in group.all_objects:
                if o.type == "MESH":
                    o.select_set(True, view_layer=layer)
                    if not layer.objects.active:
                        layer.objects.active = o
    bpy.context.window.view_layer = base


def note(models, live=False):
    doc = bpy.data.texts.get(NOTES) or bpy.data.texts.new(NOTES)
    doc.clear()
    doc.use_fake_user = True
    edition = "低模与开挖样例" if live else "20261226 模型库增补版"
    doc.write(f"潮见岛庭园    {edition}\n\n"
              "总览按展示尺寸陈列。用右上角的场景菜单选分册，再用视图层菜单选编号。\n"
              "单件视图层显示原尺寸网格。按小键盘句点聚焦，按小键盘 0 回到总览相机。\n"
              "选中网格按 Tab 编辑。若需查看挂点或网格线，在视图右上角打开叠加层。\n"
              "坐标以米为单位，游戏 (X, Y, Z) 在 Blender 中是 (X, −Z, Y)。\n"
              "场景静帧仅用于查看和编辑。修改不会写回游戏或其他分册。\n\n")
    if live:
        doc.write("本册来自「低模图鉴源件」。B、C、G 的游戏资源与「低模烘焙」目录中的同编号成品一致。\n"
                  "「庭园源件」保留烘焙前模型。「潮见岛庭园」是独立的原版图鉴。D、E 是本轮场景采集。\n\n")
    if any(m.get("tangents") for m in models):
        doc.write("原始 glTF 切线保存于网格属性 _GLTF_TANGENT_XYZ 和 _GLTF_TANGENT_W，按原件 Y 向上读取。\n"
                  "材质预览由 Blender 依据 UV 和自定义法线计算切线。透明裁切阈值在材质自定义属性中。\n\n")
    for m in models:
        doc.write(f"{m['id']}  {m['name']}    {m['object']}    {m['scene']}\n"
                  f"    {m['use']}  {m['edit']}\n")


def save(path, scene, models, live=False):
    bpy.context.window.scene = scene
    bpy.context.window.view_layer = scene.view_layers[0]
    note(models, live)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "TEXT_EDITOR":
                area.spaces.active.text = bpy.data.texts[NOTES]
            if area.type == "VIEW_3D" and screen == bpy.context.screen:
                space = area.spaces.active
                space.camera = scene.camera
                space.region_3d.view_perspective = "CAMERA"
                space.region_3d.view_camera_zoom = 10
                space.shading.type = "MATERIAL"
                space.shading.use_scene_world = False
                space.shading.use_scene_lights = False
                space.overlay.show_overlays = False
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(path), compress=True, check_existing=False)


def build(source, stage):
    infos = json.loads((source / "manifest.json").read_text(encoding="utf-8-sig"))["models"]
    require(len(infos) == len({m["id"] for m in infos}) > 0, "请检查模型编号")
    require(len(infos) == len({m["object"] for m in infos}), "请检查根对象名")
    for m in infos:
        require(re.fullmatch("[BCDEG][0-9]{2,}", m["id"]) and
                all(m[k] for k in ("name", "object", "source", "use", "edit")), f"资料不完整 {m}")
    stage.mkdir(parents=True, exist_ok=True)
    require(not any(stage.iterdir()), "请使用空暂存目录，避免覆盖已有模型")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    master = bpy.context.scene
    master.name = TITLE
    data = dict(models=[], catalog=[], parts=[], layers=[], groups=[], materials=[],
                master=ALL, blender=bpy.app.version_string,
                live=any(m.get("runtime") or m["id"].startswith("B") for m in infos))
    for key, (filename, book, uid) in VOLUMES.items():
        part = sorted((m for m in infos if m["id"][0] == key), key=lambda m: m["id"])
        if not part:
            continue
        if data["live"]:
            book = {"C": "花草、树木与离岛", "D": "铺装、草皮与开挖"}.get(key, book)
        catalog = dict(id=key, name=book, file=filename, uuid=uid)
        data["catalog"].append(catalog)
        scene = bpy.data.scenes.new(filename[:2] + "  " + book)
        bpy.context.window.scene = scene
        for info in part:
            capture(scene, source, info, catalog, data)
        make_gallery(scene, [m for m in data["models"] if m["file"] == filename])
    make_gallery(master, [m for m in data["models"] if m["id"][0] != "E"], master=True)
    for image in bpy.data.images:
        if image.source == "FILE" and not image.packed_file:
            image.pack()
    save(stage / ALL, master, data["models"], data["live"])
    for chapter in data["catalog"]:
        subset = [m for m in data["models"] if m["file"] == chapter["file"]]
        bpy.ops.wm.open_mainfile(filepath=str(stage / ALL), use_scripts=False)
        scene = bpy.data.scenes[subset[0]["scene"]]
        bpy.context.window.scene = scene
        for c in bpy.data.collections:
            if c.asset_data:
                c.asset_clear()
        for other in list(bpy.data.scenes):
            if other != scene:
                bpy.data.scenes.remove(other)
        bpy.data.orphans_purge(do_recursive=True)
        save(stage / chapter["file"], scene, subset, data["live"])
    lines = ["VERSION 1", ""]
    for c in data["catalog"]:
        name = c["file"][:2] + "  " + c["name"]
        lines.append(f"{c['uuid']}:{name}:{name}")
    (stage / CATALOGS).write_text("\n".join(lines) + "\n", encoding="utf8")
    (stage / "archive.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf8")


def check_xlsx(stage, data):
    """Read-only OOXML pass in addition to reopening the workbook in the Node builder."""
    names = ["模型对照", "分册用途", "独立模型部件", "顶点组", "整岛分层", "材质与贴图"]
    fields = "id name object use type file scene edit n t".split()
    records = [[*(m[k] for k in fields), *m["size"], m["source"], m.get("key")] for m in data["models"]]
    if data.get("live"):
        for row, m in zip(records, data["models"]):
            row.extend([m.get("runtime"), m["tangents"], m.get("original"), m.get("baked")])
    tables = [records, data["books"], data["parts"], data["groups"], data["layers"], data["materials"]]
    expected = [(s, t) for s, t in zip(names, tables) if t]
    with ZipFile(stage / "model-index.xlsx") as book:
        def xml(name):
            return ElementTree.fromstring(book.read("xl/" + name + ".xml"))

        strings = (["".join(v.itertext()) for v in xml("sharedStrings")]
                   if "xl/sharedStrings.xml" in book.namelist() else [])
        wb = xml("workbook")
        require([s.get("name") for s in wb.findall(".//{*}sheet")] == [e[0] for e in expected], "工作表次序")
        require(all(v.get("activeTab", "0") == "0" for v in wb.findall(".//{*}workbookView")), "打开工作表")
        for i, (name, rows) in enumerate(expected, 1):
            sheet = xml(f"worksheets/sheet{i}")
            order = [e.tag.split("}")[-1] for e in sheet]
            prior = -1
            for tag in ("sheetViews", "sheetFormatPr", "cols", "sheetData", "hyperlinks", "printOptions",
                        "pageMargins", "pageSetup", "drawing", "tableParts"):
                if tag in order:
                    require(order.count(tag) == 1 and order.index(tag) > prior, f"{name} 中 {tag} 顺序错误")
                    prior = order.index(tag)
            for view in sheet.findall(".//{*}sheetView"):
                panes = view.findall("{*}pane")
                require(len(panes) <= 1, f"{name} 冻结窗格重复")
                if not panes or panes[0].get("ySplit") != "1" or panes[0].get("xSplit") != "2":
                    print(f"提示  {name}  未同时保存双向冻结")
            saved = sheet.findall(".//{*}sheetData/{*}row")[1:]
            require(len(saved) == len(rows), f"{name} 行数不符")
            for row, expected_row in zip(saved, rows):
                actual = [None] * len(expected_row)
                for c in row:
                    t = c.get("t", "n")
                    require(t != "e" and c.find("{*}f") is None, f"{name} {c.get('r')} 出现意外公式或错误")
                    raw = c.findtext("{*}v")
                    if t == "s":
                        val = strings[int(raw)]
                    elif t == "inlineStr":
                        val = "".join(c.find("{*}is").itertext())
                    else:
                        val = float(raw) if t == "n" and raw else raw
                    actual[ord(c.get("r")[0]) - 65] = val if val != "" else None
                require(actual == expected_row, f"{name} 第 {row.get('r')} 行与图鉴不符")
            print(f"核对  {name}  {len(rows)} 条")


def check(stage):
    page = (stage / "index.html").read_text(encoding="utf8")
    data, _ = json.JSONDecoder().raw_decode(page.split("const data=", 1)[1])
    require(set(data["pics"]) == {m["id"] for m in data["models"]}, "缺少缩略图")
    check_xlsx(stage, data)
    catalogs = {a[0]: a[1] for line in (stage / CATALOGS).read_text(encoding="utf8").splitlines()
                if len(a := line.split(":")) == 3}
    files = [ALL] + [c["file"] for c in data["catalog"]]
    require([p[1] for p in data["books"]] == files, "分册文件的次序有误")
    require(set(files) == {p.name for p in stage.glob("*.blend")}, "分册文件缺失或重复")
    for file in files:
        master = file == ALL
        models = [m for m in data["models"] if master or m["file"] == file]
        bpy.ops.wm.open_mainfile(filepath=str(stage / file), use_scripts=False)
        require(bpy.context.scene.name == (TITLE if master else models[0]["scene"]), f"{file} 启动场景")
        require(len(bpy.data.scenes) == (len(files) if master else 1), f"{file} 场景数量")
        require(all(s.camera and s.unit_settings.system == "METRIC" for s in bpy.data.scenes), "相机与单位")
        require(not any(lib.users for lib in bpy.data.libraries), f"{file} 有外部依赖")
        require(all(i.packed_file and i.packed_file.size for i in bpy.data.images if i.source == "FILE"), "贴图未内嵌")
        require(sum(bool(c.asset_data) for c in bpy.data.collections) == (len(models) if master else 0), "资产数量")
        require(bpy.data.texts.get(NOTES), "缺少使用说明")
        for m in models:
            code = m["id"]
            scene, group = bpy.data.scenes[m["scene"]], bpy.data.collections[m["collection"]]
            root = bpy.data.objects[m["object"]]
            require(root["模型编号"] == group["模型编号"] == code, f"{code} 编号")
            if m.get("runtime"):
                require(root.get("运行标识") == group.get("运行标识") == m["runtime"], f"{code} 运行标识")
            require(not root.parent and np.allclose(root.matrix_world, np.eye(4))
                    and group.instance_offset.length < 1e-6, f"{code} 原点")
            require(root.name in scene.objects and root.name in group.all_objects, f"{code} 编辑集合")
            require(counts(group) == [m["n"], m["t"], m["v"]], f"{code} 网格统计")
            meshes = [o for o in group.all_objects if o.type == "MESH"]
            require(sum(bool(o.data.color_attributes) for o in meshes) == m["colors"] and
                    sum(len(o.data.uv_layers) for o in meshes) == m["uvs"], f"{code} 顶点色或 UV")
            require(check_shading(code, meshes) == m.get("tangents", 0), f"{code} 切线属性丢失")
            require(material_info(code, meshes, data.get("live", False)) == [r for r in data["materials"] if r[0] == code], f"{code} 材质")
            for obj in meshes:
                for mat in obj.data.materials:
                    if not mat.node_tree:
                        continue
                    for node in mat.node_tree.nodes:
                        if node.type in {"ATTRIBUTE", "VERTEX_COLOR", "TEX_IMAGE"}:
                            require(any(out.is_linked for out in node.outputs), f"{code} 材质节点未连接")
            if "frame" in m:
                bpy.context.window.scene = scene
                frame = m["frame"]
                x, y, z = frame["focus"]
                focus = Vector((x, -z, y))
                scene.frame_set(1)
                detail = scene.camera
                axis = detail.matrix_world.to_quaternion() @ Vector((0, 0, -1))
                require((detail.location + axis * 23 - focus).length < 1e-4, f"{code} 特写对焦")
                height = detail.data.ortho_scale * scene.render.resolution_y / scene.render.resolution_x
                require(abs(height - frame["height"]) < 1e-4, f"{code} 特写取景范围")
                scene.frame_set(2)
                require(scene.camera != detail and scene.camera.data.ortho_scale > detail.data.ortho_scale,
                        f"{code} 两个机位没有切换")
                scene.frame_set(1)
            require(any(layer.name.startswith(code) and not layer.layer_collection.children[group.name].exclude
                        for layer in scene.view_layers), f"{code} 找不到编辑视图层")
            if master:
                require(catalogs.get(group.asset_data.catalog_id) == scene.name, f"{code} 分类")
                require(group.preview and min(group.preview.image_size) >= 48, f"{code} 缩略图")
            for part in data["parts"]:
                if part[0] == code:
                    o = group.all_objects[part[2]]
                    if part[4] == "空物体":
                        require(o.type == "EMPTY", f"{code} 挂点")
                    else:
                        mesh = o.data
                        require(part[5:] == [len(mesh.vertices), len(mesh.loop_triangles),
                                             len(mesh.uv_layers), mesh.name], f"{code} 部件 {o.name}")
            for key, _, obj, vg, *_ in data["groups"]:
                if key == code:
                    require(vg in group.all_objects[obj].vertex_groups, f"{code} 顶点组 {vg}")
            for key, layer, _, *values in data["layers"]:
                if key == code:
                    require(counts(group.children[layer]) == values, f"{code} 分层 {layer}")
        print(f"通过  {file}  {len(models)} 项，{len(bpy.data.images)} 张贴图", flush=True)


if __name__ == "__main__":
    require(bpy.app.background, "请使用 Blender 后台模式")
    action, *args = sys.argv[sys.argv.index("--") + 1:]
    {"build": build, "check": check}[action](*(Path(s).resolve() for s in args))
