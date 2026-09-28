# Renders preview.jpg: every exported <key>.glb on one floor, in gallery
# order, from the gallery's isometric angle. It imports the files rather than
# rebuilding, so it also checks what the exporter wrote. Run from worker/:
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


def stage(keys):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    cols = min(COLUMNS, len(keys))
    rows = math.ceil(len(keys) / cols)
    for i, key in enumerate(keys):
        bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, f"{key}.glb"))
        root = bpy.data.objects[key]
        root.location = ((i % cols - (cols - 1) / 2) * SPACING, ((i // cols) - (rows - 1) / 2) * SPACING, 0)

    floor_mat = bpy.data.materials.new("floor")
    floor_mat.use_nodes = True
    floor_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = linear(FLOOR)
    floor_mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    bpy.ops.mesh.primitive_plane_add(size=60)
    bpy.context.object.data.materials.append(floor_mat)

    world = bpy.data.worlds.new("world")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = linear(FLOOR)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.45
    scene.world = world

    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.4
    sun.data.angle = math.radians(12)
    sun.rotation_euler = (math.radians(38), math.radians(-18), math.radians(-35))
    scene.collection.objects.link(sun)

    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = (cols + rows) * SPACING * 0.78 if len(keys) > 1 else 1.4
    cam.rotation_euler = (math.radians(54.7356), 0, math.radians(45))
    cam.location = Vector((1, -1, 1)).normalized() * 30 + Vector((0, 0, 0.3))
    cam.data.clip_end = 100
    scene.collection.objects.link(cam)
    scene.camera = cam

    scene.render.engine = "CYCLES"
    scene.cycles.samples = 96
    scene.cycles.use_denoising = True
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
