# Reusable prompt: Poddy Server Run

Use the prompt below with a coding agent to build a similar game from scratch. You can replace the name, mascot, setting, and colors while keeping the gameplay and quality requirements.

```text
Build a complete, polished browser game called “Poddy Server Run”: a 3D, three-lane endless runner set inside a neon GPU data center. The player controls Poddy, a small robot mascot running through a glowing server cluster, dodging firewall obstacles and collecting data cores to keep the cloud alive.

Use this image for the character, preserving its transparent background:
https://cdn.prod.website-files.com/69ce570adca53340abab8376/69f049c312336372e8333e7b_poddy-3.webp

The game must run entirely in the browser. Do not require Blender, Unreal Engine, a backend, API keys, or paid services. It must be deployable as a static website.

Technology
- Use Vite, vanilla JavaScript, Three.js/WebGL, HTML, and CSS.
- Require Node.js 20 or newer.
- Use procedural geometry and textures for the environment and effects.
- Use the Web Audio API for synthesized music and sound effects; do not depend on external audio files.
- Store the local high score in localStorage.

Core gameplay
- Create three lanes with smooth left/right movement.
- Support jumping and sliding with distinct collision behavior.
- Spawn firewall obstacles and collectible data cores ahead of the player.
- Gradually increase running speed and difficulty without making unavoidable obstacle patterns.
- Award points for distance and collectibles. Consecutive pickups should raise a score multiplier.
- Give the player three integrity points, clear hit feedback, and brief post-hit protection.
- Let collected cores charge an overdrive meter. When full, the player can activate seven seconds of invincibility and smash through obstacles for bonus points.
- Include a game-over screen with the final score, cores collected, and persistent personal best.

Controls
- A/D or left/right arrows: change lanes.
- Space, W, or up arrow: jump.
- Shift, S, or down arrow: slide.
- E: activate charged overdrive.
- P or Escape: pause/resume.
- Enter: start or restart.
- Provide touch controls and swipe support for mobile.

Presentation
- Aim for a premium neon-arcade look, not a basic demo: dark server racks, glowing GPU accents, a reflective/grid runway, animated fans, data-core particles, speed trails, and subtle camera shake.
- Use a cohesive acid-green and dark-charcoal palette with orange/red hazard accents.
- Add tasteful bloom/post-processing while keeping the character, obstacles, and pickups readable at speed.
- Create a strong title screen, an in-game HUD, pause screen, and game-over screen using the same visual language.
- Show score, personal best, integrity, cores, speed, multiplier, and overdrive charge.
- Include short event announcements, loading and WebGL-error states, sound toggle, and fullscreen control.
- Make the layout responsive and usable on desktop and mobile.

Engineering and documentation
- Separate game simulation, UI wiring, styling, and audio into understandable modules.
- Use delta-time-based animation and clean up spawned objects and rendering resources appropriately.
- Avoid unnecessary dependencies and do not put secrets or credentials in the project.
- Add a README with prerequisites, local development commands, controls, production build instructions, project layout, and asset attribution.
- Add a .gitignore for dependencies, production output, OS files, local environment files, and generated scene/render artifacts.

Definition of done
- npm install and npm run dev work, and the game is playable from the printed local URL.
- npm run build succeeds and produces a static production bundle.
- A player can start, move, jump, slide, collect cores, charge and activate overdrive, collide with obstacles, pause, restart, and return to the menu.
- Keyboard and touch controls both work, and the high score survives a reload.
- The game has no normal-flow console errors and remains legible and responsive at desktop and phone sizes.

Build the actual playable game rather than a mockup or a design description. Test the complete gameplay loop before finishing.
```
