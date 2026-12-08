# Poddy Server Run

A neon WebGL endless runner starring Poddy. Race through a glowing GPU cluster, dodge firewall gates, harvest data cores, charge overdrive, and keep the cloud alive.

The browser game is the primary version of the project. The Blender and Unreal folders remain as procedural 3D scene references, but neither tool is required to play.

## Build something similar

Use the cleaned-up, reusable coding-agent prompt in [PROMPT.md](PROMPT.md). It describes the gameplay, visual direction, controls, technical requirements, and acceptance checks without requiring Unreal, Blender, a backend, or API keys.

## Play

Requires Node.js 20+.

```bash
cd web
npm install
npm run dev
```

Open the local URL printed by Vite, usually <http://localhost:5173>.

## Controls

- `A` / `D` or arrow keys: switch lanes
- `Space`, `W`, or up arrow: jump
- `Shift`, `S`, or down arrow: slide
- `E`: activate overdrive when charged
- `P` or `Esc`: pause
- Touch: swipe or use the on-screen controls

Collect data cores to increase the score multiplier and charge overdrive. Overdrive makes Poddy invincible for seven seconds and lets Poddy smash firewall obstacles.

## Production build

```bash
cd web
npm run build
npm run preview
```

The static production bundle is written to `web/dist/` and can be hosted by any static file server.

## Project layout

```text
poddy-server-run/
├── assets/
│   ├── poddy.png
│   └── poddy-3.webp
├── web/
│   ├── public/poddy.png
│   └── src/
│       ├── audio.js       # Web Audio synth effects and music
│       ├── game.js        # Three.js scene, runner systems, and effects
│       ├── main.js        # UI, keyboard, pointer, and game-state wiring
│       └── style.css      # arcade interface and responsive layout
├── blender/
│   └── build_scene.py     # legacy procedural Blender scene
└── unreal/
    └── Content/Python/
        └── build_level.py # legacy procedural Unreal scene
```

## Legacy scene builders

To generate the original Blender scene:

```bash
blender --background --python blender/build_scene.py
```

The Unreal builder remains in `unreal/Content/Python/build_level.py`; see `unreal/README.md` for its setup instructions.

Character image source: https://cdn.prod.website-files.com/69ce570adca53340abab8376/69f049c312336372e8333e7b_poddy-3.webp
