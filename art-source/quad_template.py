"""Blender 4.2: construct the authored rest surface and bake four named vertex groups.
Run with blender -b --factory-startup --python art-source/quad_template.py
Use -- --export-only to export an edited copy opened with Blender's CLI.
"""
from pathlib import Path
import json
import math
import random
import struct
import sys
import zlib

import bpy

BASE = Path(__file__).resolve().parent
GAME = BASE.parent / 'public' / 'assets' / 'coast'
GROUPS = ('CAGE_00', 'CAGE_10', 'CAGE_11', 'CAGE_01')
NAME = 'GrassRest'
RES = 256


def create():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    steps = [0, .02, .065, .125, .25, .375, .5, .625, .75, .875, .935, .98, 1]
    size = len(steps)
    vertices, uvs, faces = [], [], []
    for j, v in enumerate(steps):
        for i, u in enumerate(steps):
            height = 0 if min(i, j) == 0 or max(i, j) == size - 1 else .009
            height += math.sin(math.pi*u)*math.sin(math.pi*v)*(.003+.002*math.cos(17*u+9*v))
            vertices.append((u-.5, .5-v, height))
            uvs.append((u, 1-v))
            a = i + j*size
            if i>0 and j>0:
                faces.append((a-size-1, a-1, a, a-size))
    mesh = bpy.data.meshes.new(NAME+'Mesh')
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(NAME, mesh)
    bpy.context.collection.objects.link(obj)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    uv = mesh.uv_layers.new(name='Paint')
    for loop in mesh.loops:
        uv.data[loop.index].uv = uvs[loop.vertex_index]
    groups = [obj.vertex_groups.new(name=name) for name in GROUPS]
    for i, (u, inv_v) in enumerate(uvs):
        v = 1-inv_v
        weights = ((1-u)*(1-v), u*(1-v), u*v, (1-u)*v)
        for weight, group in zip(weights, groups):
            if weight > 0:
                group.add([i], weight, 'REPLACE')
    obj['axes'] = 'glTF X right, Z down. Weights 00 10 11 01. Neutral 1 m square.'
    obj['seams'] = 'Keep boundary samples ordered. Do not derive weights from the paint texture.'
    return obj


def texture():
    # A light neutral brush pattern multiplied by area-specific vegetation colours at runtime.
    rand = random.Random(289)
    pixels = [[rand.gauss(235, 3.2) for _ in range(RES)] for _ in range(RES)]
    for n in range(2700):
        x, y = rand.uniform(0, RES), rand.uniform(0, RES)
        angle = rand.uniform(0, math.tau)
        r = rand.uniform(3, 22) if n<350 else rand.uniform(1, 5)
        d = rand.uniform(.18, .74)*r
        shift = rand.uniform(-10, 9) if n<350 else rand.uniform(-29, 19)
        c, s = math.cos(angle), math.sin(angle)
        radius = math.ceil(r)
        for dx in range(-radius, radius+1):
            for dy in range(-radius, radius+1):
                value = 1 - ((dx*c+dy*s)/r)**2 - ((dy*c-dx*s)/d)**2
                if value>0:
                    pixels[(int(y)+dy)%RES][(int(x)+dx)%RES] += shift * min(value*3, 1)
    def pixel(x,y):
        # A shared, unpainted outer rim makes the texture periodic even on flipped seams.
        border = min(x, y, RES-1-x, RES-1-y)
        f = min(1, border/12)
        v = round(min(255, max(156, pixels[y][x]*f+(1-f)*(195+border*2))))
        return bytes([v,v,min(v+2,255)])
    def chunk(tag, data):
        return struct.pack('>I',len(data))+tag+data+struct.pack('>I', zlib.crc32(tag+data))
    body = b''.join(b'\x00'+b''.join(pixel(x,y) for x in range(RES)) for y in range(RES))
    return (b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>2I5B',RES,RES,8,2,0,0,0))+
            chunk(b'IDAT',zlib.compress(body,9))+chunk(b'IEND',b''))

def export(obj):
    """Bake an unmodified static mesh with independent UV seams and explicit VEC4 cage data."""
    mesh = obj.data
    mesh.calc_loop_triangles()
    data = bytearray()
    views, accessors = [], []
    def append(payload):
        while len(data)%4:
            data.append(0)
        views.append({'buffer':0,'byteOffset':len(data),'byteLength':len(payload)})
        data.extend(payload)
        return len(views)-1
    def attribute(values, code='f', bounds=False):
        size = len(values[0])
        pack = struct.Struct('<'+code*size)
        view = append(b''.join(pack.pack(*v) for v in values))
        views[view]['target'] = 34962 if code=='f' else 34963
        attr = {'bufferView':view,'componentType':5126 if code=='f' else 5125,
                'count':len(values),'type':('','SCALAR','VEC2','VEC3','VEC4')[size]}
        if bounds:
            attr['min'] = [min(c) for c in zip(*values)]
            attr['max'] = [max(c) for c in zip(*values)]
        accessors.append(attr)
        return len(accessors)-1
    groups = [obj.vertex_groups[g].index for g in GROUPS]
    cache = {}
    positions, weights, uv, indices = [], [], [], []
    for tri in mesh.loop_triangles:
        for li in tri.loops:
            vi = mesh.loops[li].vertex_index
            u,v = mesh.uv_layers.active.data[li].uv
            identity = (vi, u, v)
            if identity not in cache:
                cache[identity] = len(positions)
                x,y,z = mesh.vertices[vi].co
                positions.append((x,z,-y))
                uv.append((u,1-v))
                present = {g.group:g.weight for g in mesh.vertices[vi].groups}
                w = tuple(present.get(n,0) for n in groups)
                if abs(sum(w)-1)>1e-5 or min(w)<0:
                    raise ValueError(f'Invalid cage weights for vertex {vi}')
                weights.append(w)
            indices.append((cache[identity],))
    attrs = {'POSITION':attribute(positions,bounds=True), 'TEXCOORD_0':attribute(uv),
             '_CAGE_WEIGHT':attribute(weights)}
    primitive = {'attributes':attrs, 'indices':attribute(indices,'I'), 'material':0}
    tile = texture()
    view = append(tile)
    doc = {'asset':{'version':'2.0','generator':'BOR quad_template.py'},
           'scene':0, 'scenes':[{'nodes':[0]}], 'nodes':[{'mesh':0,'name':NAME}],
           'meshes':[{'primitives':[primitive]}], 'images':[{'bufferView':view,'mimeType':'image/png'}],
           'textures':[{'source':0}], 'materials':[{'name':'GrassBrush','pbrMetallicRoughness':{
               'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':1}}],
           'bufferViews':views,'accessors':accessors,'buffers':[{'byteLength':len(data)}]}
    header = json.dumps(doc,separators=(',',':')).encode()
    header += b' '*(-len(header)%4)
    data += bytes(-len(data)%4)
    path = GAME / 'ground-lod1.glb'
    path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(header)+len(data))+
        struct.pack('<I4s',len(header),b'JSON')+header+struct.pack('<I4s',len(data),b'BIN\0')+data)
    print('Ground surface:', path, len(positions), 'vertices,',len(indices)//3,'triangles')


if '--export-only' in sys.argv:
    export(bpy.data.objects[NAME])
else:
    path = BASE / 'ground-template.blend'
    if path.exists() and '--replace-template' not in sys.argv:
        raise FileExistsError('Use --export-only for an edited source or --replace-template to regenerate.')
    source = create()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)
    export(source)
