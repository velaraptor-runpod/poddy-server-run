"""
build_level.py - Generates the "Poddy Server Run" level for Unreal Engine 5.3+.

Run this inside the Unreal Editor (Python console or File -> Execute Python
Script) with the PoddyServerRun project open. It will:

  1. Import Content/poddy.png as a texture (copy it there first - Unreal
     cannot import the .webp original).
  2. Create materials (dark rack metal, green PCB, emissive accents, and a
     translucent unlit material for the Poddy sprite).
  3. Build the floor, a server rack out of scaled cube actors, and GPU cards
     (green PCB boxes with emissive accent strips and fan pucks) on the
     rack's shelves.
  4. Spawn Poddy as a plane actor using the imported texture's alpha.
  5. Create a Level Sequence that runs Poddy in a circle around the rack over
     ~6 seconds with a gentle vertical bob, plus a camera cut to a
     CineCameraActor that frames the scene.
  6. Add a directional "sun" light and colored point lights, spawn a looping
     LevelSequenceActor, point the editor viewport at the scene, and save
     everything.

Re-running the script is safe: it rebuilds the generated level, actors, and
assets from scratch (anything under the PoddyServerRun outliner folder or the
/Game/Poddy/{Textures,Materials,Sequences} content folders is replaced).

Tunable values live in the CONFIG section just below.
"""

import math
import os

import unreal

# ----------------------------------------------------------------------------
# CONFIG
# ----------------------------------------------------------------------------

# Source image. Copy <repo>/assets/poddy.png into this project's Content/
# folder before running (UE cannot import the .webp original).
PNG_FILE_NAME = "poddy.png"
PODDY_IMAGE_ASPECT = 1287.0 / 1080.0  # width / height of the source image

# Generated content lives here.
CONTENT_ROOT = "/Game/Poddy"
LEVEL_PACKAGE = CONTENT_ROOT + "/Maps"
LEVEL_NAME = "L_PoddyServerRun"
LEVEL_PATH = LEVEL_PACKAGE + "/" + LEVEL_NAME
TEXTURE_PATH = CONTENT_ROOT + "/Textures/T_Poddy"
SEQUENCE_PATH = CONTENT_ROOT + "/Sequences/LS_PoddyRun"

# Outliner folder prefix for everything we spawn; also used for cleanup when
# the script is re-run.
ACTOR_FOLDER = "PoddyServerRun"

# Animation.
FPS = 30
LAP_SECONDS = 6.0
TOTAL_FRAMES = int(FPS * LAP_SECONDS)  # 180
ORBIT_KEYS = 12  # keyframes per lap (positions interpolate smoothly between)

# Poddy sprite.
ORBIT_RADIUS = 300.0        # cm, around the rack at the origin
PODDY_HEIGHT_CM = 120.0     # world-space height of the sprite plane
PODDY_BASE_Z = 80.0         # hover height of the plane pivot (its center)
PODDY_BOB_AMPLITUDE = 15.0  # cm of vertical bobbing
PODDY_BOBS_PER_LAP = 2      # number of hops per lap
PODDY_ROLL = 90.0           # set to -90.0 if the sprite renders upside down

# Camera.
CAMERA_LOCATION = (620.0, -520.0, 330.0)
CAMERA_TARGET = (0.0, 0.0, 105.0)
CAMERA_FOCAL_MM = 40.0
CAMERA_F_STOP = 8.0

# Engine content meshes (always present).
CUBE_MESH = "/Engine/BasicShapes/Cube"
PLANE_MESH = "/Engine/BasicShapes/Plane"
CYLINDER_MESH = "/Engine/BasicShapes/Cylinder"

# Rack layout (cm). The engine Cube mesh is 100x100x100, so scale 1.0 == 100cm.
RACK_HALF = 45.0            # posts sit at (+-45, +-45)
RACK_HEIGHT = 240.0
SHELF_ZS = (40.0, 80.0, 120.0, 160.0, 200.0)
GPU_SHELF_ZS = (80.0, 120.0, 160.0)
GPU_YS = (-34.5, -11.5, 11.5, 34.5)


# ----------------------------------------------------------------------------
# Small helpers
# ----------------------------------------------------------------------------

def log(message):
    unreal.log("[PoddyServerRun] " + str(message))


def warn(message):
    unreal.log_warning("[PoddyServerRun] " + str(message))


def level_subsystem():
    return unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)


def actor_subsystem():
    return unreal.get_editor_subsystem(unreal.EditorActorSubsystem)


def asset_tools():
    return unreal.AssetToolsHelpers.get_asset_tools()


def look_at_rotation(eye, target):
    """Return a Rotator that aims an actor's +X axis from eye to target."""
    dx = target[0] - eye[0]
    dy = target[1] - eye[1]
    dz = target[2] - eye[2]
    yaw = math.degrees(math.atan2(dy, dx))
    pitch = math.degrees(math.atan2(dz, math.hypot(dx, dy)))
    return unreal.Rotator(pitch=pitch, yaw=yaw, roll=0.0)


# ----------------------------------------------------------------------------
# Level and cleanup
# ----------------------------------------------------------------------------

def prepare_level():
    """Create (or reload) the level that will hold the generated scene."""
    unreal.EditorAssetLibrary.make_directory(LEVEL_PACKAGE)
    umap_file = os.path.join(
        unreal.Paths.project_content_dir(), "Poddy", "Maps", LEVEL_NAME + ".umap"
    )
    if os.path.exists(umap_file):
        log("Reloading existing level: " + LEVEL_PATH)
        if not level_subsystem().load_level(LEVEL_PATH):
            raise RuntimeError("Could not load level " + LEVEL_PATH)
    else:
        log("Creating new level: " + LEVEL_PATH)
        if not level_subsystem().new_level(LEVEL_PATH):
            raise RuntimeError("Could not create level " + LEVEL_PATH)


def cleanup_previous_build():
    """Remove actors and assets from a previous run so builds are repeatable."""
    actor_sub = actor_subsystem()
    doomed = [
        actor
        for actor in actor_sub.get_all_level_actors()
        if str(actor.get_folder_path()).startswith(ACTOR_FOLDER)
    ]
    if doomed:
        log("Removing %d actors from a previous build." % len(doomed))
        actor_sub.destroy_actors(doomed)

    # Never touch CONTENT_ROOT itself or the Maps folder: the level we are
    # standing in lives there.
    for sub_folder in ("Textures", "Materials", "Sequences"):
        path = CONTENT_ROOT + "/" + sub_folder
        if unreal.EditorAssetLibrary.does_directory_exist(path):
            unreal.EditorAssetLibrary.delete_directory(path)


# ----------------------------------------------------------------------------
# Texture import
# ----------------------------------------------------------------------------

def import_poddy_texture():
    """Import Content/poddy.png as T_Poddy (RGBA; alpha drives opacity)."""
    png_path = os.path.join(unreal.Paths.project_content_dir(), PNG_FILE_NAME)
    if not os.path.exists(png_path):
        raise RuntimeError(
            "Could not find %s.\nCopy assets/poddy.png from the repo root into "
            "this project's Content folder first, then re-run this script. "
            "(Unreal cannot import the .webp original.)" % png_path
        )

    unreal.EditorAssetLibrary.make_directory(CONTENT_ROOT + "/Textures")

    task = unreal.AssetImportTask()
    task.set_editor_property("filename", png_path)
    task.set_editor_property("destination_path", CONTENT_ROOT + "/Textures")
    task.set_editor_property("destination_name", "T_Poddy")
    task.set_editor_property("replace_existing", True)
    task.set_editor_property("automated", True)
    task.set_editor_property("save", True)
    # Pin the classic texture factory so the asset name is respected on every
    # engine version (skipped if a future engine removes it).
    if hasattr(unreal, "TextureFactory"):
        task.set_editor_property("factory", unreal.TextureFactory())
    asset_tools().import_asset_tasks([task])

    texture = unreal.EditorAssetLibrary.load_asset(TEXTURE_PATH)
    if texture is None:
        # Fall back to whatever path the import actually produced.
        for imported_path in task.get_editor_property("imported_object_paths"):
            texture = unreal.EditorAssetLibrary.load_asset(imported_path)
            if texture is not None:
                break
    if texture is None:
        raise RuntimeError("Texture import produced no asset for " + png_path)
    log("Imported texture: " + texture.get_path_name())
    return texture


# ----------------------------------------------------------------------------
# Materials
# ----------------------------------------------------------------------------

def new_material(name):
    package_path = CONTENT_ROOT + "/Materials"
    unreal.EditorAssetLibrary.make_directory(package_path)
    material = asset_tools().create_asset(
        asset_name=name,
        package_path=package_path,
        asset_class=unreal.Material,
        factory=unreal.MaterialFactoryNew(),
    )
    if material is None:
        raise RuntimeError("Failed to create material asset " + name)
    return material


def _const_color(material, rgb, x, y):
    node = unreal.MaterialEditingLibrary.create_material_expression(
        material, unreal.MaterialExpressionConstant3Vector, x, y
    )
    node.set_editor_property(
        "constant", unreal.LinearColor(rgb[0], rgb[1], rgb[2], 1.0)
    )
    return node


def _const_scalar(material, value, x, y):
    node = unreal.MaterialEditingLibrary.create_material_expression(
        material, unreal.MaterialExpressionConstant, x, y
    )
    node.set_editor_property("r", float(value))
    return node


def make_lit_material(name, base_color, metallic=0.0, roughness=0.5, emissive_color=None):
    """Default-lit material; emissive_color may exceed 1.0 for a glow."""
    mel = unreal.MaterialEditingLibrary
    material = new_material(name)
    mel.connect_material_property(
        _const_color(material, base_color, -600, -100), "", unreal.MaterialProperty.MP_BASE_COLOR
    )
    mel.connect_material_property(
        _const_scalar(material, metallic, -600, 60), "", unreal.MaterialProperty.MP_METALLIC
    )
    mel.connect_material_property(
        _const_scalar(material, roughness, -600, 140), "", unreal.MaterialProperty.MP_ROUGHNESS
    )
    if emissive_color is not None:
        mel.connect_material_property(
            _const_color(material, emissive_color, -600, 260), "", unreal.MaterialProperty.MP_EMISSIVE_COLOR
        )
    mel.recompile_material(material)
    return material


def make_poddy_material(texture):
    """Unlit, translucent, two-sided material driven by the sprite texture."""
    mel = unreal.MaterialEditingLibrary
    material = new_material("M_Poddy")
    material.set_editor_property("blend_mode", unreal.BlendMode.BLEND_TRANSLUCENT)
    material.set_editor_property("shading_model", unreal.MaterialShadingModel.MSM_UNLIT)
    material.set_editor_property("two_sided", True)

    sample = mel.create_material_expression(
        material, unreal.MaterialExpressionTextureSample, -600, 0
    )
    sample.set_editor_property("texture", texture)
    mel.connect_material_property(sample, "RGB", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.connect_material_property(sample, "A", unreal.MaterialProperty.MP_OPACITY)
    mel.recompile_material(material)
    return material


# ----------------------------------------------------------------------------
# Actor spawning
# ----------------------------------------------------------------------------

def spawn_mesh_actor(name, mesh_path, location, scale, material, folder, rotation=None):
    actor = actor_subsystem().spawn_actor_from_class(
        unreal.StaticMeshActor,
        unreal.Vector(location[0], location[1], location[2]),
        rotation if rotation is not None else unreal.Rotator(pitch=0.0, yaw=0.0, roll=0.0),
    )
    if actor is None:
        raise RuntimeError("Failed to spawn actor " + name)
    actor.set_actor_label(name)
    actor.set_folder_path(ACTOR_FOLDER + "/" + folder)
    mesh = unreal.EditorAssetLibrary.load_asset(mesh_path)
    actor.static_mesh_component.set_static_mesh(mesh)
    actor.set_actor_scale3d(unreal.Vector(scale[0], scale[1], scale[2]))
    if material is not None:
        actor.static_mesh_component.set_material(0, material)
    return actor


def spawn_cube(name, location, scale, material, folder):
    return spawn_mesh_actor(name, CUBE_MESH, location, scale, material, folder)


# ----------------------------------------------------------------------------
# Scene construction
# ----------------------------------------------------------------------------

def build_floor(m_floor):
    # 2200x2200x10 slab with its top surface at Z=0.
    spawn_cube("Floor", (0.0, 0.0, -5.0), (22.0, 22.0, 0.1), m_floor, "Environment")


def build_rack(m_metal, m_accent_cyan, m_accent_green):
    folder = "Rack"
    h = RACK_HALF

    # Four corner posts (9x9 cm, full height).
    for index, (px, py) in enumerate(((h, h), (h, -h), (-h, h), (-h, -h))):
        spawn_cube(
            "Rack_Post_%d" % index,
            (px, py, RACK_HEIGHT / 2.0),
            (0.09, 0.09, RACK_HEIGHT / 100.0),
            m_metal,
            folder,
        )

    # Base plinth and top cap.
    spawn_cube("Rack_Base", (0.0, 0.0, 3.0), (1.05, 1.05, 0.06), m_metal, folder)
    spawn_cube(
        "Rack_Top", (0.0, 0.0, RACK_HEIGHT - 2.0), (1.0, 1.0, 0.04), m_metal, folder
    )

    # Shelves.
    for index, shelf_z in enumerate(SHELF_ZS):
        spawn_cube(
            "Rack_Shelf_%d" % index,
            (0.0, 0.0, shelf_z),
            (0.94, 0.94, 0.025),
            m_metal,
            folder,
        )

    # Emissive accents: glowing strips on the front posts and under the top cap.
    for index, px in enumerate((-h, h)):
        spawn_cube(
            "Rack_GlowStrip_%d" % index,
            (px, -h - 4.8, RACK_HEIGHT / 2.0),
            (0.012, 0.012, 2.30),
            m_accent_cyan,
            folder,
        )
    spawn_cube(
        "Rack_TopGlow",
        (0.0, -h - 4.5, RACK_HEIGHT - 4.0),
        (0.90, 0.012, 0.015),
        m_accent_green,
        folder,
    )


def build_gpus(m_pcb, m_accent_green, m_fan):
    folder = "Rack/GPUs"
    card_count = 0
    for shelf_z in GPU_SHELF_ZS:
        # Card body sits on top of the shelf (shelf is 2.5cm thick).
        card_z = shelf_z + 1.25 + 1.5
        for gpu_y in GPU_YS:
            name = "GPU_%02d" % card_count
            # Card body: 30cm long (X), 11cm wide (Y), 3cm thick.
            spawn_cube(name, (0.0, gpu_y, card_z), (0.30, 0.11, 0.03), m_pcb, folder)
            # Glowing accent strip along the card's top edge.
            spawn_cube(
                name + "_Glow",
                (0.0, gpu_y - 4.9, card_z + 1.8),
                (0.28, 0.012, 0.006),
                m_accent_green,
                folder,
            )
            # Fan puck on top of the card.
            spawn_mesh_actor(
                name + "_Fan",
                CYLINDER_MESH,
                (10.0, gpu_y, card_z + 2.1),
                (0.055, 0.055, 0.012),
                m_fan,
                folder,
            )
            card_count += 1
    log("Placed %d GPU cards." % card_count)


def build_poddy(m_poddy):
    """Spawn the Poddy sprite plane at its frame-0 pose (start of the lap)."""
    height_scale = PODDY_HEIGHT_CM / 100.0  # the Plane mesh is 100x100 cm
    width_scale = height_scale * PODDY_IMAGE_ASPECT
    rotation = unreal.Rotator(pitch=0.0, yaw=90.0, roll=PODDY_ROLL)
    poddy = spawn_mesh_actor(
        "Poddy",
        PLANE_MESH,
        (ORBIT_RADIUS, 0.0, PODDY_BASE_Z),
        (width_scale, height_scale, 1.0),
        m_poddy,
        "Poddy",
        rotation=rotation,
    )
    return poddy


def build_lighting():
    actor_sub = actor_subsystem()
    folder = ACTOR_FOLDER + "/Lighting"

    sun = actor_sub.spawn_actor_from_class(
        unreal.DirectionalLight,
        unreal.Vector(0.0, 0.0, 500.0),
        unreal.Rotator(pitch=-48.0, yaw=-35.0, roll=0.0),
    )
    sun.set_actor_label("Sun_Key")
    sun.set_folder_path(folder)
    sun.light_component.set_editor_property(
        "light_color", unreal.LinearColor(1.0, 0.96, 0.88, 1.0)
    )

    glow_blue = actor_sub.spawn_actor_from_class(
        unreal.PointLight,
        unreal.Vector(0.0, 0.0, 150.0),
        unreal.Rotator(pitch=0.0, yaw=0.0, roll=0.0),
    )
    glow_blue.set_actor_label("RackGlow_Blue")
    glow_blue.set_folder_path(folder)
    glow_blue.light_component.set_editor_property(
        "light_color", unreal.LinearColor(0.15, 0.55, 1.0, 1.0)
    )

    glow_green = actor_sub.spawn_actor_from_class(
        unreal.PointLight,
        unreal.Vector(0.0, -30.0, 215.0),
        unreal.Rotator(pitch=0.0, yaw=0.0, roll=0.0),
    )
    glow_green.set_actor_label("RackGlow_Green")
    glow_green.set_folder_path(folder)
    glow_green.light_component.set_editor_property(
        "light_color", unreal.LinearColor(0.25, 1.0, 0.45, 1.0)
    )


def build_camera():
    cam_rotation = look_at_rotation(CAMERA_LOCATION, CAMERA_TARGET)
    camera = actor_subsystem().spawn_actor_from_class(
        unreal.CineCameraActor,
        unreal.Vector(*CAMERA_LOCATION),
        cam_rotation,
    )
    camera.set_actor_label("PoddyCamera")
    camera.set_folder_path(ACTOR_FOLDER + "/Cinematics")

    component = camera.camera_component
    component.set_editor_property("current_focal_length", CAMERA_FOCAL_MM)
    component.set_editor_property("current_aperture", CAMERA_F_STOP)
    focus_distance = math.sqrt(
        (CAMERA_TARGET[0] - CAMERA_LOCATION[0]) ** 2
        + (CAMERA_TARGET[1] - CAMERA_LOCATION[1]) ** 2
        + (CAMERA_TARGET[2] - CAMERA_LOCATION[2]) ** 2
    )
    focus = unreal.CameraFocusSettings()
    focus.set_editor_property("focus_method", unreal.CameraFocusMethod.MANUAL)
    focus.set_editor_property("manual_focus_distance", focus_distance)
    component.set_editor_property("focus_settings", focus)
    return camera


# ----------------------------------------------------------------------------
# Level Sequence: Poddy's lap around the rack
# ----------------------------------------------------------------------------

def poddy_pose_at(theta):
    """World transform values for the sprite at orbit angle theta (radians)."""
    x = ORBIT_RADIUS * math.cos(theta)
    y = ORBIT_RADIUS * math.sin(theta)
    z = PODDY_BASE_Z + PODDY_BOB_AMPLITUDE * math.sin(PODDY_BOBS_PER_LAP * theta)
    # Tangent-facing yaw so the sprite "runs" in the direction of travel.
    yaw = math.degrees(theta) + 90.0
    return x, y, z, yaw


def build_sequence(poddy_actor, camera_actor):
    unreal.EditorAssetLibrary.make_directory(CONTENT_ROOT + "/Sequences")
    sequence = asset_tools().create_asset(
        asset_name="LS_PoddyRun",
        package_path=CONTENT_ROOT + "/Sequences",
        asset_class=unreal.LevelSequence,
        factory=unreal.LevelSequenceFactoryNew(),
    )
    if sequence is None:
        raise RuntimeError("Failed to create Level Sequence asset.")

    sequence.set_display_rate(unreal.FrameRate(numerator=FPS, denominator=1))
    sequence.set_playback_start(0)
    sequence.set_playback_end(TOTAL_FRAMES)

    # Possess the Poddy actor and keyframe its transform.
    binding = sequence.add_possessable(poddy_actor)
    transform_track = binding.add_track(unreal.MovieScene3DTransformTrack)
    section = transform_track.add_section()
    section.set_range(0, TOTAL_FRAMES)

    channels = {}
    for channel in section.get_all_channels():
        channels[str(channel.get_editor_property("channel_name"))] = channel

    height_scale = PODDY_HEIGHT_CM / 100.0
    width_scale = height_scale * PODDY_IMAGE_ASPECT
    channel_values = {
        "Location.X": None,  # filled per key
        "Location.Y": None,
        "Location.Z": None,
        "Rotation.X": PODDY_ROLL,
        "Rotation.Y": 0.0,
        "Rotation.Z": None,  # filled per key
        "Scale.X": width_scale,
        "Scale.Y": height_scale,
        "Scale.Z": 1.0,
    }
    missing = [name for name in channel_values if name not in channels]
    if missing:
        raise RuntimeError(
            "Transform section is missing expected channels: %s (found: %s)"
            % (", ".join(missing), ", ".join(sorted(channels)))
        )

    for key_index in range(ORBIT_KEYS + 1):
        frame = key_index * TOTAL_FRAMES // ORBIT_KEYS
        theta = 2.0 * math.pi * key_index / ORBIT_KEYS
        x, y, z, yaw = poddy_pose_at(theta)
        channel_values["Location.X"] = x
        channel_values["Location.Y"] = y
        channel_values["Location.Z"] = z
        channel_values["Rotation.Z"] = yaw
        for channel_name, value in channel_values.items():
            channels[channel_name].add_key(unreal.FrameNumber(frame), float(value))

    # Camera cut so playing the sequence looks through the cine camera.
    try:
        cam_binding = sequence.add_possessable(camera_actor)
        try:
            cut_track = sequence.add_master_track(unreal.MovieSceneCameraCutTrack)
        except AttributeError:
            cut_track = sequence.add_track(unreal.MovieSceneCameraCutTrack)
        cut_section = cut_track.add_section()
        cut_section.set_range(0, TOTAL_FRAMES)
        cut_section.set_camera_binding_id(sequence.get_binding_id(cam_binding))
    except Exception as exc:  # cosmetic only - the camera still exists in the level
        warn("Could not wire the camera cut track (%s)." % exc)

    # A LevelSequenceActor that auto-plays the lap, looping forever.
    player_actor = actor_subsystem().spawn_actor_from_class(
        unreal.LevelSequenceActor,
        unreal.Vector(0.0, 0.0, 0.0),
        unreal.Rotator(pitch=0.0, yaw=0.0, roll=0.0),
    )
    player_actor.set_actor_label("PoddyRunSequencePlayer")
    player_actor.set_folder_path(ACTOR_FOLDER + "/Cinematics")
    playback_settings = unreal.MovieSceneSequencePlaybackSettings()
    playback_settings.set_editor_property("auto_play", True)
    playback_settings.set_editor_property(
        "loop_count", unreal.MovieSceneSequenceLoopCount(value=-1)
    )
    player_actor.set_editor_property("playback_settings", playback_settings)
    player_actor.set_editor_property("level_sequence_asset", sequence)

    return sequence


# ----------------------------------------------------------------------------
# Save
# ----------------------------------------------------------------------------

def save_everything():
    unreal.EditorAssetLibrary.save_directory(CONTENT_ROOT)
    if not level_subsystem().save_current_level():
        warn("Level could not be saved automatically - save it manually (Ctrl+S).")


def frame_viewport():
    try:
        unreal.get_editor_subsystem(
            unreal.UnrealEditorSubsystem
        ).set_level_viewport_camera_info(
            unreal.Vector(*CAMERA_LOCATION), look_at_rotation(CAMERA_LOCATION, CAMERA_TARGET)
        )
    except Exception as exc:  # e.g. running headless with no viewport
        warn("Could not move the editor viewport camera (%s)." % exc)


# ----------------------------------------------------------------------------
# Main
# ----------------------------------------------------------------------------

def main():
    log("Building Poddy Server Run level...")
    prepare_level()
    cleanup_previous_build()

    texture = import_poddy_texture()

    m_floor = make_lit_material("M_Floor", (0.02, 0.02, 0.028), metallic=0.0, roughness=0.85)
    m_metal = make_lit_material("M_RackMetal", (0.05, 0.055, 0.07), metallic=0.9, roughness=0.4)
    m_pcb = make_lit_material("M_PCB", (0.0, 0.18, 0.05), metallic=0.2, roughness=0.5)
    m_fan = make_lit_material("M_FanDark", (0.02, 0.02, 0.02), metallic=0.1, roughness=0.7)
    m_accent_cyan = make_lit_material(
        "M_AccentCyan", (0.0, 0.05, 0.08), roughness=0.4, emissive_color=(0.0, 4.0, 8.0)
    )
    m_accent_green = make_lit_material(
        "M_AccentGreen", (0.0, 0.06, 0.02), roughness=0.4, emissive_color=(0.0, 8.0, 2.0)
    )
    m_poddy = make_poddy_material(texture)

    build_floor(m_floor)
    build_rack(m_metal, m_accent_cyan, m_accent_green)
    build_gpus(m_pcb, m_accent_green, m_fan)
    poddy_actor = build_poddy(m_poddy)
    build_lighting()
    camera_actor = build_camera()
    build_sequence(poddy_actor, camera_actor)

    save_everything()
    frame_viewport()

    log(
        "Done! Open %s to scrub the animation, or press Play (Alt+P) - "
        "the LevelSequenceActor auto-plays and loops." % SEQUENCE_PATH
    )


main()
