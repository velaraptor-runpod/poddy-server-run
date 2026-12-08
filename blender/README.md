# Poddy Server Run — Blender scene

`build_scene.py` procedurally builds the scene and saves `poddy_server_run.blend`
next to itself: a floor, a ~2 m GPU server rack with emissive accent strips, and
Poddy (`../assets/poddy.png`) on an alpha-blended, emission-shaded plane running a
seamless circular loop around the rack (frames 1–180 @ 30 fps, with bob and
forward tilt). Eevee, 1920×1080, area + point lighting, camera aimed at the loop.

Targets Blender 4.x (handles the 4.2 Eevee-Next / alpha API changes).

## Run headless (CLI)

```sh
blender --background --python build_scene.py
```

Run it from this `blender/` directory (any CWD works; paths are resolved from the
script location). It writes `poddy_server_run.blend` next to the script, then
exits. Then open the `.blend` and press **Render > Render Animation** — frames
are written to `blender/renders/`.

## Run from Blender's Scripting workspace

1. Open Blender, switch to the **Scripting** workspace.
2. **Text > Open** (or the folder icon) and select `blender/build_scene.py`.
3. Press **Run Script** (▶). The scene is rebuilt and saved as
   `poddy_server_run.blend` next to the script.

## Notes

- Requires `../assets/poddy.png` relative to this script (already in the repo).
- Frames 1–180 form a seamless loop (the frame-181 pose matches frame 1).
- Poddy is a flat image plane: from directly behind, the sprite appears mirrored —
  pick a camera side accordingly if you re-frame.
