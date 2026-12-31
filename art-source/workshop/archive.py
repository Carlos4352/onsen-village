"""Blender 4.2 --background --factory-startup --python-exit-code 1 --python art-source/workshop/archive.py"""
import json
import math
import os
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

out = Path(__file__).resolve().parents[2] / '本地交付' / '手作烘焙'
mounts = json.loads((out / 'mounts.json').read_text('utf-8'))
counts = json.loads((out / 'counts.json').read_text('utf-8'))
convert = Matrix.Rotation(math.pi / 2, 4, 'X')
pairs = {'Lip': 'Kettle', 'Pestle': 'Mortar'}


def pose(key):
    if key not in pairs:
        return Matrix.Identity(4)
    flat = mounts[key]['matrix']
    local = Matrix([flat[i:i+4] for i in range(0, 16, 4)]).transposed()
    return convert @ local @ convert.inverted()


def read_glb(variant):
    bpy.ops.import_scene.gltf(filepath=str(out / ('workshop-' + variant + '.glb')), import_pack_images=True)
    objects = {}
    for key in counts:
        obj = bpy.data.objects[key]
        obj.name = variant + '_' + key
        obj.data.name = obj.name
        for collection in list(obj.users_collection):
            collection.objects.unlink(obj)
        objects[key] = obj
    return objects


def aabb(keys, meshes, matrix):
    points = [matrix @ pose(k) @ Vector(p) for k in keys for p in meshes[k].bound_box]
    low = Vector(min(p[i] for p in points) for i in range(3))
    high = Vector(max(p[i] for p in points) for i in range(3))
    return (high + low) / 2, high - low


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = '手作工位'
scene.unit_settings.system = 'METRIC'
high = read_glb('high')
low = read_glb('low')
soft = {key: o.copy() for key, o in low.items()}
plain = low['Cup'].data.materials[0].copy()
plain.name = '仅关闭法线贴图'
for node in plain.node_tree.nodes:
    if node.type == 'BSDF_PRINCIPLED':
        for link in list(node.inputs['Normal'].links):
            plain.node_tree.links.remove(link)
for key, obj in soft.items():
    obj.name = 'soft_' + key
    obj.material_slots[0].link = 'OBJECT'
    obj.material_slots[0].material = plain

sets = [('高模取样源', high), ('关闭法线图', soft), ('游戏低模', low)]
# 视图按挂点分件，可在大纲中只开任意一组，壶嘴和石杵保持父子关系。
for label, objects in sets:
    collection = bpy.data.collections.new(label)
    scene.collection.children.link(collection)
    x, y = -2.0, 1.8
    for key, obj in objects.items():
        collection.objects.link(obj)
        obj['游戏挂点'] = mounts[key]['name']
        obj['程序原网格三角面'] = counts[key]['high']
        obj['运行低模三角面'] = counts[key]['low']
        if key in pairs:
            obj.parent = objects[pairs[key]]
            obj.matrix_basis = pose(key)
            continue
        keys = [key] + [k for k, v in pairs.items() if v == key]
        center, bounds = aabb(keys, low, Matrix.Identity(4))
        if x + bounds.x > 2.2:
            x, y = -2.0, y - 1.34
        obj.matrix_basis = Matrix.Translation(Vector((x + bounds.x/2, y, bounds.z/2)) - center)
        x += bounds.x + .15
    collection.hide_viewport = collection.hide_render = objects is not low
bpy.context.view_layer.update()
note = bpy.data.texts.new('阅读说明')
note.write('此文件来自工位程序高模和运行 GLB。原始制作源在 art-source/workshop 和游戏库的 workshop 目录。\n')
note.write('3 个集合处在相同陈列位置。请一次只打开一个。高模为去掉零面积面后的顶点色取样副本。关闭法线图和游戏低模共享网格。\n')
note.write('单位为米。模型原点沿用游戏挂点。石杵和壶嘴已回装，其余模型位置只作陈列。没有动态茶面、酱色、受热、水汽和植物。\n')
note.write('分册修改不会自动同步游戏。贴图在 GLB 内和本文件均有打包。单独修改节点不要重置局部原点和轴。\n')
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(out / '手作工位.blend'), compress=True)

# 只在内存中增加对比图的相机、灯光和文字。成品文件不嵌入字体。
scene = bpy.data.scenes.new('对比')
bpy.context.window.scene = scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 7
scene.cycles.max_bounces = 3
scene.cycles.use_denoising = True
scene.render.threads_mode = 'FIXED'
scene.render.threads = min(8, os.cpu_count() or 4)
scene.render.resolution_x, scene.render.resolution_y = 1500, 1810
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'Standard'
world = bpy.data.worlds.new('柔光')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (.48, .53, .60, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = .75
scene.world = world


def add(obj):
    scene.collection.objects.link(obj)
    return obj


camera = add(bpy.data.objects.new('相机', bpy.data.cameras.new('相机')))
camera.data.type, camera.data.ortho_scale = 'ORTHO', 6.5
camera.location = (0, -10, 7.0)
camera.rotation_euler = (-camera.location).to_track_quat('-Z', 'Y').to_euler()
rot = camera.rotation_euler.to_matrix().to_4x4()
scene.camera = camera


def flat(rgb):
    m = bpy.data.materials.new('底色')
    m.use_nodes = True
    emission = m.node_tree.nodes.new('ShaderNodeEmission')
    emission.inputs[0].default_value = (*rgb, 1)
    m.node_tree.links.new(emission.outputs[0], m.node_tree.nodes['Material Output'].inputs['Surface'])
    return m


def rect(x, y, w, h, z, mat):
    mesh = bpy.data.meshes.new('背景')
    mesh.from_pydata([(-w/2,-h/2,0),(w/2,-h/2,0),(w/2,h/2,0),(-w/2,h/2,0)], [], [(0,1,2,3)])
    mesh.materials.append(mat)
    obj = add(bpy.data.objects.new('背景', mesh))
    obj.matrix_world = rot @ Matrix.Translation((x,y,z))
    obj.visible_diffuse = obj.visible_glossy = obj.visible_shadow = False


font_file = Path(os.environ.get('WINDIR', 'C:/Windows')) / 'Fonts' / 'msyhbd.ttc'
font = bpy.data.fonts.load(str(font_file)) if font_file.exists() else None
ink = flat((.028, .104, .091))
white = flat((.946,.929,.858))
accent = flat((.915,.715,.383))
light = flat((.868,.90,.847))


def caption(text, x, y, size, mat=ink):
    f = bpy.data.curves.new('文字', 'FONT')
    if font:
        f.font = font
    f.body, f.size, f.align_x, f.align_y = text, size, 'CENTER', 'CENTER'
    f.materials.append(mat)
    obj = add(bpy.data.objects.new('文字', f))
    obj.matrix_world = rot @ Matrix.Translation((x,y,1.0))
    obj.visible_shadow = obj.visible_diffuse = obj.visible_glossy = False


rect(0,0,6,7,-2, white)
rect(0,2.91,6,.68,-1.9, ink)
rect(1.71,-.32,1.67,5.78,-1.92, light)
caption('潮见岛    /    手作工位     ·     模型对照' if font else 'BOR   /   WORKSHOP   PROPS', 0, 3.035, .219, white)
for x, (label, _) in enumerate(sets):
    caption((label if font else ('SOURCE', 'NO NORMAL MAP', 'BAKED')[x]), (x-1)*1.71, 2.737, .132, accent)
for p, energy, size in [((-3, -4, 7), 395, 5), ((4, 1, 4), 150, 4)]:
    light_data = bpy.data.lights.new('柔光', 'AREA')
    light_data.energy, light_data.size = energy, size
    lamp = add(bpy.data.objects.new('柔光', light_data))
    lamp.location = p
    lamp.rotation_euler = (-lamp.location).to_track_quat('-Z', 'Y').to_euler()

for j, (title, keys, angle) in enumerate([
    ('提梁壶', ['Kettle','Lip'], .22), ('茶杯', ['Cup'], .05),
    ('蘸酱刷', ['Brush'], .37), ('炭炉', ['Grill'], -.18),
    ('石钵和研杵', ['Mortar','Pestle'], -.26), ('竹篮', ['Basket'], .25),
]):
    y = 2.13 - j*.96
    turn = Matrix.Rotation(angle, 4, 'Z')
    center, extent = aabb(keys, high, rot.inverted() @ turn)
    scale = min(1.33/extent.x, .695/extent.y)
    if j:
        rect(0, y+.44, 4.94, .003, -1.80, accent)
    for i, (_, objects) in enumerate(sets):
        x = (i-1)*1.71
        shift = Matrix.Translation((x, y+.038, 0))
        group = rot @ shift @ Matrix.Scale(scale,4) @ Matrix.Translation(-center) @ rot.inverted() @ turn
        for key in keys:
            clone = add(objects[key].copy())
            clone.parent = None
            clone.matrix_world = group @ pose(key)
        count = sum(counts[k]['high' if i == 0 else 'low'] for k in keys)
        label = (title if font else keys[0]) if i == 0 else ''
        caption((label+'   '+format(count, ',')+(' 面' if font else ' tris')).strip(), x, y-.405, .092)
scene.render.filepath = str(out / '手作工位对比.png')
bpy.ops.render.render(write_still=True)
