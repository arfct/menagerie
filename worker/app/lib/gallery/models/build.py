# Builds the gallery's twenty entity-type models and exports each as
# <key>.glb next to this file. Run from worker/:
#
#   npm run gallery:models
#
# Every model is lightly rounded primitive geometry (beveled boxes and
# cylinders, spheres, tori, lathes, extrusions), mostly stone neutrals with
# one or two Tailwind accents. Materials are named after their Tailwind
# token so the scene can restyle them by name. Each file is centered on X/Z
# with its base at y=0 (glTF is Y-up) and fits a roughly 0.9 x 0.9 footprint,
# matching buildIcon() in ../icons.ts. Blender coordinates here are Z-up
# with the front facing -Y, which the exporter maps to glTF +Z.

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

OUT = os.path.dirname(os.path.abspath(__file__))
WORKER = os.path.abspath(os.path.join(OUT, "..", "..", "..", ".."))
TAU = math.tau

# Tailwind v3 palette values for the tokens this set uses.
TW = {
    "stone-50": 0xFAFAF9, "stone-100": 0xF5F5F4, "stone-200": 0xE7E5E4, "stone-300": 0xD6D3D1,
    "stone-400": 0xA8A29E, "stone-500": 0x78716C, "stone-600": 0x57534E, "stone-700": 0x44403C,
    "stone-800": 0x292524, "stone-900": 0x1C1917,
    "red-500": 0xEF4444, "orange-500": 0xF97316, "amber-400": 0xFBBF24, "yellow-400": 0xFACC15,
    "lime-400": 0xA3E635, "green-400": 0x4ADE80, "emerald-500": 0x10B981, "emerald-600": 0x059669,
    "teal-500": 0x14B8A6, "cyan-500": 0x06B6D4, "sky-100": 0xE0F2FE, "sky-400": 0x38BDF8,
    "sky-500": 0x0EA5E9, "blue-500": 0x3B82F6, "blue-700": 0x1D4ED8, "indigo-500": 0x6366F1,
    "violet-500": 0x8B5CF6, "purple-500": 0xA855F7, "fuchsia-500": 0xD946EF, "pink-500": 0xEC4899,
    "rose-500": 0xF43F5E, "rose-800": 0x9F1239, "sky-700": 0x0369A1,
}


def linear(hexv):
    def ch(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (ch((hexv >> 16) & 255), ch((hexv >> 8) & 255), ch(hexv & 255), 1.0)


def mat(token, rough=0.5, metal=0.0, emit=0.0):
    """A Principled material named after its Tailwind token (plus a suffix when not the default finish)."""
    name = token if (rough, metal, emit) == (0.5, 0.0, 0.0) else f"{token}/{'glow' if emit else 'r%02d-m%02d' % (rough * 100, metal * 100)}"
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = linear(TW[token])
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = linear(TW[token])
        b.inputs["Emission Strength"].default_value = emit
    return m


# --- Mesh plumbing -----------------------------------------------------------

def link(name, data, material):
    ob = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(ob)
    if material is not None and hasattr(data, "materials"):
        data.materials.append(material)
    return ob


def from_bm(bm, name, material):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(name, me, material)


def bake(ob, bevel=0.0, segments=3, sharp=40, mods=()):
    """Applies an optional angle-limited bevel (and any extra modifiers) and shades smooth, keeping flat faces crisp."""
    for kind, props in mods:
        m = ob.modifiers.new(kind.lower(), kind)
        for k, v in props.items():
            setattr(m, k, v)
    if bevel:
        m = ob.modifiers.new("bevel", "BEVEL")
        m.width = bevel
        m.segments = segments
        m.limit_method = "ANGLE"
        m.angle_limit = math.radians(30)
        m.use_clamp_overlap = True
    if ob.modifiers or ob.type != "MESH":
        mats = list(ob.data.materials)
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        if ob.type == "MESH":
            old = ob.data
            ob.modifiers.clear()
            ob.data = me
            bpy.data.meshes.remove(old)
        else:
            if not me.materials:
                for m in mats:
                    me.materials.append(m)
            mesh_ob = link(ob.name, me, None)
            mesh_ob.matrix_world = ob.matrix_world.copy()
            mesh_ob.parent = ob.parent
            bpy.data.objects.remove(ob)
            ob = mesh_ob
    ob.data.shade_smooth()
    ob.data.set_sharp_from_angle(angle=math.radians(sharp))
    return ob


def place(ob, loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
    ob.location = loc
    ob.rotation_euler = rot
    if parent is not None:
        ob.parent = parent
    return ob


# --- Primitives --------------------------------------------------------------
# Each takes its final dimensions (so bevel widths stay true) and a location
# for its center unless noted.

def box(w, d, h, token, loc=(0, 0, 0), r=0.02, rot=(0, 0, 0), parent=None, **finish):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    ob = from_bm(bm, token, mat(token, **finish))
    return place(bake(ob, bevel=min(r, w / 2.2, d / 2.2, h / 2.2)), loc, rot, parent)


def cyl(radius, h, token, loc=(0, 0, 0), top=None, r=0.015, rot=(0, 0, 0), seg=48, parent=None, **finish):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=radius, radius2=radius if top is None else top, depth=h)
    ob = from_bm(bm, token, mat(token, **finish))
    return place(bake(ob, bevel=min(r, h / 2.2, radius / 1.1)), loc, rot, parent)


def ball(radius, token, loc=(0, 0, 0), squash=(1, 1, 1), rot=(0, 0, 0), parent=None, **finish):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=20, radius=radius)
    bmesh.ops.scale(bm, vec=squash, verts=bm.verts)
    ob = from_bm(bm, token, mat(token, **finish))
    return place(bake(ob, sharp=180), loc, rot, parent)


def torus(big, small, token, loc=(0, 0, 0), rot=(0, 0, 0), arc=TAU, seg=56, ring=18, parent=None, **finish):
    bm = bmesh.new()
    closed = abs(arc - TAU) < 1e-6
    rows = []
    for i in range(seg if closed else seg + 1):
        u = arc * i / seg
        rows.append([bm.verts.new(((big + small * math.cos(v)) * math.cos(u), (big + small * math.cos(v)) * math.sin(u), small * math.sin(v)))
                     for v in (TAU * j / ring for j in range(ring))])
    for i in range(seg):
        a, b = rows[i], rows[(i + 1) % len(rows)]
        for j in range(ring):
            bm.faces.new((a[j], b[j], b[(j + 1) % ring], a[(j + 1) % ring]))
    if not closed:
        bm.faces.new(rows[0])
        bm.faces.new(rows[-1])
    ob = from_bm(bm, token, mat(token, **finish))
    return place(bake(ob, sharp=180 if closed else 60), loc, rot, parent)


def lathe(profile, token, loc=(0, 0, 0), seg=56, squash=(1, 1, 1), **finish):
    """Spins a (radius, z) profile around Z; profile ends on the axis close it."""
    bm = bmesh.new()
    vs = [bm.verts.new((r, 0, z)) for r, z in profile]
    es = [bm.edges.new((vs[i], vs[i + 1])) for i in range(len(vs) - 1)]
    bmesh.ops.spin(bm, geom=vs + es, cent=(0, 0, 0), axis=(0, 0, 1), angle=TAU, steps=seg, use_duplicate=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.scale(bm, vec=squash, verts=bm.verts)
    ob = from_bm(bm, token, mat(token, **finish))
    return place(bake(ob, sharp=50), loc)


def prism(points, depth, token, loc=(0, 0, 0), plane="XZ", r=0.012, rot=(0, 0, 0), parent=None, **finish):
    """Extrudes a 2D outline: in XZ (standing, depth along Y, centered) or XY (lying, depth up Z)."""
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new((x, 0, y) if plane == "XZ" else (x, y, 0)) for x, y in points])
    axis = Vector((0, depth, 0)) if plane == "XZ" else Vector((0, 0, depth))
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    bmesh.ops.translate(bm, vec=axis, verts=[g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)])
    if plane == "XZ":
        bmesh.ops.translate(bm, vec=-axis / 2, verts=bm.verts)
    ob = from_bm(bm, token, mat(token, **finish))
    return place(bake(ob, bevel=min(r, depth / 2.2)), loc, rot, parent)


def curve(splines, token, loc=(0, 0, 0), rot=(0, 0, 0), flat=False, extrude=0.0, radius=0.0, **finish):
    """A curve object baked to mesh: 2D filled outlines (holes nest automatically) or a round tube along bezier points."""
    cu = bpy.data.curves.new(token, "CURVE")
    cu.dimensions = "2D" if flat else "3D"
    if flat:
        cu.fill_mode = "BOTH"
    cu.extrude = extrude
    cu.bevel_depth = radius
    cu.bevel_resolution = 4
    cu.use_fill_caps = True
    cu.resolution_u = 16
    for pts, cyclic in splines:
        if flat:
            sp = cu.splines.new("POLY")
            sp.points.add(len(pts) - 1)
            for p, (x, y) in zip(sp.points, pts):
                p.co = (x, y, 0, 1)
        else:
            sp = cu.splines.new("BEZIER")
            sp.bezier_points.add(len(pts) - 1)
            for p, co in zip(sp.bezier_points, pts):
                p.co = co
                p.handle_left_type = p.handle_right_type = "AUTO"
        sp.use_cyclic_u = cyclic
    ob = link(token, cu, mat(token, **finish))
    place(ob, loc, rot)
    return bake(ob, sharp=45)


def hinge(loc, rot):
    e = bpy.data.objects.new("hinge", None)
    bpy.context.collection.objects.link(e)
    return place(e, loc, rot)


# --- The twenty --------------------------------------------------------------
# One function per IconType. See STYLE.md for the object and accent each uses.

X90 = (math.pi / 2, 0, 0)  # stands a Z-axis primitive up to face the front (-Y)
R = math.radians


def along(d):
    """Y and Z Euler angles that point a Z-axis primitive along direction d."""
    d = Vector(d).normalized()
    return (0, math.atan2(math.hypot(d.x, d.y), d.z), math.atan2(d.y, d.x))


def m_place():
    box(0.84, 0.84, 0.07, "stone-100", (0, 0, 0.035), r=0.03)
    box(0.78, 0.08, 0.012, "stone-300", (0, 0.06, 0.074), r=0.004)
    box(0.08, 0.78, 0.012, "stone-300", (-0.12, 0, 0.075), r=0.004)
    top = 0.07
    for x, y, w, d, h, tok in (
        (-0.28, 0.32, 0.2, 0.12, 0.16, "stone-200"), (-0.28, 0.18, 0.2, 0.12, 0.11, "stone-300"),
        (-0.01, 0.26, 0.13, 0.22, 0.21, "stone-200"), (0.135, 0.26, 0.13, 0.22, 0.14, "stone-300"),
        (0.28, 0.26, 0.13, 0.22, 0.18, "stone-200"), (-0.28, -0.19, 0.2, 0.38, 0.1, "stone-300"),
    ):
        box(w, d, h, tok, (x, y, top + h / 2), r=0.015)
    box(0.44, 0.38, 0.012, "stone-200", (0.16, -0.18, 0.076), r=0.004)
    x, y = 0.16, -0.2
    cyl(0.012, 0.29, "red-500", (x, y, top + 0.145), top=0.12, r=0.01)
    ball(0.15, "red-500", (x, y, 0.44))
    ball(0.058, "stone-50", (x, y - 0.125, 0.45), squash=(1, 0.6, 1))


def m_film():
    box(0.72, 0.11, 0.42, "stone-800", (0, 0, 0.21), r=0.025)
    box(0.58, 0.012, 0.2, "stone-700", (0, -0.056, 0.19), r=0.006)
    for z, w in ((0.24, 0.4), (0.17, 0.28)):
        box(w, 0.014, 0.022, "stone-400", (-0.27 + w / 2, -0.062, z), r=0.006)
    box(0.72, 0.11, 0.08, "stone-900", (0, 0, 0.46), r=0.012)
    for x in (-0.34, -0.16, 0.02, 0.2):
        prism([(x, 0.422), (x + 0.08, 0.422), (x + 0.13, 0.498), (x + 0.05, 0.498)], 0.114, "amber-400", r=0.005)
    arm = hinge((-0.36, 0, 0.504), (0, R(-18), 0))
    box(0.72, 0.11, 0.08, "stone-900", (0.36, 0, 0.044), r=0.012, parent=arm)
    for x in (0.07, 0.25, 0.43, 0.61):
        prism([(x, 0.006), (x + 0.08, 0.006), (x + 0.03, 0.082), (x - 0.05, 0.082)], 0.114, "amber-400", r=0.005, parent=arm)
    cyl(0.024, 0.13, "stone-400", (-0.36, 0, 0.5), rot=X90, r=0.008, rough=0.3, metal=0.6)


def m_music():
    for x in (-0.34, 0.34):
        for y in (-0.24, 0.24):
            cyl(0.035, 0.03, "stone-700", (x, y, 0.015), r=0.008)
    box(0.8, 0.6, 0.1, "stone-200", (0, 0, 0.08), r=0.03, rough=0.7)
    px = -0.1
    cyl(0.26, 0.03, "stone-400", (px, 0, 0.145), r=0.01, rough=0.3, metal=0.6)
    cyl(0.25, 0.012, "stone-900", (px, 0, 0.166), r=0.004, rough=0.25)
    for rr in (0.2, 0.155):
        torus(rr, 0.003, "stone-700", (px, 0, 0.172))
    cyl(0.085, 0.014, "rose-500", (px, 0, 0.172), r=0.004)
    cyl(0.012, 0.04, "stone-300", (px, 0, 0.18), r=0.004, rough=0.3, metal=0.6)
    pivot, head = Vector((0.27, 0.18, 0.2)), Vector((0.02, -0.08, 0.2))
    cyl(0.05, 0.06, "stone-300", (0.27, 0.18, 0.16), r=0.015, rough=0.3, metal=0.6)
    d = head - pivot
    cyl(0.012, d.length, "stone-300", tuple((pivot + head) / 2), rot=along(d), r=0.005, rough=0.3, metal=0.6)
    box(0.05, 0.075, 0.022, "stone-800", tuple(head), rot=(0, 0, math.atan2(d.y, d.x) + math.pi / 2), r=0.008)
    cyl(0.03, 0.05, "stone-800", tuple(pivot - d.normalized() * 0.07), rot=along(d), r=0.01)
    cyl(0.025, 0.012, "rose-500", (0.3, -0.2, 0.136), r=0.004)


def m_palette():
    rx, ry, notch = 0.42, 0.32, R(205)
    outline = []
    for i in range(72):
        t = TAU * i / 72
        dt = math.atan2(math.sin(t - notch), math.cos(t - notch))
        s = 1 - 0.28 * math.exp(-(dt ** 2) / (2 * 0.2 ** 2))
        outline.append((rx * math.cos(t) * s, ry * math.sin(t) * s))
    hole = [(-0.2 + 0.05 * math.cos(TAU * i / 32), -0.05 + 0.05 * math.sin(TAU * i / 32)) for i in range(32)]
    curve([(outline, True), (hole, True)], "stone-100", (0, 0, 0.03), flat=True, extrude=0.02, radius=0.01, rough=0.7)
    for a, tok in zip((20, 55, 90, 125, 160), ("red-500", "amber-400", "emerald-500", "sky-500", "violet-500")):
        ball(0.075, tok, (math.cos(R(a)) * 0.27, math.sin(R(a)) * 0.19 + 0.02, 0.06), squash=(1, 1, 0.45), rough=0.3)
    brush = hinge((0.05, -0.17, 0.058), (0, R(90), R(18)))
    cyl(0.02, 0.36, "stone-700", (0, 0, -0.06), r=0.009, parent=brush)
    cyl(0.026, 0.07, "stone-300", (0, 0, 0.155), r=0.008, parent=brush, rough=0.3, metal=0.7)
    cyl(0.028, 0.1, "sky-500", (0, 0, 0.24), top=0.006, r=0.008, parent=brush)


def m_recipe():
    cyl(0.29, 0.26, "stone-100", (0, 0, 0.13), r=0.03, rough=0.4)
    torus(0.29, 0.012, "stone-300", (0, 0, 0.255))
    lathe([(0, 0.258), (0.295, 0.258), (0.305, 0.268), (0.3, 0.284), (0.26, 0.31), (0.16, 0.334), (0, 0.345)], "orange-500", rough=0.4)
    cyl(0.04, 0.04, "stone-800", (0, 0, 0.36), r=0.012)
    ball(0.05, "stone-800", (0, 0, 0.385), squash=(1, 1, 0.6))
    for s in (-1, 1):
        torus(0.06, 0.018, "stone-700", (s * 0.29, 0, 0.19), rot=(0, 0, -s * math.pi / 2), arc=math.pi)


def _book(w, d, cover, z=0.0, turn=0.0):
    b = hinge((0, 0, z), (0, 0, turn))
    box(w, d, 0.02, cover, (0, 0, 0.01), r=0.008, parent=b)
    box(w - 0.04, d - 0.03, 0.06, "stone-50", (0.01, -0.005, 0.05), r=0.006, parent=b, rough=0.9)
    box(w, d, 0.02, cover, (0, 0, 0.09), r=0.008, parent=b)
    box(0.035, d, 0.1, cover, (-w / 2 + 0.0175, 0, 0.05), r=0.012, parent=b)


def m_book():
    _book(0.64, 0.46, "stone-300")
    _book(0.58, 0.42, "blue-700", z=0.1, turn=R(-10))
    _book(0.52, 0.38, "stone-200", z=0.2, turn=R(7))


def m_trail():
    box(0.84, 0.84, 0.06, "stone-100", (0, 0, 0.03), r=0.03)
    cx, cy = -0.06, 0.08
    layers = ((0.3, "stone-200"), (0.22, "stone-300"), (0.15, "stone-200"), (0.08, "stone-300"))
    for i, (rr, tok) in enumerate(layers):
        cyl(rr, 0.05, tok, (cx - 0.012 * i, cy + 0.012 * i, 0.085 + 0.05 * i), r=0.012)
    summit = Vector((cx - 0.036, cy + 0.036, 0.26))
    cyl(0.01, 0.24, "stone-700", tuple(summit + Vector((0, 0, 0.12))), r=0.004)
    prism([(0, 0), (0.14, -0.045), (0, -0.09)], 0.012, "emerald-600", tuple(summit + Vector((0.008, 0, 0.24))), r=0.004)
    dots = [(0.36, -0.36), (0.31, -0.33), (0.265, -0.29), (0.235, -0.24), (0.225, -0.185), (0.215, -0.13)]
    for x, y in dots:
        ball(0.02, "emerald-600", (x, y, 0.062), squash=(1, 1, 0.5))
    for i, (rr, a) in enumerate(((0.26, -20), (0.26, 5), (0.185, 30), (0.185, 55), (0.115, 80))):
        layer = min(i // 2, 2)
        ccx, ccy = cx - 0.012 * layer, cy + 0.012 * layer
        ball(0.02, "emerald-600", (ccx + rr * math.cos(R(a)), ccy + rr * math.sin(R(a)), 0.11 + 0.05 * layer + 0.002), squash=(1, 1, 0.5))


def m_prompt():
    reply = hinge((0.2, 0.1, 0.44), (0, 0, 0))
    box(0.34, 0.12, 0.22, "stone-200", (0, 0, 0.11), r=0.06, parent=reply)
    prism([(0.08, 0.02), (0.15, 0.02), (0.19, -0.06)], 0.08, "stone-200", r=0.012, parent=reply)
    for w, z in ((0.2, 0.14), (0.13, 0.085)):
        box(w, 0.012, 0.024, "stone-400", (-0.1 + w / 2, -0.062, z), r=0.008, parent=reply)
    box(0.62, 0.14, 0.38, "stone-50", (-0.03, 0, 0.29), r=0.08)
    prism([(-0.25, 0.14), (-0.1, 0.14), (-0.3, 0.0)], 0.1, "stone-50", r=0.015)
    for x in (-0.16, -0.03, 0.1):
        ball(0.042, "sky-400", (x, -0.072, 0.29), squash=(1, 0.6, 1))


def m_product():
    box(0.46, 0.46, 0.4, "stone-200", (0, 0.03, 0.2), r=0.02, rough=0.8)
    box(0.48, 0.48, 0.08, "stone-200", (0, 0.03, 0.37), r=0.02, rough=0.8)
    box(0.1, 0.484, 0.012, "stone-300", (0, 0.03, 0.414), r=0.004, rough=0.6)
    box(0.1, 0.012, 0.12, "stone-300", (0, -0.212, 0.35), r=0.004, rough=0.6)
    tag = hinge((0.12, -0.24, 0), (R(-12), 0, 0))
    prism([(-0.07, 0), (0.07, 0), (0.07, 0.14), (0.035, 0.19), (-0.035, 0.19), (-0.07, 0.14)], 0.02, "indigo-500", r=0.008, parent=tag)
    torus(0.018, 0.007, "stone-50", (0, -0.011, 0.155), rot=X90, parent=tag)
    box(0.09, 0.006, 0.014, "stone-50", (0, -0.011, 0.08), r=0.003, parent=tag)
    box(0.06, 0.006, 0.014, "stone-50", (0, -0.011, 0.05), r=0.003, parent=tag)


def m_app():
    box(0.5, 0.3, 0.04, "stone-300", (0, 0, 0.02), r=0.015)
    box(0.56, 0.16, 0.56, "stone-50", (0, 0, 0.32), r=0.07)
    torus(0.12, 0.032, "violet-500", (0, -0.08, 0.32), rot=X90)
    ball(0.045, "violet-500", (0, -0.08, 0.32), squash=(1, 0.6, 1))
    ball(0.07, "stone-800", (0.24, -0.03, 0.56))


def m_wine():
    bx, by = -0.1, 0.08
    lathe([(0, 0), (0.11, 0), (0.125, 0.006), (0.132, 0.02), (0.134, 0.05), (0.134, 0.34), (0.128, 0.38), (0.11, 0.42),
           (0.075, 0.47), (0.05, 0.51), (0.042, 0.55), (0.042, 0.66), (0.047, 0.665), (0.047, 0.69), (0.04, 0.7), (0, 0.7)],
          "stone-800", (bx, by, 0), rough=0.25)
    cyl(0.137, 0.15, "stone-100", (bx, by, 0.19), r=0.006, rough=0.85)
    cyl(0.049, 0.125, "rose-800", (bx, by, 0.6375), r=0.012)
    gx, gy = 0.18, -0.14
    lathe([(0, 0), (0.08, 0), (0.085, 0.008), (0.08, 0.016), (0.02, 0.024), (0.014, 0.05), (0.014, 0.19), (0.02, 0.21),
           (0.06, 0.235), (0.088, 0.28), (0.095, 0.33), (0.09, 0.38), (0.084, 0.38), (0.089, 0.33), (0.082, 0.285),
           (0.055, 0.245), (0, 0.232)], "stone-50", (gx, gy, 0), rough=0.2)
    cyl(0.083, 0.012, "rose-800", (gx, gy, 0.3), r=0.004, rough=0.15)


def m_bookmark():
    box(0.42, 0.34, 0.03, "stone-300", (0, 0.04, 0.015), r=0.012)
    box(0.42, 0.04, 0.48, "stone-300", (0, 0.19, 0.27), r=0.015)
    band = hinge((0, -0.02, 0.03), (R(-12), 0, 0))
    prism([(-0.15, 0), (0, 0.12), (0.15, 0), (0.15, 0.6), (-0.15, 0.6)], 0.05, "pink-500", r=0.015, parent=band)


def m_site():
    for s in (-1, 1):
        box(0.1, 0.18, 0.04, "stone-300", (s * 0.26, 0, 0.02), r=0.015)
    box(0.8, 0.07, 0.46, "stone-50", (0, 0, 0.27), r=0.025)
    box(0.8, 0.07, 0.09, "stone-200", (0, 0, 0.545), r=0.025)
    for x in (-0.34, -0.29, -0.24):
        ball(0.018, "stone-400", (x, -0.036, 0.545))
    box(0.36, 0.02, 0.035, "stone-50", (0.08, -0.036, 0.545), r=0.01)
    box(0.68, 0.02, 0.15, "cyan-500", (0, -0.036, 0.39), r=0.008)
    for w, z in ((0.36, 0.26), (0.28, 0.21), (0.32, 0.16)):
        box(w, 0.02, 0.028, "stone-300", (-0.34 + w / 2, -0.036, z), r=0.008)
    box(0.24, 0.02, 0.13, "stone-200", (0.22, -0.036, 0.21), r=0.008)


def m_terminal():
    box(0.46, 0.4, 0.06, "stone-300", (0, 0.02, 0.03), r=0.02)
    box(0.64, 0.46, 0.46, "stone-200", (0, 0.02, 0.29), r=0.05)
    box(0.5, 0.03, 0.32, "stone-300", (0, -0.21, 0.33), r=0.03)
    box(0.44, 0.03, 0.26, "stone-900", (0, -0.222, 0.33), r=0.03, rough=0.25)
    arm = hinge((-0.15, -0.24, 0.4), (0, 0, 0))
    for s in (-1, 1):
        box(0.05, 0.01, 0.014, "green-400", (0.016, 0, s * 0.014), rot=(0, s * R(40), 0), r=0.004, parent=arm, emit=1.5)
    box(0.05, 0.01, 0.024, "green-400", (-0.07, -0.24, 0.4), r=0.004, emit=1.5)
    for w, z in ((0.22, 0.34), (0.16, 0.29)):
        box(w, 0.01, 0.014, "stone-600", (-0.18 + w / 2, -0.239, z), r=0.004)
    box(0.16, 0.012, 0.02, "stone-500", (0.17, -0.215, 0.12), r=0.005)
    box(0.04, 0.012, 0.04, "stone-400", (-0.24, -0.215, 0.12), r=0.008)


def m_contact():
    cyl(0.28, 0.07, "stone-200", (0, 0, 0.035), r=0.02)
    lathe([(0, 0.07), (0.23, 0.07), (0.236, 0.09), (0.228, 0.18), (0.2, 0.25), (0.14, 0.3), (0.07, 0.325), (0, 0.33)],
          "teal-500", squash=(1, 0.72, 1))
    cyl(0.058, 0.08, "stone-100", (0, 0, 0.35), r=0.01)
    ball(0.145, "stone-100", (0, 0, 0.5), squash=(0.94, 1, 1.07))


def m_font():
    box(0.62, 0.34, 0.05, "stone-100", (0, 0, 0.025), r=0.02)
    box(0.56, 0.02, 0.012, "stone-400", (0, -0.13, 0.056), r=0.004)
    outer = [(-0.24, 0), (-0.075, 0.6), (0.075, 0.6), (0.24, 0), (0.11, 0), (0.075, 0.14), (-0.075, 0.14), (-0.11, 0)]
    inner = [(-0.045, 0.25), (0.045, 0.25), (0, 0.42)]
    curve([(outer, True), (inner, True)], "fuchsia-500", (0, 0.02, 0.062), rot=X90, flat=True, extrude=0.045, radius=0.012)


def m_keyboard():
    kb = hinge((0, 0, 0), (R(4), 0, 0))
    box(0.84, 0.4, 0.06, "stone-300", (0, 0, 0.03), r=0.025, parent=kb)
    keys = [(r, -0.35 + c * 0.1, 0.085) for r in range(3) for c in range(8)]
    keys += [(3, x, 0.085) for x in (-0.35, -0.25, 0.25, 0.35)]
    for row, x, w in keys:
        tok = "yellow-400" if (row, round(x, 2)) in ((0, -0.35), (2, 0.35)) else "stone-50"
        box(w, 0.08, 0.045, tok, (x, 0.135 - row * 0.09, 0.0825), r=0.018, parent=kb)
    box(0.38, 0.08, 0.045, "stone-200", (0, 0.135 - 3 * 0.09, 0.0825), r=0.018, parent=kb)


def _envelope(x, y, z, seal=False):
    e = hinge((x, y, z), (0, 0, 0))
    box(0.34, 0.02, 0.24, "stone-50", (0, 0, 0.12), r=0.01, parent=e, rough=0.8)
    for s in (-1, 1):
        box(0.19, 0.008, 0.016, "stone-300", (s * 0.08, -0.011, 0.185), rot=(0, -s * R(33), 0), r=0.004, parent=e)
    if seal:
        cyl(0.032, 0.012, "purple-500", (0, -0.014, 0.135), rot=X90, r=0.004, parent=e)


def m_gmail():
    box(0.62, 0.36, 0.05, "stone-300", (0, 0, 0.025), r=0.02)
    for y, h in ((-0.15, 0.14), (-0.03, 0.2), (0.09, 0.26), (0.17, 0.32)):
        box(0.62, 0.024, h, "stone-200", (0, y, 0.05 + h / 2), r=0.01)
    _envelope(-0.08, -0.09, 0.05)
    _envelope(0.05, 0.03, 0.1, seal=True)
    _envelope(-0.03, 0.13, 0.16)
    box(0.09, 0.026, 0.05, "purple-500", (0.22, -0.03, 0.27), r=0.012)


def m_workout():
    cyl(0.03, 0.66, "stone-400", (0, 0, 0.16), rot=(0, math.pi / 2, 0), r=0.01, rough=0.3, metal=0.7)
    cyl(0.036, 0.2, "stone-600", (0, 0, 0.16), rot=(0, math.pi / 2, 0), r=0.01, rough=0.8)
    for s in (-1, 1):
        cyl(0.16, 0.07, "stone-800", (s * 0.19, 0, 0.16), rot=(0, math.pi / 2, 0), r=0.02)
        cyl(0.125, 0.06, "lime-400", (s * 0.255, 0, 0.16), rot=(0, math.pi / 2, 0), r=0.018)
        cyl(0.045, 0.04, "stone-400", (s * 0.305, 0, 0.16), rot=(0, math.pi / 2, 0), r=0.01, rough=0.3, metal=0.7)


def m_search():
    c = Vector((-0.08, 0, 0.52))
    d = Vector((math.sin(R(30)), 0, -math.cos(R(30))))
    box(0.3, 0.26, 0.07, "stone-200", (c.x + d.x * 0.56, 0, 0.035), r=0.025)
    torus(0.2, 0.04, "stone-800", tuple(c), rot=X90)
    cyl(0.175, 0.02, "sky-100", tuple(c), rot=X90, r=0.006, rough=0.1)
    cyl(0.032, 0.07, "stone-800", tuple(c + d * 0.27), rot=along(d), r=0.01)
    cyl(0.042, 0.28, "blue-500", tuple(c + d * 0.44), rot=along(d), r=0.03)

def _marble(c, r, base, band, axis, phase, width=0.11):
    """A glass marble with two bands wound from one cut line to the other, painted onto the sphere's faces."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=96, v_segments=48, radius=r)
    a = Vector(axis).normalized()
    u = a.orthogonal().normalized()
    v = a.cross(u)
    for f in bm.faces:
        n = f.calc_center_median().normalized()
        z = n.dot(a)
        th = math.atan2(n.dot(v), n.dot(u))
        s = ((th - phase) / TAU - 0.85 * (z + 1) / 2) % 0.5
        f.material_index = 1 if s < width else 0
    ob = from_bm(bm, base, mat(base, rough=0.25))
    ob.data.materials.append(mat(band, rough=0.25))
    return place(bake(ob, sharp=180), tuple(c))


def m_marble():
    lathe([(0, 0), (0.3, 0), (0.345, 0.018), (0.365, 0.07), (0.345, 0.078), (0.31, 0.04), (0, 0.032)], "stone-300", rough=0.6)
    r, floor = 0.112, 0.032
    seats = [(-0.115, -0.07), (0.115, -0.07), (0, 0.13)]
    for (x, y), axis, ph in zip(seats, ((0.3, 0.2, 1), (1, 0.4, 0.3), (0.2, 1, 0.5)), (0.3, 1.9, 4.0)):
        _marble(Vector((x, y, floor + r)), r, "stone-50", "sky-700", axis, ph)
    # The fourth rests in the hollow the three leave, so the stack stands taller than the dish;
    # it reverses the colors, the way a collector's dish mixes them.
    top = Vector((0, -0.003, floor + r + math.sqrt((2 * r) ** 2 - 0.133 ** 2)))
    _marble(top, r, "sky-700", "stone-50", (0.7, -0.5, 0.6), 2.6, width=0.13)


MODELS = {
    "place": m_place, "film": m_film, "music": m_music, "palette": m_palette, "recipe": m_recipe,
    "book": m_book, "trail": m_trail, "prompt": m_prompt, "product": m_product, "app": m_app,
    "wine": m_wine, "bookmark": m_bookmark, "site": m_site, "terminal": m_terminal, "contact": m_contact,
    "font": m_font, "keyboard": m_keyboard, "gmail": m_gmail, "workout": m_workout, "search": m_search,
    "marble": m_marble,
}


# --- Bake and export ----------------------------------------------------------
# The gallery draws each model unlit with its lighting baked in by Cycles:
# soft sun shadows, ambient occlusion, and bounce light between parts and off
# the floor. Matte lighting is view-independent, so the baked result holds
# as the camera orbits. Floor shadows are not baked: the gallery casts them
# live from a light aimed along SUN, so they follow a model that lifts.

FLOOR = 0xECEEE4                  # the gallery background in ../scene.ts
SUN = Vector((-6, -3, 7))         # toward the light: upper left, three's (-6, 7, 3), so shadows fall right, in view
SUN_STRENGTH, SKY_STRENGTH = 2.37, 0.62  # the open floor bakes to FLOOR
SHOULDER = 0.8                    # linear value where highlights start rolling off instead of clipping
TEXTURE, PROBE_TEXTURE, SAMPLES = 1024, 64, 512


def join_centered():
    """Joins every mesh into one object in world space, centered on X/Y with its base at Z=0."""
    bpy.context.view_layer.update()
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in meshes:
        if o.data.users > 1:
            o.data = o.data.copy()
        o.data.transform(o.matrix_world)
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o)
    for o in meshes:
        o.parent = None
        o.matrix_world = Matrix.Identity(4)
    pts = [v.co for o in meshes for v in o.data.vertices]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    shift = Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
    for o in meshes:
        o.data.transform(shift)
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    return ob, hi - lo


def unwrap(ob):
    while ob.data.uv_layers:
        ob.data.uv_layers.remove(ob.data.uv_layers[0])
    ob.data.uv_layers.new(name="bake")
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.006, area_weight=0.0)
    bpy.ops.object.mode_set(mode="OBJECT")


def plane(name, size, token_hex, loc=(0, 0, 0)):
    bm = bmesh.new()
    bm.loops.layers.uv.new("bake")
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=size / 2, calc_uvs=True)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    m = bpy.data.materials.new(f"{name}-bake")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = linear(token_hex)
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    ob = link(name, me, m)
    ob.location = loc
    return ob


def stage_lighting():
    scene = bpy.context.scene
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = linear(FLOOR)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = SKY_STRENGTH
    scene.world = world
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = SUN_STRENGTH
    sun.data.angle = math.radians(10)
    sun.rotation_euler = SUN.to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = SAMPLES
    scene.cycles.device = "GPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    bake = scene.render.bake
    bake.margin = 8
    bake.use_pass_direct = bake.use_pass_indirect = bake.use_pass_diffuse = bake.use_pass_emit = True
    bake.use_pass_glossy = bake.use_pass_transmission = False


def bake_into(ob, image):
    for m in ob.data.materials:
        for n in m.node_tree.nodes:
            if n.type == "BSDF_PRINCIPLED":
                n.inputs["Metallic"].default_value = 0.0  # diffuse-only bake: keep metal parts from going black
        node = m.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        m.node_tree.nodes.active = node
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="COMBINED")


def textured(ob, image, name, alpha=False):
    """Replaces every material on ob with one that shows the baked image."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = image
    m.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha:
        m.node_tree.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = 1.0
    ob.data.materials.clear()
    ob.data.materials.append(m)
    for p in ob.data.polygons:
        p.material_index = 0


def finish(key):
    """Bakes the model's lighting and exports <key>.glb."""
    import numpy as np

    ob, size = join_centered()
    ob.name = ob.data.name = key
    unwrap(ob)
    stage_lighting()

    floor = plane("floor", 8, FLOOR)
    hdr = bpy.data.images.new(f"{key}-hdr", TEXTURE, TEXTURE, float_buffer=True)
    bake_into(ob, hdr)
    rgba = np.array(hdr.pixels[:]).reshape(-1, 4)
    peak = rgba[:, :3].max()
    c = rgba[:, :3]
    over = np.maximum(c - SHOULDER, 0)
    c = np.where(c > SHOULDER, SHOULDER + (1 - SHOULDER) * (1 - np.exp(-over / (1 - SHOULDER))), c)
    rgba[:, :3] = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 0), 1 / 2.4) - 0.055)
    rgba[:, 3] = 1
    lit = bpy.data.images.new(f"{key}-lit", TEXTURE, TEXTURE)
    lit.pixels[:] = rgba.ravel()

    # Calibration probe: open floor away from the model, lit the same way.
    # Its value is what the lights put on the floor; it should match FLOOR.
    floor.hide_render = True
    probe = plane("probe", 1.0, FLOOR, (3, 3, 0))
    raw = bpy.data.images.new("probe", PROBE_TEXTURE, PROBE_TEXTURE, float_buffer=True)
    bake_into(probe, raw)
    unlit = float(np.median(np.array(raw.pixels[:]).reshape(-1, 4)[:, :3].mean(axis=1)))
    for o in (floor, probe):
        bpy.data.objects.remove(o)

    textured(ob, lit, f"{key}-lit")
    lit.filepath_raw = os.path.join(bpy.app.tempdir, f"{lit.name}.png")
    lit.file_format = "PNG"
    lit.save()

    path = os.path.join(OUT, f"{key}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=False, export_apply=True, export_yup=True,
                              export_cameras=False, export_lights=False, export_image_format="WEBP", export_image_quality=82)
    # Meshopt compression and quantization cut the geometry about fourfold;
    # the gallery's GLTFLoader decodes it with three's MeshoptDecoder.
    import subprocess
    packed = path + ".packing.glb"
    subprocess.run(["npx", "--no-install", "gltfpack", "-i", path, "-o", packed, "-cc", "-kn", "-km"], cwd=WORKER, check=True, capture_output=True)
    os.replace(packed, path)
    print(f"MODEL {key:9s} {size.x:.2f} x {size.y:.2f} x {size.z:.2f}  {os.path.getsize(path) // 1024} KB  "
          f"floor {unlit:.3f} (target {linear(FLOOR)[1]:.3f})  peak {peak:.2f}")


def main():
    """With keys, builds those in this process. Without, runs one Blender process per model, retrying crashes."""
    import subprocess

    keys = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if keys:
        for key in keys:
            bpy.ops.wm.read_factory_settings(use_empty=True)
            MODELS[key]()
            finish(key)
        return
    # Cycles' Metal backend occasionally crashes while caching kernels;
    # separate processes keep one crash from losing the rest of the set.
    for key in MODELS:
        for attempt in range(3):
            run = subprocess.run([bpy.app.binary_path, "-b", "--factory-startup", "--python", __file__, "--", key],
                                 capture_output=True, text=True)
            lines = [ln for ln in run.stdout.splitlines() if ln.startswith("MODEL")]
            if run.returncode == 0 and lines:
                print(lines[-1], flush=True)
                break
            print(f"RETRY {key} (exit {run.returncode})", flush=True)
        else:
            sys.exit(f"{key} failed three times")


main()
