"""
Poddy Server Run — procedural scene builder for Blender 4.x.

Builds a datacenter scene: a ~2m server rack with GPU cards, and Poddy
(assets/poddy.png) on an alpha-blended image plane running a seamless
circular loop around the rack (frames 1-180 @ 30fps).

Run headless:
    blender --background --python build_scene.py

Saves poddy_server_run.blend next to this script.
"""

import bpy
import math
import os
from mathutils import Vector

# ---------------------------------------------------------------- config

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() \
    else bpy.path.abspath("//")
PODDY_IMG = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "assets", "poddy.png"))
BLEND_PATH = os.path.join(SCRIPT_DIR, "poddy_server_run.blend")

FRAME_START = 1
FRAME_END = 180          # one full loop; frame 181 pose == frame 1 pose
FPS = 30
LOOP_RADIUS = 3.0        # metres
PODDY_HEIGHT = 1.1       # metres (image is 1287x1080)
PODDY_BOB_AMP = 0.07
PODDY_TILT_DEG = 8.0     # forward lean

# ---------------------------------------------------------------- helpers

def mat_principled(name, base_color, metallic=0.0, roughness=0.5,
                   emission=None, emission_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None:
        sock = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
        if sock:
            sock.default_value = (*emission, 1.0)
        strength = bsdf.inputs.get("Emission Strength")
        if strength:
            strength.default_value = emission_strength
    return m


def add_box(name, location, dimensions, material, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location)
    ob = bpy.context.active_object
    ob.name = name
    ob.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material:
        ob.data.materials.append(material)
    if parent:
        ob.parent = parent
    return ob


def set_linear(ob):
    if not (ob.animation_data and ob.animation_data.action):
        return
    action = ob.animation_data.action
    slot = ob.animation_data.action_slot
    if hasattr(action, "layers"):  # Blender 4.4+/5.x slotted actions
        fcurves = (fc for layer in action.layers for strip in layer.strips
                   for cb in strip.channelbags if slot is None or cb.slot == slot
                   for fc in cb.fcurves)
    else:  # Blender <= 4.3 legacy actions
        fcurves = action.fcurves
    for fc in fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'

# ---------------------------------------------------------------- scene reset

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- materials

mat_floor   = mat_principled("Floor", (0.035, 0.04, 0.05), roughness=0.85)
mat_frame   = mat_principled("RackFrame", (0.02, 0.02, 0.025), metallic=0.9, roughness=0.35)
mat_shelf   = mat_principled("Shelf", (0.05, 0.055, 0.06), metallic=0.8, roughness=0.45)
mat_pcb     = mat_principled("PCB", (0.015, 0.18, 0.05), roughness=0.5)
mat_heatsink = mat_principled("Heatsink", (0.08, 0.08, 0.09), metallic=0.95, roughness=0.3)
mat_fan     = mat_principled("Fan", (0.015, 0.015, 0.018), roughness=0.6)
mat_strip   = mat_principled("GlowStrip", (0.0, 0.2, 0.4), roughness=0.4,
                             emission=(0.05, 0.5, 1.0), emission_strength=6.0)
mat_strip2  = mat_principled("GlowStripGreen", (0.0, 0.3, 0.1), roughness=0.4,
                             emission=(0.1, 1.0, 0.35), emission_strength=4.0)

# ---------------------------------------------------------------- floor

add_box("Floor", (0, 0, -0.05), (40.0, 40.0, 0.1), mat_floor)

# ---------------------------------------------------------------- server rack (~2m)

RACK_W, RACK_D, RACK_H = 0.9, 0.75, 2.0
POST = 0.05

rack_root = bpy.data.objects.new("Rack", None)
bpy.context.collection.objects.link(rack_root)

# corner posts
for sx in (-1, 1):
    for sy in (-1, 1):
        add_box("Post", (sx * (RACK_W / 2 - POST / 2),
                         sy * (RACK_D / 2 - POST / 2), RACK_H / 2),
                (POST, POST, RACK_H), mat_frame, parent=rack_root)

# top / bottom rails (front and back)
for z in (POST / 2, RACK_H - POST / 2):
    for sy in (-1, 1):
        add_box("Rail", (0, sy * (RACK_D / 2 - POST / 2), z),
                (RACK_W, POST, POST), mat_frame, parent=rack_root)

# side rails
for z in (POST / 2, RACK_H - POST / 2):
    for sx in (-1, 1):
        add_box("SideRail", (sx * (RACK_W / 2 - POST / 2), 0, z),
                (POST, RACK_D - 2 * POST, POST), mat_frame, parent=rack_root)

# vertical glow strips on the two front posts (front = -Y, camera side)
for sx in (-1, 1):
    add_box("RackGlow", (sx * (RACK_W / 2 - POST / 2),
                         -RACK_D / 2 - 0.002, RACK_H / 2),
            (0.015, 0.006, RACK_H * 0.9), mat_strip, parent=rack_root)

# ---------------------------------------------------------------- GPU shelves

SHELF_ZS = (0.4, 0.8, 1.2, 1.6)
CARD_W, CARD_D, CARD_T = 0.30, 0.55, 0.015

gpu_index = 0
for shelf_i, sz in enumerate(SHELF_ZS):
    add_box("Shelf_%d" % shelf_i, (0, 0, sz),
            (RACK_W - 2 * POST, RACK_D - 2 * POST, 0.03), mat_shelf, parent=rack_root)
    top = sz + 0.015  # shelf top surface
    for cx in (-0.18, 0.18):
        gpu_index += 1
        name = "GPU_%d" % gpu_index
        z = top + CARD_T / 2
        add_box(name + "_PCB", (cx, 0, z), (CARD_W, CARD_D, CARD_T),
                mat_pcb, parent=rack_root)
        # heatsink
        add_box(name + "_Heatsink", (cx, 0.05, z + CARD_T / 2 + 0.02),
                (CARD_W * 0.7, 0.22, 0.04), mat_heatsink, parent=rack_root)
        # fan on top of the card (cylinder standing vertically)
        bpy.ops.mesh.primitive_cylinder_add(radius=0.07, depth=0.02,
                                            location=(cx, -0.16, z + CARD_T / 2 + 0.012))
        fan = bpy.context.active_object
        fan.name = name + "_Fan"
        fan.data.materials.append(mat_fan)
        fan.parent = rack_root
        # emissive accent strip along the card's front edge
        add_box(name + "_Strip", (cx, -CARD_D / 2 + 0.01, z + CARD_T / 2 + 0.008),
                (CARD_W * 0.9, 0.012, 0.012),
                mat_strip2 if gpu_index % 2 else mat_strip, parent=rack_root)

# ---------------------------------------------------------------- Poddy image plane

if not os.path.isfile(PODDY_IMG):
    raise FileNotFoundError("Poddy texture not found: %s" % PODDY_IMG)
img = bpy.data.images.load(PODDY_IMG)
aspect = img.size[0] / img.size[1]   # 1287/1080

mat_poddy = bpy.data.materials.new("Poddy")
mat_poddy.use_nodes = True
nt = mat_poddy.node_tree
bsdf = nt.nodes["Principled BSDF"]
tex = nt.nodes.new("ShaderNodeTexImage")
tex.image = img
nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
emis_sock = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
if emis_sock:
    nt.links.new(tex.outputs["Color"], emis_sock)
    bsdf.inputs["Emission Strength"].default_value = 0.7
bsdf.inputs["Roughness"].default_value = 0.6
# alpha handling across Blender 4.x versions
if hasattr(mat_poddy, "surface_render_method"):   # Blender 4.2+
    mat_poddy.surface_render_method = 'DITHERED'
elif hasattr(mat_poddy, "blend_method"):          # Blender 4.0/4.1
    mat_poddy.blend_method = 'BLEND'

# parent empty carries the circular path + yaw; child plane carries bob/tilt
bpy.ops.object.empty_add(type='PLAIN_AXES', location=(LOOP_RADIUS, 0, 0))
rig = bpy.context.active_object
rig.name = "PoddyRig"

bpy.ops.mesh.primitive_plane_add(size=1.0)
poddy = bpy.context.active_object
poddy.name = "Poddy"
poddy.scale = (PODDY_HEIGHT * aspect, PODDY_HEIGHT, 1.0)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
poddy.data.materials.append(mat_poddy)
poddy.parent = rig
# stand upright (plane's local +Y -> world +Z) and lean slightly forward
poddy.rotation_euler = (math.radians(90.0 + PODDY_TILT_DEG), 0.0, 0.0)

# ---- circular loop: position + tangent-facing yaw on the rig
# frame f: angle a = 2*pi*(f-1)/180  ->  frame 181 pose == frame 1 pose
for f in range(FRAME_START, FRAME_END + 2):
    a = 2.0 * math.pi * (f - FRAME_START) / FRAME_END
    rig.location = (LOOP_RADIUS * math.cos(a), LOOP_RADIUS * math.sin(a), 0.0)
    rig.keyframe_insert("location", frame=f)
    # plane normal (-Y after the X-rotation) must match velocity (-sin a, cos a)
    rig.rotation_euler = (0.0, 0.0, a + math.pi)
    rig.keyframe_insert("rotation_euler", frame=f)
set_linear(rig)

# ---- vertical bob on the child plane (two bobs per loop, seamless)
bob_base = PODDY_HEIGHT / 2 + 0.05
for f in range(FRAME_START, FRAME_END + 2):
    a = 2.0 * math.pi * (f - FRAME_START) / FRAME_END
    poddy.location = (0.0, 0.0, bob_base + PODDY_BOB_AMP * math.sin(4.0 * a))
    poddy.keyframe_insert("location", frame=f)
set_linear(poddy)

# ---------------------------------------------------------------- lighting

bpy.ops.object.light_add(type='AREA', location=(4.5, -4.0, 7.0))
key = bpy.context.active_object
key.name = "KeyLight"
key.data.energy = 1200.0
key.data.shape = 'DISK'
key.data.size = 5.0
key.rotation_euler = (math.radians(28), math.radians(20), math.radians(40))

bpy.ops.object.light_add(type='AREA', location=(-5.0, 3.0, 4.0))
fill = bpy.context.active_object
fill.name = "FillLight"
fill.data.energy = 500.0
fill.data.size = 4.0
fill.rotation_euler = (math.radians(60), 0.0, math.radians(-130))

bpy.ops.object.light_add(type='POINT', location=(0.0, 0.0, 1.3))
pt = bpy.context.active_object
pt.name = "RackGlowLight"
pt.data.energy = 80.0
pt.data.color = (0.25, 0.55, 1.0)
pt.data.shadow_soft_size = 0.3

# world background: dim blue-grey
scene.world = bpy.data.worlds.new("World") if not scene.world else scene.world
scene.world.use_nodes = True
bg = scene.world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.012, 0.015, 0.03, 1.0)
bg.inputs["Strength"].default_value = 0.6

# ---------------------------------------------------------------- camera

bpy.ops.object.empty_add(type='PLAIN_AXES', location=(0, 0, 1.0))
cam_target = bpy.context.active_object
cam_target.name = "CameraTarget"

bpy.ops.object.camera_add(location=(8.5, -8.5, 5.5))
cam = bpy.context.active_object
cam.name = "Camera"
cam.data.lens = 45.0
con = cam.constraints.new('TRACK_TO')
con.target = cam_target
con.track_axis = 'TRACK_NEGATIVE_Z'
con.up_axis = 'UP_Y'
scene.camera = cam

# ---------------------------------------------------------------- render settings

try:
    scene.render.engine = 'BLENDER_EEVEE_NEXT'   # Blender 4.2+
except Exception:
    scene.render.engine = 'BLENDER_EEVEE'        # Blender 4.0/4.1

scene.render.resolution_x = 1920
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = os.path.join(SCRIPT_DIR, "renders", "poddy_")
scene.render.fps = FPS
scene.render.fps_base = 1.0
scene.frame_start = FRAME_START
scene.frame_end = FRAME_END
scene.frame_set(FRAME_START)

# ---------------------------------------------------------------- save

bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
print("Saved:", BLEND_PATH)
