"""由项目 GLB 原网格投射五件庭园道具，米制 Y 向上，全程采用 glTF 的 UV 和切线方向。

blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P docs/art-assets/archive/bake/props_bake.py -- B03 B04 G03 G04 G05
输入 本地交付/庭园源件/，输出 本地交付/低模烘焙/。详见 props.md。
"""
from collections import defaultdict
from pathlib import Path
from types import SimpleNamespace as NS
from io import BytesIO
import json
import math
import struct
import sys
import time
import zlib

import numpy as np

SRC = Path.cwd() / '本地交付/庭园源件'
OUT = Path.cwd() / '本地交付/低模烘焙'
WORK = OUT / 'props'
SIZE = 512
TAU = math.tau


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def read_glb(path):
    raw = path.read_bytes()
    head, version, total, count, kind = struct.unpack_from('<4sIII4s', raw)
    assert (head, version, total, kind) == (b'glTF', 2, len(raw), b'JSON')
    g = json.loads(raw[20:20+count])
    binary = raw[28+count:]

    def part(i):
        v = g['bufferViews'][i]
        start = v.get('byteOffset', 0)
        return binary[start:start+v['byteLength']]

    def data(idx):
        a = g['accessors'][idx]
        dtype = np.dtype({5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']])
        count = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        v = g['bufferViews'][a['bufferView']]
        return np.ndarray((a['count'], count), dtype, part(a['bufferView']), a.get('byteOffset', 0),
                          (v.get('byteStride', count*dtype.itemsize), dtype.itemsize)).copy()

    meshes = []
    for mesh in g['meshes']:
        for p in mesh['primitives']:
            attrs = {k: data(a).astype(np.float64) for k, a in p['attributes'].items()}
            faces = data(p['indices']) if 'indices' in p else np.arange(len(attrs['POSITION']))
            meshes.append(NS(attrs=attrs, p=attrs['POSITION'], n=attrs['NORMAL'],
                             f=faces.reshape(-1, 3).astype(np.int32), mat=p['material']))
    images = [part(img['bufferView']) for img in g.get('images', [])]
    return NS(g=g, meshes=meshes, images=images)


def components(mesh, weld=False):
    """Separate closed parts; only weld triangle soup and the original lamp's UV seams."""
    table, parents = {}, list(range(len(mesh.f)))

    def key(i):
        return tuple(np.round(mesh.p[i], 5)) if weld else i

    def find(i):
        while parents[i] != i:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i

    for i, f in enumerate(mesh.f):
        for vertex in f:
            node = key(vertex)
            other = table.setdefault(node, i)
            a, b = find(i), find(other)
            parents[max(a, b)] = min(a, b)
    groups = defaultdict(list)
    for i in range(len(mesh.f)):
        groups[find(i)].append(i)
    pieces = []
    for idx in groups.values():
        faces = mesh.f[idx]
        vertices = np.unique(faces)
        xyz = mesh.p[vertices]
        lo, hi = xyz.min(0), xyz.max(0)
        pieces.append(NS(mesh=mesh, f=faces, ix=vertices, xyz=xyz, lo=lo, hi=hi, center=(lo+hi)/2))
    return pieces


def groups(code, source):
    return [components(m, code == 'B03' or 'TEXCOORD_0' in m.attrs)
            for m in source.meshes]


def inspect(code):
    src = read_glb(SRC / (code + '.glb'))
    for i, group in enumerate(groups(code, src)):
        print('MESH', i, 'pieces', len(group), 'material', src.g['materials'][src.meshes[i].mat]['name'])
        for j, part in enumerate(group):
            if code == 'G03' and j > 20:
                break
            print('%3d %4d %4d' % (j, len(part.ix),len(part.f)),
                  np.round(part.lo,4), np.round(part.hi,4), np.round(part.hi - part.lo, 4))



def patch(out, node, refs, xyz, faces, uv, cage, normals=None, density=1.0):
    p, f, uv = np.asarray(xyz, float), np.asarray(faces, np.int32), np.asarray(uv, float)
    a, b, c = p[f].transpose(1, 0, 2)
    facen = np.cross(b-a, c-a)
    if normals is None:
        normals = np.zeros_like(p)
        for col in f.T:
            np.add.at(normals, col, facen)
    normals = unit(np.asarray(normals))
    assert np.min(np.sum(normals[f].mean(1)*facen, axis=1)) > 1.e-12, (node, '倒面', p[0])
    uv = (uv - uv.min(0))*density
    assert min(uv.max(0)) > 1e-7
    out.append(NS(node=node, refs=refs, p=p, n=normals, f=f, uv=uv, cage=cage))


def cap(out, node, refs, points, top, cage, density=1.0):
    # Independent chart and planar normals at a real structural crease.
    p = points[::-1] if top else points
    f = [[0, i, i+1] for i in range(1, len(p)-1)]
    u, s, vh = np.linalg.svd(p-p.mean(0), full_matrices=False)
    uv = (p-p.mean(0)) @ vh[:2].T
    patch(out, node, refs, p, f, uv, cage, density=density)


def loft(out, node, refs, rings, cage, caps='bt', density=1.0, hard=False):
    """Rows run bottom to top, starting at +X and winding towards +Z."""
    q = np.asarray(rings, float)
    m, n, _ = q.shape
    lens = np.linalg.norm(np.roll(q, -1, 1) - q, axis=2)
    along = np.r_[0., np.linalg.norm(np.diff(q, axis=0), axis=2).mean(1).cumsum()]
    if hard:
        for k in range(n):
            pair = q[:, [k, (k+1) % n]]
            uv = [[w, y] for y in along for w in [0., lens[:, k].mean()]]
            tri = []
            for j in range(m-1):
                i = j*2
                tri.extend([[i,i+2,i+1],[i+1,i+2,i+3]])
            patch(out, node, refs, pair.reshape(-1,3), tri, uv, cage, density=density)
    else:
        distance = np.r_[0., lens.mean(0).cumsum()]
        # Share the same smooth normal across the single longitude seam.
        tangent = np.roll(q, -1, 1) - np.roll(q, 1, 1)
        edges = unit(np.diff(q, axis=0))
        rise = np.concatenate([edges[:1], edges], axis=0) + np.concatenate([edges, edges[-1:]], axis=0)
        nrm = unit(np.cross(rise, tangent))
        uv = [[x, y] for y in along for x in distance]
        p = np.concatenate([q, q[:, :1]], axis=1).reshape(-1,3)
        normals = np.concatenate([nrm,nrm[:,:1]],axis=1).reshape(-1,3)
        tri = []
        for row in range(m-1):
            for k in range(n):
                i = row*(n+1)+k
                tri.extend([[i,i+n+1,i+1],[i+1,i+n+1,i+n+2]])
        patch(out, node, refs, p, tri, uv, cage, normals, density)
    if 'b' in caps:
        cap(out, node, refs, q[0], False, cage, .76*density)
    if 't' in caps:
        cap(out, node, refs, q[-1], True, cage, .84*density)


def profile(out, node, refs, rows, count, cage, caps='bt', **kwargs):
    a = np.arange(count)*TAU/count
    rings = [np.stack([np.cos(a)*r, np.full(count, y), np.sin(a)*r], axis=1) for y,r in rows]
    loft(out, node, refs, rings, cage, caps, **kwargs)


def leaf(out, node, ref, detailed=True):
    # Use the original roots, outer creases and tips. No cutout texture or billboards.
    p = ref.xyz
    if len(p) == 5:
        f = [[0,2,1],[0,3,2],[1,2,4],[2,3,4]]
        width = np.linalg.norm(p[3]-p[1])
        length = np.linalg.norm(p[-1]-p[0])
        uv = [[0,0],[.54*length,-width*.5],[.54*length,0],[.54*length,width*.5],[length,0]]
    else:
        rows = [1,4,7] if detailed else [1,7]
        p = np.stack([p[j] for j in [0]+[k for r in rows for k in (r,r+2)]+[-1]])
        length = np.linalg.norm(p[-1]-p[0])
        width = np.linalg.norm(ref.xyz[4]-ref.xyz[6])
        f, uv = [[0,2,1]], [[0,0]]
        for j,r in enumerate(rows):
            t = {1:.28,4:.54,7:.82}[r]
            u = {1:.71,4:1.,7:.72}[r]*.5*width
            uv.extend([[length*t,-u],[length*t,u]])
            if j:
                k = j*2-1
                f.extend([[k,k+1,k+2],[k+2,k+1,k+3]])
        uv.append([length,0])
        i = len(p)-1
        f.append([i-2,i-1,i])
    patch(out, node, [ref], p, f, uv, max(length*.23,.012), density=1.24)


def beam(out, node, refs, count=8, top=None, omit_bottom=False, depth=.014, density=1.0):
    # Flat-shaded source cylinders retain their cap centres even in triangle soup.
    p = refs[0].xyz
    xyz, frequency = np.unique(np.round(p, 6), axis=0, return_counts=True)
    ends = xyz[np.argsort(-frequency)[:2]]
    axis = np.argmax(abs(ends[1] - ends[0]))
    lo, hi = ends[np.argsort(ends[:,axis])]
    a = unit(hi-lo)
    radius = np.max(np.linalg.norm(np.cross(p-lo, a), axis=1))
    assert radius < np.linalg.norm(hi-lo), (lo, hi, radius)
    base = (p-lo)[np.argmax(np.linalg.norm(np.cross(p-lo, a),axis=1))]
    x = unit(base - a*(a@base))
    z = np.cross(x,a)
    angle = np.arange(count)[:,None]*TAU/count
    ring = (np.cos(angle)*x + np.sin(angle)*z)*radius
    if top is not None:
        hi = lo + (hi-lo)*top
    loft(out,node,refs,[lo+ring,hi+ring],depth,'t' if omit_bottom else 'bt',density=density)


def basalt(out, ref, small=False, seat=False):
    p = ref.xyz.reshape(5,8,3)
    if small:
        # Preserve a chipped shoulder at the five rear footholds.
        idx = [0,2,3,5,6]
        top = p[3,idx].copy()
        top[:,[0,2]] = .6*top[:,[0,2]] + .4*p[1,idx][:,[0,2]]
        rings = np.stack([p[0,idx],top])
        for k in (0,2):
            v=rings[:,:,k]
            rings[:,:,k]=np.interp(v,(v.min(),v.max()),(ref.lo[k],ref.hi[k]))
    elif seat:
        rings = p[[0,1,3]]
    else:
        rings = p[[0,1,2,4]]
    loft(out,0,[ref],rings,.045 if small else .15)


def moss(out, node, ref, count=5):
    p = ref.xyz[:-2].reshape(5,15,3)
    # Two tilted belts and the existing cap centres. Use shorter longitude
    # strips on the cushions, whose silhouette is dark against the stone.
    ids = np.round(np.arange(count)*15/count).astype(int)
    rings = np.stack([p[1,ids],p[3,ids]])
    for k in (0,2):
        v=rings[:,:,k]
        rings[:,:,k]=np.interp(v,(v.min(),v.max()),(ref.lo[k],ref.hi[k]))
    loft(out,node,[ref],rings,.056,caps='')
    for j, belt in enumerate(rings):
        p = np.vstack([ref.xyz[-2+j],belt])
        f = [[0,k+1,(k+1)%count+1] for k in range(count)]
        if j:
            f = [row[::-1] for row in f]
        angle = np.arange(count)*TAU/count
        radius = np.linalg.norm(belt-p[0],axis=1).mean()
        uv = np.vstack([[0,0],np.c_[np.cos(angle),np.sin(angle)]*radius])
        patch(out,node,[ref],p,f,uv,.055)


def bamboo(g):
    out = []
    for i in range(4):
        parts = g[0][i*9:i*9+9]
        beam(out,0,[parts[j] for j in (0,1,2,3,4,5,7)],top=1.01, depth=.017)
        for k in (6,8):
            beam(out,0,[parts[k]],3,omit_bottom=True,depth=.0035,density=1.5)
    for blade in g[1]:
        leaf(out,1,blade)
    return out


def rockery(g):
    out = []
    # Shallow trailing moss is captured on the shoulder it grows on. Keep
    # full geometry for the four tufts that break the outer silhouette.
    moss_groups = ((0,1,2,3,4),(7,),(5,6))
    for i,rock in enumerate(g[0]):
        start=len(out)
        basalt(out,rock,i>=3)
        if i<3:
            for s in out[start:]:
                s.refs = [rock,*(g[1][j] for j in moss_groups[i])]
    for k in (0,2,5,7):
        start=len(out)
        moss(out,1,g[1][k],9)
        companions={0:[1],2:[3],5:[6],7:[]}[k]
        for s in out[start:]:
            s.refs=[g[1][k],*(g[1][j] for j in companions)]
    for piece in g[1][8:]:
        leaf(out,1,piece)
    return out


def basin(g):
    out = []
    basalt(out,g[0][0],seat=True)
    # Lip rolls inwards before meeting the water. Preserve the dipper cavity.
    for ref,n,rows,sides,cage in [(g[1][0],16,[0,1,3,4,5,6,7],16,.08),
                                  (g[1][3],13,[0,2,4,6],9,.019)]:
        p = ref.xyz[:-2].reshape(-1,n,3)
        at = np.arange(sides)*n/sides
        i = np.floor(at).astype(int)
        rings = p[rows][:,i]*(1-at+i)[:,None]+p[rows][:,(i+1)%n]*(at-i)[:,None]
        loft(out,1,[ref],rings,cage,density=1.24 if n == 13 else 1.)
    # Pool rings are part of the original prop. Transfer their relief onto a
    # single opaque, shallow water disk and keep the source pivot untouched.
    water = g[1][1]
    disk = water.xyz[:-2].reshape(-1,32,3)[0,::2].copy()
    disk[:,1] = water.hi[1]
    cap(out,1,[water,*g[2][:2]],disk,True,.017,1.25)
    moss(out,1,g[1][2],7)
    for blade in g[1][4:]:
        leaf(out,1,blade)
    beam(out,2,[g[2][2],*g[2][5:8]],8,depth=.016)
    beam(out,2,g[2][3:5],8,depth=.02,density=1.3)
    beam(out,2,[g[2][8]],6,depth=.008,density=1.2)
    return out



def prism(out, node, refs, xy, depth, cage=.034):
    """Two UV-cut faces with independently shaded returns, for joinery and posts."""
    coords = np.asarray(xy, float)
    n = len(coords)
    for sign in [-1,1]:
        p = np.column_stack([coords,np.full(n,sign*depth)])
        f = [[n-1,k,k+1] for k in range(n-2)]
        patch(out,node,refs,p,f if sign>0 else [t[::-1] for t in f],coords,cage)
    for i in range(n):
        a,b=coords[i],coords[(i+1)%n]
        p = [[*a,-depth],[*b,-depth],[*a,depth],[*b,depth]]
        w = np.linalg.norm(a-b)
        patch(out,node,refs,p,[[0,1,2],[2,1,3]],[[0,0],[w,0],[0,depth*2],[w,depth*2]],cage)


def lantern(g):
    out = []
    copper, paper, hanging, iron, wood = g
    # Keep the parent translation on Lantern_Pivot_HangPoint. These coordinates
    # are local to the suspended assembly and cannot be combined with the post.
    profile(out,1,[*paper,*hanging[1:33]],
            [(-.922,.124),(-.803,.252),(-.690,.318),(-.586,.338),
             (-.447,.299),(-.33,.216),(-.229,.125)],16,.068,caps='',density=1.33)
    # The source ribs are slightly wider than the illuminated paper.
    widest = out[-1].p
    belt = abs(widest[:,1]+.586)<.0001
    for k in (0,2):
        extremes = np.vstack([ref.xyz for ref in hanging[1:33]])[:,k]
        widest[belt,k] = np.interp(widest[belt,k],(min(widest[belt,k]),max(widest[belt,k])),
                                   (min(extremes),max(extremes)))
    profile(out,0,copper[2:],[(-.236,.14),(-.153,.127),(-.113,.115)],7,.042,caps='t')
    profile(out,2,[hanging[0]],[(-.963,.108),(-.917,.13)],7,.025,caps='b')
    # A genuine open suspension ring, triangular wire section.
    rows = []
    for a in (np.arange(6)+.5)*TAU/6:
        radial = np.array([math.cos(a),math.sin(a),0])
        rows.append([np.array([0,-.050,0])+radial*(.064+.009*math.cos(b))+
                     np.array([0,0,.009*math.sin(b)]) for b in np.arange(3)*TAU/3])
    # The major circle tangent is +Y at +X, so each cross-section runs from
    # radial to +Z. Duplicate the final station only along the UV seam.
    loft(out,0,[copper[1]],rows+[rows[0]],.012,caps='',density=1.7)
    profile(out,2,[copper[0],*hanging[33:35]],[(-1.09,.02),(-.961,.012)],4,.028,caps='')
    profile(out,2,hanging[35:],[(-1.275,.042),(-1.089,.021)],6,.019,caps='b',density=1.5)
    # Static group. Bake the small leaf carving, brass plates, rope and lichen
    # only onto the part they actually cover.
    prism(out,4,[wood[15],*wood[21:44],*wood[48:50],*iron[14:]],
          [(-.095,.293),(.095,.293),(.095,2.129),(-.095,2.129)],.095,.038)
    # Extruded beam: the underside and upper edge share the same arch.
    beam_refs = [wood[0],*iron[1:13]]
    sections = [(.0465,1.893),(.332,1.985),(.644,2.032),(.874,2.011)]
    for i in range(len(sections)-1):
        (a,y),(b,h) = sections[i:i+2]
        for sign in [-1,1]:
            p = [[a,y,sign*.077],[b,h,sign*.077],[a,y+.097,sign*.077],[b,h+.097,sign*.077]]
            f = [[0,1,2],[2,1,3]]
            patch(out,4,beam_refs,p,f if sign>0 else [t[::-1] for t in f],
                  [[0,0],[b-a,0],[0,.097],[b-a,.097]],.036)
        for top in [False,True]:
            d = .097*top
            p = [[a,y+d,-.077],[b,h+d,-.077],[a,y+d,.077],[b,h+d,.077]]
            f = [[0,1,2],[2,1,3]]
            patch(out,4,beam_refs,p,[t[::-1] for t in f] if top else f,
                  [[0,0],[b-a,0],[0,.154],[b-a,.154]],.026)
    for (x,y),rev in [(sections[-1],True)]:
        p = [[x,y,-.077],[x,y,.077],[x,y+.097,-.077],[x,y+.097,.077]]
        f = [[0,1,2],[2,1,3]]
        patch(out,4,beam_refs,p,[t[::-1] for t in f] if rev else f,[[0,0],[.154,0],[0,.097],[.154,.097]],.028)
    prism(out,4,[*wood[16:21],wood[46],wood[47]],
          [(.082,1.542),(.154,1.571),(.221,1.720),(.291,1.782),(.408,1.832),(.478,1.989),(.098,1.899)],.058,.039)
    prism(out,4,[wood[45]],[(-.118,2.075),(.118,2.075),(.118,2.134),(-.118,2.134)],.111,.018)
    profile(out,4,[wood[50]],[(2.12,.145),(2.155,.16),(2.275,.018)],4,.032,hard=True)
    profile(out,3,[iron[0]],[(.265,.155),(.307,.151),(.44,.117)],4,.038,caps='',hard=True)
    # The real hook emerges below the wooden beam.
    points = [[.68+.013*math.cos(i*TAU/4),y,-.011+.018*math.sin(i*TAU/4)]
              for y in (1.946,2.043) for i in range(4)]
    loft(out,3,[iron[13]],np.reshape(points,(2,4,3)),.018,caps='b')
    rock = wood[1]
    q = rock.xyz
    # Recover the uneven footprint and a shoulder from the original samples.
    rings = []
    for y, tol in [(.023,.05),(.192,.024),(.275,.027)]:
        pts = q[np.abs(q[:,1]-y) < tol]
        ring = []
        for a in np.arange(10)*TAU/10:
            v = np.array([math.cos(a),math.sin(a)])
            idx = np.argmax(pts[:,[0,2]] @ v - 2*np.abs(pts[:,[0,2]] @ np.array([-v[1],v[0]])))
            pt = pts[idx].copy()
            pt[[0,2]] = v * np.linalg.norm(pt[[0,2]])
            ring.append(pt)
        ring = np.asarray(ring).copy()
        if y < .1:
            ring[:,1] = rock.lo[1]
            for k in (0,2):
                ring[:,k] = np.interp(ring[:,k],(ring[:,k].min(),ring[:,k].max()),(rock.lo[k],rock.hi[k]))
        rings.append(ring)
    loft(out,4,[*wood[1:15],wood[44]],rings,.11)
    return out


def shape(code, source):
    if code=="B04":
        return reception(source)
    create = {'G03':bamboo,'G04':rockery,'G05':basin,'B03':lantern}[code]
    return create(groups(code,source))


def reception(source):
    """B04. Static source parts have independent offsets. Work in source scene coordinates."""
    groups04=[]
    assert len(source.g['nodes'])==len(source.meshes)==10
    for i,(mesh,node) in enumerate(zip(source.meshes,source.g['nodes'])):
        assert node['mesh']==i and set(node)<=set(('mesh','name','translation','extras'))
        translated=NS(**vars(mesh))
        translated.p=mesh.p+node.get('translation',[0,0,0])
        groups04.append(components(translated,True))
    stone,sole,wood,carving,paper,cloth,tile,ink,light,china=groups04
    assert [len(p) for p in groups04]==[65,8,70,73,12,7,206,8,1,1]
    out=[]

    def panel(refs,p0,p1,p2,p3,cage=.04,density=1.):
        # CCW vertices, separate UV islands at every right angle.
        q=np.array([p0,p1,p2,p3])
        a,b=np.linalg.norm(q[1]-q[0]),np.linalg.norm(q[3]-q[0])
        patch(out,0,refs,q,[[0,1,2],[0,2,3]],[[0,0],[a,0],[a,b],[0,b]],cage,density=density)

    def block(refs,bounds=None,faces='RLUDFB',cage=.04,density=1.):
        if bounds is None:
            bounds=refs[0].lo,refs[0].hi
        (x,y,z),(X,Y,Z)=bounds
        corners=dict(F=[(x,y,Z),(X,y,Z),(X,Y,Z),(x,Y,Z)],B=[(X,y,z),(x,y,z),(x,Y,z),(X,Y,z)],
                     R=[(X,y,Z),(X,y,z),(X,Y,z),(X,Y,Z)],L=[(x,y,z),(x,y,Z),(x,Y,Z),(x,Y,z)],
                     U=[(x,Y,Z),(X,Y,Z),(X,Y,z),(x,Y,z)],D=[(x,y,z),(X,y,z),(X,y,Z),(x,y,Z)])
        for key in faces:
            panel(refs,*corners[key],cage=cage,density=density)

    def sweep(refs,a,b,cage=.09,density=1.,reverse=False):
        a,b=np.asarray(a),np.asarray(b)
        if reverse:
            a,b=b,a
        p=np.stack([a,b],axis=1).reshape(-1,3)
        stations=np.r_[0.,np.linalg.norm(np.diff((a+b)*.5,axis=0),axis=1).cumsum()]
        h=np.linalg.norm(b-a,axis=1).mean()
        uv=[[x,y] for x in stations for y in [0.,h]]
        f=[]
        for i in range(0,len(p)-2,2):
            f.extend([[i,i+2,i+1],[i+1,i+2,i+3]])
        # Use the angle bisector at every bend. Equal weight for short eave tips.
        n=unit(np.cross(np.diff((a+b)*.5,axis=0),(b-a)[:-1]))
        smooth=unit(np.r_[n[:1],n]+np.r_[n,n[-1:]])
        patch(out,0,refs,p,f,uv,cage,np.repeat(smooth,2,axis=0),density)

    def lathe(refs,center,rows,sides,cage,caps='bt',density=1.):
        angle=np.arange(sides)*TAU/sides
        rings=[np.c_[center[0]+r*np.cos(angle),np.full(sides,h),
                     center[1]+r*np.sin(angle)] for h,r in rows]
        loft(out,0,refs,rings,cage,caps,density)

    # Eight supporting stones and seven tread stones become two continuous
    # surfaces. Retain every seam, worn edge and ground strip in the projection.
    block(stone[46:54]+sole,[(-1.8015,0,-.98),(1.7915,.238,.72)],cage=.061,density=.8)
    block(stone[54:61],[(-1.745,0,.68),(1.745,.129,1.05)],'RLUDF',.05,.88)
    for i in range(4):
        block([stone[61+i],wood[i*2]],faces='RLUFB',density=1.12)
        block([wood[i*2+1],wood[i*2],carving[i]],faces='RLFB',cage=.09,density=1.12)
    for i in [8,9,10,11]:
        block([wood[i],*carving[:4]],faces='RLDFB',cage=.1,density=.85)
    for i in [4,5]:
        block([carving[i]],faces='RLUDFB',density=.83)
    for i,ref in enumerate(carving[30:34]):
        # Project the small scrollwork onto the hanging knee of the bracket.
        x,y,z=ref.center
        refs=[ref,*carving[[11,13,16,18][i]:[11,13,16,18][i]+2]]
        ring=np.array([[.29,2.40],[-.29,2.40],[-.15,2.28],[0,2.20],[.15,2.28]])
        ring[:,0]+=x
        for sign in (1,-1):
            q=np.c_[ring,np.full(len(ring),z+sign*.055)]
            f=[[0,1,2],[0,2,3],[0,3,4]]
            patch(out,0,refs,q,f if sign>0 else [r[::-1] for r in f],ring,.09)
        for k in [1,2,3,4]:
            a,b=ring[k],ring[(k+1)%5]
            panel(refs,(*a,z-.055),(*b,z-.055),(*b,z+.055),(*a,z+.055),.08)
    block([carving[34]],faces='UDFB',density=.8)

    # Counter top, front boards, side panels and the shelves behind.
    block([carving[29]],cage=.062,density=1.14)
    block([wood[12]],density=.80)
    block([*wood[45:63],*carving[6:9],carving[10],carving[15]],
          [(-1.342,.452,.374),(1.342,.989,.436)],'RLFBU',.097,1.25)
    for p in [13,14]:
        block([wood[p]],faces='RLFB',density=.78)
    for p in [15,16]:
        block([wood[p]],faces='UDB',density=.67)
    block([carving[9]],density=.83)
    block(wood[17:31],[(-1.395,.246,-.856),(1.395,1.61,-.804)],'RLUFB',.04,1.0)
    for k in range(2):
        ref=paper[4+k]
        block([ref,*carving[47+k*13:60+k*13]],
              [(ref.lo[0]-.02,1.13,-.796),(ref.hi[0]+.02,2.21,-.753)],'RLUFB',.088,1.4)
        block([wood[34+k]],faces='RLUF',density=.75)
        block([carving[23+k]],faces='RLUD',density=.85)
    for ref in wood[31:34]:
        block([ref],faces='RLUF',density=.78)
    for ref in carving[20:23]:
        block([ref],faces='UDF',density=.83)
    for k in range(2):
        ref=carving[37+k]
        block([ref,wood[68+k],ink[6+k]],cage=.081,density=1.24)
    block([cloth[6],paper[11],wood[67],*ink[:6]],[(.11,1.082,.135),(.49,1.142,.405)],'RLUFB',.042,1.7)
    lathe(china,(-.43,-.64),[(1.569,.067),(1.646,.104),(1.828,.043)],
          6,.035,'t',1.35)
    lathe([wood[44]],(-.79,.12),[(1.08,.14),(1.17,.125)],6,.046,'t',1.35)
    lathe([light[0],*carving[25:29],*carving[39:47]],(-.79,.12),
          [(1.16,.102),(1.26,.158),(1.36,.158),(1.46,.074)],8,.076,'',1.9)
    lathe([wood[40]],(-.79,.12),[(1.455,.085),(1.493,.082)],6,.022,'t',1.35)

    # Six independently folded indigo panels. Include the pale hem and the
    # three cream petals in the front-facing bake, never the beams behind.
    for k in range(6):
        ref=cloth[k]
        x=np.linspace(ref.lo[0],ref.hi[0],9)
        z=ref.center[2]+np.array([-.016,.034,.011,-.033,-.016,.034,.011,-.033,-.016])
        refs=[ref,paper[[6,0,1,2,7,3][k]]]
        sweep(refs,np.c_[x,np.full(9,1.728),z],np.c_[x,np.full(9,2.31),z],.14,1.7)

    # Ground the badge in its own plane so the central petal bridges the slit.
    for k,p in enumerate(paper[8:11]):
        angle=np.arange(8)*TAU/8
        directions=np.c_[np.cos(angle),np.sin(angle)]
        a,b=p.xyz[:,:2].mean(0),p.xyz[:,:2]
        cov=np.cov((b-a).T)
        w,v=np.linalg.eigh(cov)
        aligned=(b-a)@v
        # Eight samples of the source outline around its principal axes.
        normed=aligned/abs(aligned).max(0)
        ids=np.argmax(normed@directions.T,axis=0)
        q=p.xyz[ids]
        f=[[0,j,j+1] for j in range(1,len(q)-1)]
        if np.linalg.det(v)<0:f=[t[::-1] for t in f]
        patch(out,0,[p],q,f,q[:,:2],.012,density=1.15)

    # Cross-sections sampled from the original barrel tiles and curved cedar
    # gables. Keep the upturned corners, hollow underside and rounded ridge.
    x=np.array([-2.079,-1.836,-1.65,-1.28,-.864,-.417,0,.417,.864,1.28,1.65,1.836,2.079])
    yt=np.array([2.89,2.816,2.799,2.853,2.986,3.18,3.44,3.18,2.986,2.853,2.799,2.816,2.89])
    yb=yt-.228
    u,v=-1.448,max(p.hi[2] for p in stone)
    def course(y,z):
        return np.c_[x,y,np.full(len(x),z)]
    roof=[*tile,*stone[:46],*wood[36:40],*wood[41:44],*wood[63:67],carving[35],carving[36]]
    sweep(roof,course(yt,v),course(yt,u),.15,1.18)
    # Front and back gables with distinct end-grain, tile end caps and carved band.
    for back,z,t in [(False,v,.956),(True,u,-1.31)]:
        sweep(roof,course(yb,z),course(yt,z),.22,1.62,back)
        sweep(roof,course(yb,t),course(yb,z),.11,.78,back)
    for k in (0,-1):
        a,b=x[k],yb[k]
        # Thin exposed tile edge. The long eave is open beneath the tiles.
        r=(u+.138,v-.158)
        if k==0:r=r[::-1]
        for z,t in [(u,u+.138),(v-.158,v)]:
            if k==0:z,t=t,z
            panel(roof,(a,b,t),(a,b,z),(a,yt[k],z),(a,yt[k],t),.135,1.08)
        panel(roof,(a,yt[k]-.073,r[1]),(a,yt[k]-.073,r[0]),
              (a,yt[k],r[0]),(a,yt[k],r[1]),.14,1.28)
    theta=np.arange(8)*TAU/8
    rings=[np.c_[np.cos(theta)*radius,3.453-np.sin(theta)*radius,np.full(8,z)]
           for z,radius in [(-1.555,.142),(-1.48,.094),(1.005,.094),(1.088,.142)]]
    loft(out,0,[*tile[175:184],*tile[95:97],*stone[44:46]],rings,.09,density=1.18)
    return out


def layout(surfaces):
    """Maximal free rectangles. UVs remain unique, including all cap faces."""
    margin = 4

    def try_pack(scale):
        rects = []
        for i,s in enumerate(surfaces):
            w,h = np.maximum(5,np.ceil(s.uv.max(0)*scale)).astype(int) + 2*margin
            rects.append((max(w,h),w*h,int(w),int(h),i))
        free = [(0,0,SIZE,SIZE)]
        packed = {}
        for _,_,w,h,i in sorted(rects,reverse=True):
            options = []
            for x,y,r,b in free:
                for a,d,turn in [(w,h,False),(h,w,True)]:
                    dx,dy = r-x-a,b-y-d
                    if min(dx,dy)>=0:
                        options.append((min(dx,dy),max(dx,dy),y,x,a,d,turn))
            if not options:
                return None
            _,_,y,x,a,d,turn = min(options)
            r,b=x+a,y+d
            packed[i]=(x+margin+.15,y+margin+.15,a-2*margin-.3,d-2*margin-.3,turn)
            update=[]
            for l,t,u,v in free:
                if l>=r or u<=x or t>=b or v<=y:
                    update.append((l,t,u,v))
                else:
                    if l<x:update.append((l,t,x,v))
                    if u>r:update.append((r,t,u,v))
                    if t<y:update.append((l,t,u,y))
                    if v>b:update.append((l,b,u,v))
            free=[]
            for rect in sorted(set(update)):
                l,t,u,v=rect
                if min(u-l,v-t)<2*margin+5:continue
                if any(o[0]<=l and o[1]<=t and o[2]>=u and o[3]>=v for o in free):continue
                free.append(rect)
        return packed

    low,high,packed=0.,2000.,None
    for _ in range(13):
        mid=(low+high)/2
        found=try_pack(mid)
        if found:
            packed,low=found,mid
        else:
            high=mid
    assert packed
    for i,s in enumerate(surfaces):
        x,y,w,h,turn=packed[i]
        uv=s.uv/s.uv.max(0)
        if turn:
            uv=np.stack([uv[:,1],1-uv[:,0]],axis=1)
        s.uv=(uv*[w,h]+[x,y])/SIZE
        s.tan=tangents(s)
    return low


def tangents(s):
    a,b,c=s.p[s.f].transpose(1,0,2)
    uv=s.uv[s.f]
    d,e=uv[:,1]-uv[:,0],uv[:,2]-uv[:,0]
    det=d[:,0]*e[:,1]-d[:,1]*e[:,0]
    assert np.all(det>1e-13) or np.all(det < -1e-13), ('UV 折叠',s.p[0],det)
    tu=unit(((b-a)*e[:,1,None]-(c-a)*d[:,1,None])/det[:,None])
    tv=unit(((c-a)*d[:,0,None]-(b-a)*e[:,0,None])/det[:,None])
    u,v=np.zeros_like(s.p),np.zeros_like(s.p)
    pts=s.p[s.f]
    for i in range(3):
        left=unit(pts[:,i-1]-pts[:,i])
        right=unit(pts[:,(i+1)%3]-pts[:,i])
        weight=np.arccos(np.clip((left*right).sum(1),-1,1))[:,None]
        np.add.at(u,s.f[:,i],tu*weight)
        np.add.at(v,s.f[:,i],tv*weight)
    t=unit(u-s.n*(s.n*u).sum(1,keepdims=True))
    hand=np.sign((np.cross(s.n,t)*v).sum(1))
    assert (abs(hand)==1).all() and np.all(hand[s.f] == hand[s.f][:,0,None]), ('切线方向',s.p[0])
    return np.column_stack([t,hand])


def raster(s, size):
    # Project the low surface into its unique texel domain, recording barycentric weights.
    coords,tri,weights=[],[],[]
    for idx,face in enumerate(s.f):
        uv=s.uv[face]*size
        a,b,c=uv
        start=np.floor(uv.min(0)).astype(int)
        stop=np.ceil(uv.max(0)).astype(int)
        y,x=np.mgrid[start[1]:stop[1],start[0]:stop[0]]
        xy=np.column_stack([x.ravel(),y.ravel()])
        w=(xy+.5-a)@np.linalg.inv(np.stack([b-a,c-a]))
        bary=np.column_stack([1-w.sum(1),w])
        mask=bary.min(axis=1) >= -1.e-10
        if not mask.any():continue
        coords.append(xy[mask])
        tri.append(np.full(mask.sum(),idx,np.int32))
        weights.append(bary[mask])
    assert coords, s.p[0]
    xy,tri,w=np.concatenate(coords),np.concatenate(tri),np.concatenate(weights)
    uni,valid=np.unique(xy[:,0]+size*xy[:,1],return_index=True)
    if len(uni)<len(xy):
        interior=xy[w.min(1)>1e-6]
        assert len(np.unique(interior,axis=0))==len(interior),'UV 重叠'
    return xy[valid],s.f[tri[valid]],w[valid]


def lerp(attr, tri, weights):
    return np.einsum('nij,ni->nj',attr[tri],weights)


def frame(n, t):
    t0=unit(t[:,:3]-n*(n*t[:,:3]).sum(axis=1,keepdims=True))
    return np.stack([t0,np.cross(n,t0)*np.sign(t[:,3:]),n],axis=1)


def from_srgb(value):
    return np.where(value<=.04045,value/12.92,((value+.055)/1.055)**2.4)


def srgb(value):
    x=value.clip(0,1)
    return np.where(x<=.0031308,x*12.92,1.055*x**(1/2.4)-.055)


def decode(image, i, code):
    import bpy
    path=WORK/f'{code}-source-{i}.{"jpg" if image[:2]==bytes.fromhex("ffd8") else "png"}'
    path.write_bytes(image)
    data=bpy.data.images.load(str(path),check_existing=False)
    data.colorspace_settings.name='Non-Color'
    w,h=data.size
    pixels=np.empty(w*h*4,np.float32)
    data.pixels.foreach_get(pixels)
    bpy.data.images.remove(data)
    # glTF addresses PNG rows top-to-bottom. Blender's buffer starts at the bottom.
    return pixels.reshape(h,w,4)[::-1,:,:3].copy()


def sample(tex,uv):
    h,w,_=tex.shape
    xy=uv*[w,h]-.5
    index=np.floor(xy).astype(int)
    dx,dy=(xy-index).T[:,:,None]
    x,y=index.T
    return ((tex[y%h,x%w]*(1-dx)+tex[y%h,(x+1)%w]*dx)*(1-dy)+
            (tex[(y+1)%h,x%w]*(1-dx)+tex[(y+1)%h,(x+1)%w]*dx)*dy)


def from_source(refs):
    """Build one isolated high surface per receiver. This avoids shooting across the whole prop."""
    from mathutils.bvhtree import BVHTree
    triangles,materials=[],[]
    arrays=defaultdict(list)
    for part in refs:
        m=part.mesh
        triangles.append(m.p[part.f])
        materials.extend([m.mat]*len(part.f))
        for key,a in m.attrs.items():
            if key in ('TEXCOORD_0','TANGENT','NORMAL','COLOR_0'):
                arrays[key].append((len(materials)-len(part.f),m.attrs[key][part.f]))
    p=np.concatenate(triangles)
    faces=np.arange(len(p)*3).reshape(-1,3).tolist()
    result=NS(p=p,mat=np.asarray(materials),tree=BVHTree.FromPolygons(p.reshape(-1,3).tolist(),faces,all_triangles=True))
    result.attrs={}
    for key,ranges in arrays.items():
        attr=np.ones((len(p),3,ranges[0][1].shape[-1]))
        for i,a in ranges:
            attr[i:i+len(a)]=a
        result.attrs[key]=attr
    return result


def project(surface,high,positions,normals):
    from mathutils import Vector
    n=len(positions)
    f=np.empty(n,np.int32)
    hits=np.empty((n,3))
    misses=0
    cage=surface.cage
    starts=positions+normals*cage
    cast,near=high.tree.ray_cast,high.tree.find_nearest
    for i,(start,ray) in enumerate(zip(starts.tolist(),(-normals).tolist())):
        loc,_,idx,dist=cast(Vector(start),Vector(ray),2*cage)
        if idx is None:
            # Small overshoots occur along open leaf edges and tiny tassel gaps.
            loc,_,idx,dist=near(Vector(positions[i]))
            misses+=1
        f[i]=idx
        hits[i]=loc
    a,b,c=high.p[f].transpose(1,0,2)
    u,v,w=b-a,c-a,hits-a
    dot=lambda x,y: np.einsum('ij,ij->i',x,y)
    uu,vv,uv,wu,wv=dot(u,u),dot(v,v),dot(u,v),dot(w,u),dot(w,v)
    det=np.maximum(uu*vv-uv*uv,1.e-25)
    beta,gamma=(vv*wu-uv*wv)/det,(uu*wv-uv*wu)/det
    bary=np.stack([1-beta-gamma,beta,gamma],axis=1).clip(0,1)
    bary/=bary.sum(1,keepdims=True)
    attrs={k:np.einsum('ijk,ij->ik',a[f],bary) for k,a in high.attrs.items()}
    return attrs,high.mat[f],misses


def shade(source,attrs,material):
    """Sample source PBR and, where present, decode its own tangent-space normal into local XYZ."""
    normal=unit(attrs['NORMAL'])
    n=len(material)
    base=attrs['COLOR_0'][:,:3].copy() if 'COLOR_0' in attrs else np.ones((n,3))
    emit=np.zeros_like(normal)
    orm=np.ones_like(normal)
    for idx in np.unique(material):
        mask=material==idx
        mat=source.g['materials'][idx]
        pbr=mat['pbrMetallicRoughness']
        base[mask]*=np.array(pbr.get('baseColorFactor',[1,1,1,1])[:3])
        emit[mask]=mat.get('emissiveFactor',[0,0,0])
        orm[mask,1]=pbr.get('roughnessFactor',1)
        orm[mask,2]=pbr.get('metallicFactor',1)

        def texture(info, color=False):
            im=source.g['textures'][info['index']]['source']
            return sample((source.linear if color else source.tex)[im],attrs['TEXCOORD_0'][mask])

        if 'baseColorTexture' in pbr:
            base[mask]*=texture(pbr['baseColorTexture'],True)
        if 'emissiveTexture' in mat:
            emit[mask]*=texture(mat['emissiveTexture'],True)
        if 'metallicRoughnessTexture' in pbr:
            orm[mask,1:]*=texture(pbr['metallicRoughnessTexture'])[:,1:]
        if 'normalTexture' in mat:
            data=mat['normalTexture']
            normal_ts=texture(data)*2-1
            normal_ts[:,:2]*=data.get('scale',1)
            basis=frame(normal[mask],attrs['TANGENT'][mask])
            normal[mask]=unit(np.einsum('ij,ijk->ik',normal_ts,basis))
    return base,normal,orm,emit


def dilate(a,covered,repeat=6):
    valid=covered.copy()
    for _ in range(repeat):
        edge=valid.copy()
        for dim,direction in [(0,1),(0,-1),(1,1),(1,-1)]:
            dest=np.roll(valid,direction,axis=dim)&~edge
            if dim==0:
                dest[0 if direction>0 else -1]=False
            else:
                dest[:,0 if direction>0 else -1]=False
            y,x=np.where(dest)
            a[y,x]=a[y-(direction if dim==0 else 0),x-(direction if dim==1 else 0)]
            edge|=dest
        valid=edge


def encode_png(pixels):
    def chunk(name,data):
        return struct.pack('>I',len(data))+name+data+struct.pack('>I',zlib.crc32(name+data))
    h,w,c=pixels.shape
    assert c==3
    hdr=struct.pack('>IIBBBBB',w,h,8,2,0,0,0)
    raw=b''.join(b'\0'+row.tobytes() for row in pixels)
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',hdr)+chunk(b'IDAT',zlib.compress(raw,7))+chunk(b'IEND',b'')


def bake(code,src,surfaces,ss):
    src.tex=[decode(img,i,code) for i,img in enumerate(src.images)]
    src.linear=[from_srgb(tex) for tex in src.tex]
    pixels=np.zeros((SIZE,SIZE,12),np.float64)
    counts=np.zeros((SIZE,SIZE),np.int32)
    owner=np.full((SIZE,SIZE),-1,np.int32)
    misses,back,flips,errors=0,0,0,[]
    cache={}
    for island,s in enumerate(surfaces):
        xy,tri,w=raster(s,SIZE*ss)
        x,y=(xy//ss).T
        assert (owner[y,x]==-1).all(), 'UV 岛发生重叠'
        owner[y,x]=island
        p=lerp(s.p,tri,w)
        n=unit(lerp(s.n,tri,w))
        basis=frame(n,lerp(s.tan,tri,w))
        key=tuple(id(r) for r in s.refs)
        if key not in cache:
            cache[key]=from_source(s.refs)
        attrs,mats,miss=project(s,cache[key],p,n)
        misses+=miss
        c,shading,orm,emit=shade(src,attrs,mats)
        # B03 has inward-facing paper, post and brace faces in its double-sided
        # source. The high model shades their reverse side with the facing normal.
        double=np.array([m.get('doubleSided',False) for m in src.g['materials']])
        reverse=((shading*n).sum(1)<0)&double[mats]
        flips+=int(reverse.sum())
        shading[reverse]*=-1
        tangent=np.einsum('ijk,ik->ij',basis,shading)
        back+=int((tangent[:,2]<0).sum())
        # A back-facing fibre or side of a raised ring cannot be represented by
        # a forward tangent map. Keep its gradient and bound it at the horizon.
        tangent[:,2]=np.maximum(tangent[:,2],.025)
        tangent=unit(tangent)
        decoded=unit(np.rint((tangent*.5+.5)*255)/127.5-1)
        reconstructed=np.einsum('ij,ijk->ik',decoded,basis)
        errors.append(np.degrees(np.arccos(np.clip((reconstructed*shading).sum(1),-1,1))))
        np.add.at(pixels,(y,x),np.concatenate([c,tangent,orm,emit],axis=1))
        np.add.at(counts,(y,x),1)
    mask=counts>0
    pixels[mask]/=counts[mask,None]
    pixels[:,:,:3]=srgb(pixels[:,:,:3])
    pixels[:,:,9:]=srgb(pixels[:,:,9:])
    ts=unit(pixels[mask,3:6])
    pixels[mask,3:6]=ts*.5+.5
    pixels[~mask,3:6]=[.5,.5,1]
    pixels[~mask,6:9]=[1,1,0]
    encoded=np.rint(pixels.clip(0,1)*255).astype(np.uint8)
    dilate(encoded,mask)
    maps={}
    for i,name in enumerate(['basecolor','normal','orm','emissive']):
        if name=='emissive' and not np.any(encoded[:,:,9:]):
            continue
        maps[name]=encode_png(encoded[:,:,i*3:i*3+3])
        (WORK/(code+'-'+name+'.png')).write_bytes(maps[name])
    rays=int(counts.sum())
    stats=dict(rays=rays, nearestFallback=misses, directHitRatio=round(1-misses/rays,5),
               sourceReverseSides=flips,backfacingSamples=back, uvCoverage=round(mask.mean(),5),
               quantizationAndHemisphereErrorP95Deg=round(float(np.percentile(np.concatenate(errors),95)),4),
               tangentDeviationP50Deg=round(float(np.median(np.degrees(np.arccos(ts[:,2].clip(-1,1))))),3),
               normalXYStd=np.round(ts[:,:2].std(0),5).tolist())
    return maps,stats


def write_glb(code,source,surfaces,maps,target):
    # Preserve original hierarchy, local origins, hanging pivot, scene and layer names.
    g={key:source.g[key] for key in ('nodes','scenes','scene') if key in source.g}
    if code=='B04':
        # B04 has no pivots. Bake all static group translations into positions
        # and use a single mesh and material to reduce far-island draw calls.
        g=dict(scene=0,scenes=[dict(nodes=[0])],nodes=[dict(mesh=0,name='B04_reception',
               extras={'asset_scope':'Outdoor reception bay'})])
    g.update(asset={'version':'2.0','generator':'BOR props_bake.py'},meshes=[],materials=[],textures=[],
             samplers=[dict(magFilter=9729,minFilter=9987,wrapS=33071,wrapT=33071)],
             images=[],bufferViews=[],accessors=[])
    binbuf=bytearray()

    def view(data):
        binbuf.extend(bytes((-len(binbuf))%4))
        g['bufferViews'].append(dict(buffer=0,byteOffset=len(binbuf),byteLength=len(data)))
        binbuf.extend(data)
        return len(g['bufferViews'])-1

    def accessor(data,kind='VEC3',bounds=False):
        indices=kind=='SCALAR'
        a=np.asarray(data,dtype='<u2' if indices else '<f4')
        info=dict(bufferView=view(a.tobytes()),componentType=5123 if indices else 5126,count=len(a),type=kind)
        if bounds:
            info.update(min=a.min(0).tolist(),max=a.max(0).tolist())
        g['accessors'].append(info)
        return len(g['accessors'])-1

    for name,blob in maps.items():
        g['textures'].append(dict(sampler=0,source=len(g['images'])))
        g['images'].append(dict(name=f'{code}_{name}',mimeType='image/png',bufferView=view(blob)))
    mat_ids={}
    for i,mesh in enumerate(source.meshes[:1] if code=="B04" else source.meshes):
        sides=source.g['materials'][mesh.mat].get('doubleSided',False)
        if sides not in mat_ids:
            mat=dict(name=code+('_two_sided' if sides else '_opaque'),doubleSided=sides,
                     normalTexture={'index':1},pbrMetallicRoughness=dict(baseColorTexture={'index':0},
                     metallicRoughnessTexture={'index':2}),occlusionTexture={'index':2})
            if 'emissive' in maps:
                mat.update(emissiveFactor=[1,1,1],emissiveTexture={'index':3})
            mat_ids[sides]=len(g['materials'])
            g['materials'].append(mat)
        charts=[s for s in surfaces if s.node==i]
        indices=[]
        offset=0
        for s in charts:
            indices.extend((offset+s.f).flatten())
            offset+=len(s.p)
        assert offset<65536 and indices
        attrs={name:accessor(np.vstack([getattr(s,key) for s in charts]),kind,key=='p')
               for name,key,kind in [('POSITION','p','VEC3'),('NORMAL','n','VEC3'),
                                     ('TEXCOORD_0','uv','VEC2'),('TANGENT','tan','VEC4')]}
        prim=dict(attributes=attrs,indices=accessor(indices,'SCALAR'),material=mat_ids[sides])
        name=source.g['meshes'][i].get('name',f'{code}_part_{i}')
        if code=='B04':name='B04_reception'
        g['meshes'].append(dict(name=name,primitives=[prim]))
    binbuf.extend(bytes((-len(binbuf))%4))
    g['buffers']=[dict(byteLength=len(binbuf))]
    meta=json.dumps(g,ensure_ascii=False,separators=(',',':')).encode('utf8')
    meta+=b' '*((-len(meta))%4)
    target.write_bytes(struct.pack('<4sIII4s',b'glTF',2,len(meta)+len(binbuf)+28,len(meta),b'JSON')+
                       meta+struct.pack('<I4s',len(binbuf),b'BIN\0')+binbuf)


def verify(code,source,low):
    assert (code=='B04' or low.g['nodes']==source.g['nodes']) and 'extensionsRequired' not in low.g
    assert all(image[:8]==b'\x89PNG\r\n\x1a\n' for image in low.images)
    assert (1 if code=='B04' else len(source.meshes))==len(low.meshes)
    total=0
    for mesh in low.meshes:
        total+=len(mesh.f)
        attrs=mesh.attrs
        assert set(attrs)=={'POSITION','NORMAL','TANGENT','TEXCOORD_0'}
        uv=attrs['TEXCOORD_0']
        assert np.isfinite(uv).all() and uv.min()>=0 and uv.max()<=1
        n=attrs['NORMAL']
        t=attrs['TANGENT']
        assert np.max(abs((t[:,:3]*n).sum(1)))<1e-5
        assert np.max(abs(np.linalg.norm(n,axis=1)-1))<1e-5
        assert np.max(abs(np.linalg.norm(t[:,:3],axis=1)-1))<1e-5 and np.all(abs(t[:,3])==1)
        a,b,c=mesh.p[mesh.f].transpose(1,0,2)
        assert ((np.cross(b-a,c-a)*n[mesh.f].mean(1)).sum(1)>0).all()
    assert 100<=total<1000
    def limits(model):
        xyz=[]
        def visit(i,p):
            node=model.g['nodes'][i]
            assert 'rotation' not in node and 'matrix' not in node and 'scale' not in node
            pt=p+node.get('translation',[0,0,0])
            if 'mesh' in node:
                xyz.append(model.meshes[node['mesh']].p+pt)
            for child in node.get('children',[]):
                visit(child,pt)
        for i in model.g['scenes'][0]['nodes']:
            visit(i,np.zeros(3))
        cloud=np.vstack(xyz)
        return np.stack([cloud.min(0),cloud.max(0)])
    a,b=limits(source),limits(low)
    return dict(sourceTriangles=sum(len(m.f) for m in source.meshes),triangles=total,
                vertices=sum(len(m.p) for m in low.meshes),primitives=len(low.meshes),
                sourceBoundsM=a.round(5).tolist(),boundsM=b.round(5).tolist(),
                boundDeltaMm=np.round(np.max(abs(b-a),axis=0)*1000,3).tolist())


def run(code,ss):
    global SIZE
    SIZE=1024 if code=='B04' else 512
    started=time.perf_counter()
    src=read_glb(SRC/(code+'.glb'))
    surfaces=shape(code,src)
    density=layout(surfaces)
    maps,stats=bake(code,src,surfaces,ss)
    staged=WORK/(code+'-candidate.glb')
    write_glb(code,src,surfaces,maps,staged)
    stats.update(verify(code,src,read_glb(staged)))
    stats.update(code=code,bytes=staged.stat().st_size,uvIslands=len(surfaces),size=SIZE,
                 supersampling=ss,density=round(density,1),seconds=round(time.perf_counter()-started,2))
    (WORK/(code+'-audit.json')).write_text(json.dumps(stats,ensure_ascii=False,indent=2),encoding='utf8')
    staged.replace(OUT/(code+'.glb'))
    print('PROPS',json.dumps(stats,ensure_ascii=False),flush=True)


if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:]
    WORK.mkdir(parents=True,exist_ok=True)
    quick='--quick' in args
    if quick:args.remove('--quick')
    for code in args or ['G03','G04','G05','B03','B04']:
        run(code,1 if quick else 2)
