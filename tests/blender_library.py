"""Check the delivered workbook, offline guide and both copies of each model in Blender."""
import json
import re
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

import bpy

LIBRARY = Path(__file__).resolve().parents[1] / "art-source/outputs/onsen-20261226"


def check_index():
    page = (LIBRARY / "index.html").read_text(encoding="utf8")
    data, _ = json.JSONDecoder().raw_decode(page.split("const data=", 1)[1])
    models = data["models"]
    expected = {f"{group}{i:02}" for group, count in zip("ABCDE", [7, 12, 13, 16, 1])
                for i in range(1, count + 1)}
    assert len(models) == 49 and {m["id"] for m in models} == set(data["pics"]) == expected
    assert [c["id"] for c in data["catalog"]] == list("ABCDE")
    assert "06-classic" not in page and "旧版经营" not in page
    assert all(m["scene"].startswith(("01 ", "02 ", "03 ", "04 ", "05 ")) for m in models)
    # This edition stores strings directly in the worksheet and has no formulas.
    with ZipFile(LIBRARY / "model-index.xlsx") as book:
        def sheet(number):
            xml = ElementTree.fromstring(book.read(f"xl/worksheets/sheet{number}.xml"))
            return [[float(c.findtext("{*}v")) if c.get("t") == "n" else c.findtext("{*}v")
                     for c in row] for row in xml.findall(".//{*}row")[1:]]

        fields = "id name object use type file scene edit n t".split()
        assert sheet(1) == [[*(m[k] for k in fields), *m["size"], m["source"]] for m in models]
        books = sheet(2)
        assert books[0][2] == "A01 至 E01"
        files = [row[1] for row in books]
        assert len(files) == 6 and files == sorted(p.name for p in LIBRARY.glob("*.blend"))
        assert files[1:] == [c["file"] for c in data["catalog"]]
        for i, area in enumerate(("A1:N50", "A1:D7"), 1):
            table = ElementTree.fromstring(book.read(f"xl/tables/table{i}.xml"))
            assert table.get("ref") == table.find("{*}autoFilter").get("ref") == area
        assert {m["file"] for m in models} == set(files[1:])
        for i, key in enumerate(("parts", "groups", "layers"), 3):
            assert sheet(i) == data[key], key
        corners, examples = sheet(6), sheet(7)
        assert len(corners) == 64 and len(examples) == 217
        assert {r[0] for r in corners} == {r[0] for r in examples}
    return data, files


def mesh_counts(collection):
    meshes = [o.data for o in collection.all_objects if o.type == "MESH"]
    return [len(meshes), sum(len(m.loop_triangles) for m in meshes), sum(len(m.vertices) for m in meshes)]


def check_model(model, data, catalogs, master):
    code = model["id"]
    root = bpy.data.objects[model["object"]]
    group = bpy.data.collections[model["collection"]]
    assert root["模型编号"] == group["模型编号"] == code
    assert root.name in bpy.data.scenes[model["scene"]].objects and root.name in group.all_objects
    assert not root.parent and (root.location - group.instance_offset).length < 1e-4
    assert mesh_counts(group) == [model["n"], model["t"], model["v"]], code
    if code in {"B05", "B06", "B07"}:
        assert model["source"] == root["来源"] == "src/adapters/renderer/coastAttendant.ts"
    if code == "B05":
        heights = [(obj.matrix_local @ v.co).z for obj in root.children if obj.type == "MESH"
                   for v in obj.data.vertices]
        assert abs(min(heights)) < 0.001 and abs(max(heights) - 1.80) < 0.001
    if code == "E01":
        layer = group.children["09 人物与泉流"]
        parts = {o.get("模型编号"): o for o in layer.objects if o.get("模型编号")}
        assert parts["B06"].parent == parts["B05"]
        assert all(abs(a - b) < 0.001 for a, b in zip(parts["B06"].location, (-0.316, -0.041, 0.728)))
        for key in ("B05", "B06"):
            sample = next(m for m in data["models"] if m["id"] == key)
            meshes = [o.data for o in parts[key].children if o.type == "MESH"]
            assert len(meshes) == sample["n"] and sum(len(m.loop_triangles) for m in meshes) == sample["t"]
    if master:
        assert catalogs[group.asset_data.catalog_id] == model["scene"]
        assert group.preview and group.preview.image_size[0] >= 64
    for part in data["parts"]:
        if part[0] != code:
            continue
        obj = group.all_objects[part[2]]
        if part[4] == "空物体":
            assert obj.type == "EMPTY", obj.name
        else:
            mesh = obj.data
            assert [len(mesh.vertices), len(mesh.loop_triangles), len(mesh.uv_layers), mesh.name] == part[5:]
    for key, _, name, selection, *_ in data["groups"]:
        if key == code:
            assert selection in group.all_objects[name].vertex_groups, (key, selection)
    for key, layer, _, *counts in data["layers"]:
        if key == code:
            assert mesh_counts(group.children[layer]) == counts, layer


def main():
    data, files = check_index()
    lines = (LIBRARY / "blender_assets.cats.txt").read_text(encoding="utf8").splitlines()
    catalogs = {parts[0]: parts[1] for line in lines if len(parts := line.split(":")) == 3}
    assert len(catalogs) == 5 and set(catalogs.values()) == {m["scene"] for m in data["models"]}
    for filename in files:
        master = filename == files[0]
        models = [m for m in data["models"] if master or m["file"] == filename]
        bpy.ops.wm.open_mainfile(filepath=str(LIBRARY / filename), use_scripts=False)
        assert not any(lib.users for lib in bpy.data.libraries)
        assert all(i.packed_file and i.packed_file.size for i in bpy.data.images)
        scenes = {m["scene"] for m in models}
        if master:
            scenes.add("00  潮见岛图鉴")
            assert len(bpy.data.images) == 25
        assert set(bpy.data.scenes.keys()) == scenes
        assert all("旧版经营" not in text.as_string() for text in bpy.data.texts)
        for blocks in (bpy.data.collections, bpy.data.objects, bpy.data.meshes, bpy.data.curves,
                       bpy.data.cameras, bpy.data.lights, bpy.data.worlds):
            assert not any(re.match(r"^F(?:\d{2}|\s)", block.name) or "辅助  F " in block.name for block in blocks)
        assert all(material.users and material.name != "分册编号 F" for material in bpy.data.materials)
        assert sum(bool(c.asset_data) for c in bpy.data.collections) == (len(models) if master else 0)
        for model in models:
            check_model(model, data, catalogs, master)
        print(f"OK  {filename}  {len(models)} 项  {len(bpy.data.images)} 张内嵌贴图")


if __name__ == "__main__":
    main()
