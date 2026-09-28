# Renders preview.jpg: every exported <key>.glb on one floor, in gallery
# order, from the gallery's isometric angle, drawn the way the gallery draws
# them: baked textures unlit, shadow masks over a flat floor, no lights. It
# imports the files rather than rebuilding, so it also checks what the
# exporter wrote. Run from worker/:
#
#   npm run gallery:preview            # all twenty
#   npm run gallery:preview -- place   # close-ups: one render per key, <key>.preview.jpg

import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ORDER = ["place", "film", "music", "palette", "recipe", "book", "trail", "prompt", "product", "app",
         "wine", "bookmark", "site", "terminal", "contact", "font", "keyboard", "gmail", "workout", "search"]
COLUMNS, SPACING = 5, 1.25
FLOOR = 0xECEEE4  # the gallery's BG in ../scene.ts


def linear(hexv):
    def ch(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (ch((hexv >> 16) & 255), ch((hexv >> 8) & 255), ch(hexv & 255), 1.0)


def emissive(material, shadow):
    """Rebuilds an imported material the way the gallery draws it: the baked texture, unlit."""
    nt = material.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return  # already converted
    # Keep the texture's UV and mapping nodes: they carry gltfpack's texture transform.
    tex = next(n for n in nt.nodes if n.type == "TEX_IMAGE")
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    nt.nodes.remove(bsdf)
    glow = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(tex.outputs["Color"], glow.inputs["Color"])
    if not shadow:
        nt.links.new(glow.outputs["Emission"], out.inputs["Surface"])
        return
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(tex.outputs["Alpha"], mix.inputs["Fac"])
    nt.links.new(nt.nodes.new("ShaderNodeBsdfTransparent").outputs[0], mix.inputs[1])
    nt.links.new(glow.outputs["Emission"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])


def stage(keys):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    cols = min(COLUMNS, len(keys))
    rows = math.ceil(len(keys) / cols)
    for i, key in enumerate(keys):
        bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, f"{key}.glb"))
        offset = Vector(((i % cols - (cols - 1) / 2) * SPACING, ((i // cols) - (rows - 1) / 2) * SPACING, 0))
        # gltfpack nests meshes under dequantizing nodes: move the top-level
        # objects, and recognize the shadow by its material.
        for ob in bpy.context.selected_objects:
            if ob.parent is None:
                ob.location += offset
            if ob.type != "MESH":
                continue
            shadow = any("-shadow" in m.name for m in ob.data.materials)
            if shadow:
                ob.location.z += 0.001
            for m in ob.data.materials:
                emissive(m, shadow)

    floor_mat = bpy.data.materials.new("floor")
    floor_mat.use_nodes = True
    nt = floor_mat.node_tree
    nt.nodes.remove(nt.nodes["Principled BSDF"])
    glow = nt.nodes.new("ShaderNodeEmission")
    glow.inputs["Color"].default_value = linear(FLOOR)
    nt.links.new(glow.outputs["Emission"], nt.nodes["Material Output"].inputs["Surface"])
    bpy.ops.mesh.primitive_plane_add(size=60)
    bpy.context.object.data.materials.append(floor_mat)

    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = (cols + rows) * SPACING * 0.78 if len(keys) > 1 else 1.4
    cam.rotation_euler = (math.radians(54.7356), 0, math.radians(45))
    cam.location = Vector((1, -1, 1)).normalized() * 30 + Vector((0, 0, 0.3))
    cam.data.clip_end = 100
    scene.collection.objects.link(cam)
    scene.camera = cam

    # No lights: everything on screen is baked, as in the gallery.
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 64
    scene.cycles.device = "GPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x = 1800 if len(keys) > 1 else 900
    scene.render.resolution_y = 1200 if len(keys) > 1 else 900


def render(path):
    bpy.context.scene.render.image_settings.file_format = "JPEG"
    bpy.context.scene.render.image_settings.quality = 85
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("WROTE", path)


keys = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if keys:
    for key in keys:
        stage([key])
        render(os.path.join(HERE, f"{key}.preview.jpg"))
else:
    stage(ORDER)
    render(os.path.join(HERE, "preview.jpg"))
