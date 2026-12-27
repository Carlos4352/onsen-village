"""Check the delivered workbook, offline guide and both copies of each model in Blender."""
import json
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

import bpy

LIBRARY = Path(__file__).resolve().parents[1] / "art-source/outputs/onsen-20261226"


def check_index():
    page = (LIBRARY / "index.html").read_text(encoding="utf8")
    data, _ = json.JSONDecoder().raw_decode(page.split("const data=", 1)[1])
    models = data["models"]
    assert len(models) == len({m["id"] for m in models}) == 64
    assert set(data["pics"]) == {m["id"] for m in models}
    # This edition stores strings directly in the worksheet and has no formulas.
    with ZipFile(LIBRARY / "model-index.xlsx") as book:
        def sheet(number):
            xml = ElementTree.fromstring(book.read(f"xl/worksheets/sheet{number}.xml"))
            return [[float(c.findtext("{*}v")) if c.get("t") == "n" else c.findtext("{*}v")
                     for c in row] for row in xml.findall(".//{*}row")[1:]]

        fields = "id name object use type file scene edit n t".split()
        assert sheet(1) == [[*(m[k] for k in fields), *m["size"], m["source"]] for m in models]
        files = [row[1] for row in sheet(2)]
        assert len(files) == 7 and files == sorted(p.name for p in LIBRARY.glob("*.blend"))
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
    for filename in files:
        master = filename == files[0]
        models = [m for m in data["models"] if master or m["file"] == filename]
        bpy.ops.wm.open_mainfile(filepath=str(LIBRARY / filename), use_scripts=False)
        assert not any(lib.users for lib in bpy.data.libraries)
        assert all(i.packed_file and i.packed_file.size for i in bpy.data.images)
        assert len(bpy.data.scenes) == (7 if master else 1)
        assert sum(bool(c.asset_data) for c in bpy.data.collections) == (len(models) if master else 0)
        for model in models:
            check_model(model, data, catalogs, master)
        print(f"OK  {filename}  {len(models)} 项  {len(bpy.data.images)} 张内嵌贴图")


if __name__ == "__main__":
    main()
