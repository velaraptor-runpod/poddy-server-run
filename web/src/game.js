import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const LANES = [-2.25, 0, 2.25];
const PLAYER_Z = 3.4;
const BEST_SCORE_KEY = 'poddy-server-run-best';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function makeGridTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#101713';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(196, 255, 62, .06)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(196, 255, 62, .14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 120);
  texture.anisotropy = 8;
  return texture;
}

function makeGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(198,255,62,.7)');
  gradient.addColorStop(1, 'rgba(198,255,62,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeHazardTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#160e0b';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#ff6a35';
  ctx.save();
  ctx.translate(-30, 0);
  ctx.rotate(-0.28);
  for (let x = -160; x < 360; x += 54) ctx.fillRect(x, -20, 18, 190);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255, 170, 98, .8)';
  ctx.lineWidth = 7;
  ctx.strokeRect(4, 4, 248, 120);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeLabelTexture(text, accent = '#c6ff3e') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#090d0a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = accent;
  ctx.font = '600 31px monospace';
  ctx.letterSpacing = '3px';
  ctx.fillText(text, 24, 42);
  ctx.fillStyle = 'rgba(255,255,255,.58)';
  ctx.font = '15px monospace';
  ctx.fillText('NVLINK FABRIC // ONLINE', 24, 70);
  const bars = [26, 62, 43, 88, 54, 74, 33, 68, 49, 96, 61, 38];
  bars.forEach((height, index) => {
    ctx.fillStyle = index % 4 === 0 ? accent : '#31422d';
    ctx.fillRect(328 + index * 14, 72 - height * 0.42, 8, height * 0.42);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function makeSpriteMaterial(texture) {
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    alphaTest: 0.03,
    depthWrite: false,
  });
  material.fog = true;
  return material;
}

export class PoddyServerRun {
  constructor(container, options = {}) {
    this.container = container;
    this.onSnapshot = options.onSnapshot || (() => {});
    this.onStateChange = options.onStateChange || (() => {});
    this.onEvent = options.onEvent || (() => {});
    this.state = 'menu';
    this.clock = new THREE.Clock();
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.composer = null;
    this.player = null;
    this.playerShadow = null;
    this.overdriveRing = null;
    this.racks = [];
    this.fans = [];
    this.arches = [];
    this.obstacles = [];
    this.cores = [];
    this.bursts = [];
    this.trails = [];
    this.distance = 0;
    this.score = 0;
    this.bonusScore = 0;
    this.coreCount = 0;
    this.multiplier = 1;
    this.energy = 0;
    this.integrity = 3;
    this.speed = 0;
    this.laneIndex = 1;
    this.playerX = 0;
    this.jumpY = 0;
    this.verticalVelocity = 0;
    this.slideTimer = 0;
    this.invulnerableTimer = 0;
    this.overdriveTimer = 0;
    this.hitSlowdown = 0;
    this.runningTime = 0;
    this.spawnCursor = -34;
    this.trailTimer = 0;
    this.snapshotTimer = 0;
    this.cameraShake = 0;
    this.elapsed = 0;
    this.highScore = Number(window.localStorage.getItem(BEST_SCORE_KEY) || 0);
    this.textures = {};
    this.materials = {};
    this.geometries = {};
    this.resizeObserver = null;
    this.disposed = false;
  }

  async init() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070a0a);
    this.scene.fog = new THREE.FogExp2(0x080d0b, 0.018);
    this.camera = new THREE.PerspectiveCamera(54, this.container.clientWidth / this.container.clientHeight, 0.1, 260);
    this.camera.position.set(0, 4.75, 11.3);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.container.clientWidth, this.container.clientHeight),
      0.72,
      0.58,
      0.82,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    await this.loadTextures();
    this.createSharedAssets();
    this.createLights();
    this.createEnvironment();
    this.createPlayer();
    this.createAmbientParticles();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.resizeBound = () => this.resize());
    document.addEventListener('visibilitychange', this.visibilityBound = () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });

    this.emitState();
    this.animate();
  }

  async loadTextures() {
    const loader = new THREE.TextureLoader();
    const poddy = await loader.loadAsync('/poddy.png');
    poddy.colorSpace = THREE.SRGBColorSpace;
    poddy.anisotropy = 8;
    this.textures.poddy = poddy;
    this.textures.grid = makeGridTexture();
    this.textures.glow = makeGlowTexture();
    this.textures.hazard = makeHazardTexture();
    this.textures.labels = [
      makeLabelTexture('GPU CLUSTER 07'),
      makeLabelTexture('PODDY OS // LIVE'),
      makeLabelTexture('TENSOR LANE 88'),
      makeLabelTexture('LIQUID COOLED'),
    ];
  }

  createSharedAssets() {
    const acid = new THREE.Color('#c6ff3e');
    const cyan = new THREE.Color('#64e9ff');
    const purple = new THREE.Color('#8f6cff');
    const red = new THREE.Color('#ff6048');
    this.materials.floor = new THREE.MeshStandardMaterial({ color: 0x0c110e, metalness: 0.72, roughness: 0.3 });
    this.materials.grid = new THREE.MeshBasicMaterial({ map: this.textures.grid, transparent: true, opacity: 0.68 });
    this.materials.metal = new THREE.MeshStandardMaterial({ color: 0x171d1a, metalness: 0.82, roughness: 0.34 });
    this.materials.dark = new THREE.MeshStandardMaterial({ color: 0x090d0b, metalness: 0.65, roughness: 0.48 });
    this.materials.panel = new THREE.MeshStandardMaterial({ color: 0x101914, metalness: 0.52, roughness: 0.42 });
    this.materials.pcb = new THREE.MeshStandardMaterial({ color: 0x07331c, metalness: 0.3, roughness: 0.42 });
    this.materials.acid = new THREE.MeshBasicMaterial({ color: acid });
    this.materials.acidGlow = new THREE.MeshBasicMaterial({ color: acid.clone().multiplyScalar(2.8) });
    this.materials.cyanGlow = new THREE.MeshBasicMaterial({ color: cyan.clone().multiplyScalar(2.1) });
    this.materials.purpleGlow = new THREE.MeshBasicMaterial({ color: purple.clone().multiplyScalar(1.7) });
    this.materials.red = new THREE.MeshStandardMaterial({ color: 0x2a0f0d, emissive: red, emissiveIntensity: 1.6, roughness: 0.38 });
    this.materials.redGlow = new THREE.MeshBasicMaterial({ color: red.clone().multiplyScalar(2.5) });
    this.materials.hazard = new THREE.MeshBasicMaterial({ map: this.textures.hazard });
    this.materials.glass = new THREE.MeshPhysicalMaterial({
      color: 0x26372d,
      transparent: true,
      opacity: 0.26,
      roughness: 0.18,
      metalness: 0.2,
      transmission: 0.35,
    });
    this.materials.core = new THREE.MeshStandardMaterial({
      color: 0xb5ff37,
      emissive: 0xaaff24,
      emissiveIntensity: 2.4,
      metalness: 0.2,
      roughness: 0.2,
    });
    this.materials.coreWire = new THREE.MeshBasicMaterial({ color: 0xe9ffa5, wireframe: true, transparent: true, opacity: 0.75 });
    this.materials.trail = new THREE.SpriteMaterial({ map: this.textures.glow, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending });
    this.materials.spark = new THREE.MeshBasicMaterial({ color: 0xdfff7e });
    this.materials.sparkRed = new THREE.MeshBasicMaterial({ color: 0xff6d50 });
    this.geometries.box = new THREE.BoxGeometry(1, 1, 1);
    this.geometries.core = new THREE.OctahedronGeometry(0.3, 0);
    this.geometries.coreWire = new THREE.OctahedronGeometry(0.48, 1);
    this.geometries.fanRing = new THREE.TorusGeometry(0.19, 0.025, 8, 20);
    this.geometries.fanBlade = new THREE.BoxGeometry(0.26, 0.035, 0.012);
    this.geometries.spark = new THREE.SphereGeometry(0.045, 8, 8);
    this.geometries.cylinder = new THREE.CylinderGeometry(1, 1, 1, 20);
  }

  createLights() {
    this.scene.add(new THREE.HemisphereLight(0xc8dcc8, 0x08110c, 1.6));
    const key = new THREE.DirectionalLight(0xeeffe0, 2.5);
    key.position.set(4, 9, 6);
    this.scene.add(key);
    const back = new THREE.PointLight(0x916bff, 7, 36, 1.6);
    back.position.set(-4, 5, -22);
    this.scene.add(back);
    this.playerLight = new THREE.PointLight(0xbfff45, 5, 10, 1.8);
    this.playerLight.position.set(0, 2.4, PLAYER_Z + 1.2);
    this.scene.add(this.playerLight);
  }

  createEnvironment() {
    const floor = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.24, 230), this.materials.floor);
    floor.position.set(0, -0.13, -88);
    this.scene.add(floor);

    const grid = new THREE.Mesh(new THREE.PlaneGeometry(10.75, 230), this.materials.grid);
    grid.rotation.x = -Math.PI / 2;
    grid.position.set(0, 0.005, -88);
    this.scene.add(grid);
    this.grid = grid;

    for (const x of [-3.55, -1.12, 1.12, 3.55]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.018, 220), this.materials.acidGlow);
      stripe.position.set(x, 0.018, -86);
      stripe.material = this.materials.acidGlow;
      this.scene.add(stripe);
    }
    for (const x of [-4.95, 4.95]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 220), this.materials.cyanGlow);
      rail.position.set(x, 0.1, -86);
      this.scene.add(rail);
    }

    this.createServerRacks();
    this.createOverheadArches();
    this.createBackgroundAtmosphere();
  }

  createServerRacks() {
    const rackCount = 11;
    for (const side of [-1, 1]) {
      for (let index = 0; index < rackCount; index += 1) {
        const rack = this.createRack(side, index);
        rack.position.set(side * 6.9, 0, 6 - index * 13 - (side > 0 ? 6.5 : 0));
        rack.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
        this.racks.push(rack);
        this.scene.add(rack);
      }
    }
  }

  createRack(side, index) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(this.geometries.box, this.materials.metal);
    body.scale.set(3.05, 5.65, 2.35);
    body.position.y = 2.82;
    group.add(body);

    const inner = new THREE.Mesh(this.geometries.box, this.materials.dark);
    inner.scale.set(2.72, 5.28, 0.08);
    inner.position.set(0, 2.82, 1.2);
    group.add(inner);

    for (let row = 0; row < 7; row += 1) {
      const y = 0.48 + row * 0.7;
      const panel = new THREE.Mesh(this.geometries.box, row % 3 === 0 ? this.materials.pcb : this.materials.panel);
      panel.scale.set(2.42, 0.55, 0.075);
      panel.position.set(0, y, 1.25);
      group.add(panel);

      const vent = new THREE.Mesh(this.geometries.box, this.materials.dark);
      vent.scale.set(1.34, 0.2, 0.022);
      vent.position.set(-0.32, y - 0.02, 1.3);
      group.add(vent);

      for (let led = 0; led < 4; led += 1) {
        const light = new THREE.Mesh(this.geometries.box, led === 0 ? this.materials.acidGlow : (led === 2 ? this.materials.cyanGlow : this.materials.purpleGlow));
        light.scale.set(0.055, 0.045, 0.018);
        light.position.set(0.66 + led * 0.16, y + 0.1, 1.32);
        light.userData.phase = index * 0.7 + row * 0.2 + led;
        group.add(light);
      }

      if (row === 1 || row === 4) {
        const strip = new THREE.Mesh(this.geometries.box, row === 1 ? this.materials.cyanGlow : this.materials.acidGlow);
        strip.scale.set(2.22, 0.025, 0.025);
        strip.position.set(0, y + 0.24, 1.32);
        group.add(strip);
      }
    }

    for (const x of [-1.32, 1.32]) {
      const strip = new THREE.Mesh(this.geometries.box, side === index % 2 ? this.materials.cyanGlow : this.materials.acidGlow);
      strip.scale.set(0.035, 5.25, 0.03);
      strip.position.set(x, 2.82, 1.32);
      group.add(strip);
    }

    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(1.82, 0.34),
      new THREE.MeshBasicMaterial({ map: this.textures.labels[index % this.textures.labels.length], transparent: true }),
    );
    label.position.set(0, 5.18, 1.34);
    group.add(label);

    for (let fanIndex = 0; fanIndex < 3; fanIndex += 1) {
      const fan = new THREE.Group();
      fan.position.set(-0.73 + fanIndex * 0.73, 4.15, 1.34);
      const ring = new THREE.Mesh(this.geometries.fanRing, this.materials.dark);
      fan.add(ring);
      for (let blade = 0; blade < 3; blade += 1) {
        const mesh = new THREE.Mesh(this.geometries.fanBlade, this.materials.acid);
        mesh.rotation.z = (Math.PI * 2 * blade) / 3;
        fan.add(mesh);
      }
      this.fans.push(fan);
      group.add(fan);
    }

    const topGlow = new THREE.Mesh(this.geometries.box, this.materials.acidGlow);
    topGlow.scale.set(2.75, 0.035, 0.035);
    topGlow.position.set(0, 5.68, 1.05);
    group.add(topGlow);
    return group;
  }

  createOverheadArches() {
    for (let index = 0; index < 5; index += 1) {
      const arch = new THREE.Group();
      const left = new THREE.Mesh(this.geometries.box, this.materials.metal);
      left.scale.set(0.22, 5.7, 0.28);
      left.position.set(-5.15, 2.85, 0);
      const right = left.clone();
      right.position.x = 5.15;
      const beam = new THREE.Mesh(this.geometries.box, this.materials.metal);
      beam.scale.set(10.5, 0.22, 0.28);
      beam.position.set(0, 5.75, 0);
      const light = new THREE.Mesh(this.geometries.box, index % 2 ? this.materials.cyanGlow : this.materials.acidGlow);
      light.scale.set(6.8, 0.035, 0.05);
      light.position.set(0, 5.6, 0.16);
      arch.add(left, right, beam, light);
      arch.position.z = -20 - index * 39;
      this.arches.push(arch);
      this.scene.add(arch);
    }
  }

  createBackgroundAtmosphere() {
    const hazeMaterial = new THREE.SpriteMaterial({ map: this.textures.glow, color: 0x846aff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
    const acidHazeMaterial = new THREE.SpriteMaterial({ map: this.textures.glow, color: 0x9dff47, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false });
    const hazeOne = new THREE.Sprite(hazeMaterial);
    hazeOne.position.set(-8, 8, -95);
    hazeOne.scale.set(44, 24, 1);
    const hazeTwo = new THREE.Sprite(acidHazeMaterial);
    hazeTwo.position.set(9, 6, -125);
    hazeTwo.scale.set(38, 20, 1);
    this.scene.add(hazeOne, hazeTwo);

    for (let index = 0; index < 3; index += 1) {
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(3.8, 15, 4, 1, true),
        new THREE.MeshBasicMaterial({ color: index === 1 ? 0x8f6cff : 0xb8ff3e, transparent: true, opacity: 0.035, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }),
      );
      beam.position.set(index === 1 ? -4 : 4, 7, -48 - index * 35);
      beam.rotation.y = Math.PI / 4;
      this.scene.add(beam);
    }
  }

  createPlayer() {
    this.player = new THREE.Sprite(makeSpriteMaterial(this.textures.poddy));
    this.player.center.set(0.5, 0.05);
    this.player.scale.set(1.98, 1.66, 1);
    this.player.position.set(0, 0.08, PLAYER_Z);
    this.scene.add(this.player);

    const shadowTexture = this.textures.glow;
    const shadowMaterial = new THREE.MeshBasicMaterial({ map: shadowTexture, color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false });
    this.playerShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 0.5), shadowMaterial);
    this.playerShadow.rotation.x = -Math.PI / 2;
    this.playerShadow.position.set(0, 0.025, PLAYER_Z);
    this.scene.add(this.playerShadow);

    this.overdriveRing = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.025, 8, 64), new THREE.MeshBasicMaterial({ color: 0xdfff82, transparent: true, opacity: 0, blending: THREE.AdditiveBlending }));
    this.overdriveRing.rotation.x = Math.PI / 2;
    this.overdriveRing.position.set(0, 0.09, PLAYER_Z);
    this.scene.add(this.overdriveRing);
  }

  createAmbientParticles() {
    const count = 520;
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = (Math.random() - 0.5) * 30;
      positions[index * 3 + 1] = 0.3 + Math.random() * 10;
      positions[index * 3 + 2] = 12 - Math.random() * 160;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.ambientParticles = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ color: 0xaef16a, size: 0.055, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.scene.add(this.ambientParticles);
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
  }

  animate() {
    if (this.disposed) return;
    requestAnimationFrame(() => this.animate());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;
    this.update(dt);
    this.composer.render();
  }

  update(dt) {
    const isPlaying = this.state === 'playing';
    const isMenu = this.state === 'menu';
    const ambientSpeed = isMenu ? 1.6 : 0;
    let effectiveSpeed = isPlaying ? this.speed : ambientSpeed;

    if (isPlaying) {
      const targetSpeed = clamp(11.5 + this.distance * 0.018, 11.5, 24) + (this.overdriveTimer > 0 ? 4.5 : 0);
      this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 0.75);
      this.hitSlowdown = Math.max(0, this.hitSlowdown - dt);
      effectiveSpeed = this.speed * (this.hitSlowdown > 0 ? 0.58 : 1);
      this.distance += effectiveSpeed * dt;
      this.score = Math.floor(this.distance * 8 + this.bonusScore);
      this.invulnerableTimer = Math.max(0, this.invulnerableTimer - dt);
      this.spawnCursor += effectiveSpeed * dt;
      this.fillWorldAhead();
      this.updateObjects(dt, effectiveSpeed);
      this.updateGameplayTimers(dt);
    }

    this.updateEnvironment(dt, effectiveSpeed);
    this.updatePlayer(dt, effectiveSpeed);
    this.updateCamera(dt);
    this.updateEffects(dt);

    this.snapshotTimer -= dt;
    if (this.snapshotTimer <= 0) {
      this.snapshotTimer = 0.08;
      this.onSnapshot(this.getSnapshot());
    }
  }

  updateGameplayTimers(dt) {
    if (this.slideTimer > 0) this.slideTimer = Math.max(0, this.slideTimer - dt);
    if (this.overdriveTimer > 0) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
      this.energy = Math.max(0, (this.overdriveTimer / 7) * 100);
      if (this.overdriveTimer === 0) this.emitEvent('overdriveEnd');
    }
    if (this.jumpY > 0 || this.verticalVelocity !== 0) {
      this.verticalVelocity -= 23 * dt;
      this.jumpY += this.verticalVelocity * dt;
      if (this.jumpY <= 0) {
        this.jumpY = 0;
        this.verticalVelocity = 0;
        this.emitBurst(new THREE.Vector3(this.playerX, 0.08, PLAYER_Z), false, 6);
      }
    }
    const nextMultiplier = clamp(1 + Math.floor(this.coreCount / 8), 1, 5);
    if (nextMultiplier !== this.multiplier) {
      this.multiplier = nextMultiplier;
      this.emitEvent('multiplier', this.multiplier);
    }
  }

  updateEnvironment(dt, speed) {
    if (this.grid?.material?.map) this.grid.material.map.offset.y -= speed * dt * 0.022;
    for (const rack of this.racks) {
      rack.position.z += speed * dt;
      if (rack.position.z > 18) rack.position.z -= this.racks.length * 13;
      for (const child of rack.children) {
        if (child.userData.phase !== undefined) child.visible = Math.sin(this.elapsed * 3.5 + child.userData.phase) > -0.82;
      }
    }
    for (const arch of this.arches) {
      arch.position.z += speed * dt;
      if (arch.position.z > 17) arch.position.z -= this.arches.length * 39;
    }
    for (const fan of this.fans) fan.rotation.z -= dt * (5 + speed * 0.55);

    const positions = this.ambientParticles.geometry.attributes.position;
    for (let index = 0; index < positions.count; index += 1) {
      let z = positions.getZ(index) + dt * (speed * 0.55 + 0.55);
      if (z > 14) z = -150 - Math.random() * 20;
      positions.setZ(index, z);
    }
    positions.needsUpdate = true;
  }

  updatePlayer(dt, speed) {
    const targetX = LANES[this.laneIndex];
    this.playerX += (targetX - this.playerX) * Math.min(1, dt * 12);
    const moving = this.state === 'playing';
    if (moving) this.runningTime += dt * (0.7 + speed * 0.035);
    const groundBob = moving && this.jumpY === 0 ? Math.abs(Math.sin(this.runningTime * 10)) * 0.08 : 0;
    const menuBob = this.state === 'menu' ? Math.sin(this.elapsed * 2.1) * 0.08 : 0;
    const slideScale = this.slideTimer > 0 ? 0.58 : 1;
    const currentScaleY = THREE.MathUtils.lerp(this.player.scale.y / 1.66, slideScale, Math.min(1, dt * 14));
    this.player.scale.set(1.98, 1.66 * currentScaleY, 1);
    this.player.position.x = this.playerX;
    this.player.position.y = 0.08 + this.jumpY + groundBob + menuBob - (this.slideTimer > 0 ? 0.18 : 0);
    this.player.material.rotation = -(targetX - this.playerX) * 0.11 + Math.sin(this.runningTime * 10) * (moving ? 0.025 : 0);
    this.player.material.opacity = this.invulnerableTimer > 0 && Math.sin(this.elapsed * 28) > 0 ? 0.45 : 1;

    this.playerShadow.position.x = this.playerX;
    this.playerShadow.scale.set(1 - clamp(this.jumpY / 2.3, 0, 0.45), 1 - clamp(this.jumpY / 3.2, 0, 0.35), 1);
    this.playerShadow.material.opacity = 0.48 - clamp(this.jumpY * 0.12, 0, 0.28);

    this.playerLight.position.x = this.playerX;
    this.playerLight.intensity = this.overdriveTimer > 0 ? 8 : 4.5;
    this.overdriveRing.position.x = this.playerX;
    this.overdriveRing.rotation.z += dt * 4;
    const ringTarget = this.overdriveTimer > 0 ? 0.72 : 0;
    this.overdriveRing.material.opacity += (ringTarget - this.overdriveRing.material.opacity) * Math.min(1, dt * 6);
    const ringScale = this.overdriveTimer > 0 ? 1 + Math.sin(this.elapsed * 10) * 0.07 : 1;
    this.overdriveRing.scale.set(ringScale, ringScale, ringScale);

    if (moving) {
      this.trailTimer -= dt;
      if (this.trailTimer <= 0) {
        this.trailTimer = this.overdriveTimer > 0 ? 0.025 : 0.065;
        this.emitTrail();
      }
    }
  }

  updateCamera(dt) {
    const menuDrift = this.state === 'menu' ? Math.sin(this.elapsed * 0.28) * 0.45 : 0;
    const targetX = this.playerX * 0.16 + menuDrift;
    const targetY = this.state === 'menu' ? 4.9 : 4.72 + this.jumpY * 0.09;
    const targetZ = this.state === 'menu' ? 11.6 : 11.25;
    this.camera.position.x += (targetX - this.camera.position.x) * Math.min(1, dt * 4);
    this.camera.position.y += (targetY - this.camera.position.y) * Math.min(1, dt * 4);
    this.camera.position.z += (targetZ - this.camera.position.z) * Math.min(1, dt * 4);
    if (this.cameraShake > 0) {
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.2);
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake * 0.22;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake * 0.15;
    }
    this.camera.lookAt(this.playerX * 0.12, 1.45, -8);
    const targetFov = this.overdriveTimer > 0 ? 60 : 54;
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 4);
    this.camera.updateProjectionMatrix();
  }

  updateObjects(dt, speed) {
    for (const obstacle of [...this.obstacles]) {
      obstacle.position.z += speed * dt;
      obstacle.rotation.y = Math.sin(this.elapsed * 2.2 + obstacle.userData.phase) * 0.018;
      if (obstacle.userData.kind === 'gate') {
        obstacle.children[2].scale.x = 1 + Math.sin(this.elapsed * 13 + obstacle.userData.phase) * 0.04;
      }
      if (!obstacle.userData.checked && Math.abs(obstacle.position.z - PLAYER_Z) < 0.82 && Math.abs(obstacle.position.x - this.playerX) < 0.92) {
        this.checkObstacleCollision(obstacle);
      }
      if (obstacle.position.z > 15) this.removeObject(obstacle, this.obstacles);
    }

    for (const core of [...this.cores]) {
      core.position.z += speed * dt;
      core.rotation.y += dt * 3.3;
      core.rotation.x = Math.sin(this.elapsed * 2.8 + core.userData.phase) * 0.28;
      core.position.y = 0.82 + Math.sin(this.elapsed * 4 + core.userData.phase) * 0.08;
      if (!core.userData.collected && Math.abs(core.position.z - PLAYER_Z) < 0.95 && Math.abs(core.position.x - this.playerX) < 0.95 && this.jumpY < 2.4) {
        this.collectCore(core);
      }
      if (core.position.z > 15) this.removeObject(core, this.cores);
    }
  }

  updateEffects(dt) {
    for (const burst of [...this.bursts]) {
      burst.life -= dt;
      burst.mesh.position.addScaledVector(burst.velocity, dt);
      burst.velocity.y -= dt * 2.2;
      const scale = Math.max(0.01, burst.life * burst.baseScale);
      burst.mesh.scale.setScalar(scale);
      if (burst.life <= 0) {
        this.scene.remove(burst.mesh);
        this.bursts.splice(this.bursts.indexOf(burst), 1);
      }
    }
    for (const trail of [...this.trails]) {
      trail.life -= dt;
      trail.sprite.position.z += dt * this.speed * 0.25;
      trail.sprite.position.y += dt * 0.25;
      trail.sprite.scale.multiplyScalar(0.97);
      if (trail.life <= 0) {
        this.scene.remove(trail.sprite);
        this.trails.splice(this.trails.indexOf(trail), 1);
      }
    }
  }

  fillWorldAhead() {
    while (this.spawnCursor > -150) {
      this.spawnWave(this.spawnCursor);
      const difficulty = clamp(this.distance / 700, 0, 1);
      this.spawnCursor -= 14 + Math.random() * 7 - difficulty * 3;
    }
  }

  spawnWave(z) {
    const safeLane = Math.floor(Math.random() * 3);
    const obstacleCount = this.distance > 120 && Math.random() < 0.34 ? 2 : 1;
    const lanes = [0, 1, 2].filter((lane) => lane !== safeLane).sort(() => Math.random() - 0.5);
    for (let index = 0; index < obstacleCount; index += 1) {
      const kind = Math.random() < 0.58 ? 'hurdle' : 'gate';
      this.spawnObstacle(lanes[index], z, kind);
    }
    const coreCount = 3 + Math.floor(Math.random() * 3);
    for (let index = 0; index < coreCount; index += 1) {
      this.spawnCore(safeLane, z - 3.2 - index * 2.05);
    }
  }

  spawnObstacle(lane, z, kind) {
    const group = new THREE.Group();
    group.position.set(LANES[lane], 0, z);
    group.userData = { kind, lane, checked: false, phase: Math.random() * 10 };

    if (kind === 'hurdle') {
      const body = new THREE.Mesh(this.geometries.box, this.materials.red);
      body.scale.set(1.66, 0.86, 0.45);
      body.position.y = 0.49;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 0.72), this.materials.hazard);
      face.position.set(0, 0.5, 0.235);
      const top = new THREE.Mesh(this.geometries.box, this.materials.redGlow);
      top.scale.set(1.78, 0.07, 0.52);
      top.position.y = 0.96;
      const leftPost = new THREE.Mesh(this.geometries.box, this.materials.metal);
      leftPost.scale.set(0.12, 1.13, 0.18);
      leftPost.position.set(-0.91, 0.55, 0);
      const rightPost = leftPost.clone();
      rightPost.position.x = 0.91;
      group.add(body, face, top, leftPost, rightPost);
    } else {
      const leftPost = new THREE.Mesh(this.geometries.box, this.materials.metal);
      leftPost.scale.set(0.13, 2.42, 0.2);
      leftPost.position.set(-0.88, 1.21, 0);
      const rightPost = leftPost.clone();
      rightPost.position.x = 0.88;
      const laser = new THREE.Mesh(this.geometries.box, this.materials.redGlow);
      laser.scale.set(1.68, 0.13, 0.13);
      laser.position.y = 1.22;
      const top = new THREE.Mesh(this.geometries.box, this.materials.red);
      top.scale.set(1.88, 0.18, 0.24);
      top.position.y = 1.94;
      const warning = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.35), this.materials.hazard);
      warning.position.set(0, 2.18, 0.13);
      group.add(leftPost, rightPost, laser, top, warning);
    }
    this.scene.add(group);
    this.obstacles.push(group);
  }

  spawnCore(lane, z) {
    const core = new THREE.Group();
    core.position.set(LANES[lane], 0.82, z);
    core.userData = { lane, collected: false, phase: Math.random() * 10 };
    const center = new THREE.Mesh(this.geometries.core, this.materials.core);
    const wire = new THREE.Mesh(this.geometries.coreWire, this.materials.coreWire);
    core.add(center, wire);
    this.scene.add(core);
    this.cores.push(core);
  }

  checkObstacleCollision(obstacle) {
    obstacle.userData.checked = true;
    if (this.invulnerableTimer > 0) return;
    if (this.overdriveTimer > 0) {
      this.bonusScore += 100 * this.multiplier;
      this.emitBurst(obstacle.position.clone().add(new THREE.Vector3(0, 0.9, 0)), false, 16);
      this.removeObject(obstacle, this.obstacles);
      this.emitEvent('smash');
      return;
    }
    const cleared = obstacle.userData.kind === 'hurdle' ? this.jumpY > 0.76 : this.slideTimer > 0.12 && this.jumpY < 0.3;
    if (cleared) {
      this.bonusScore += 15 * this.multiplier;
      this.emitEvent('nearMiss');
      return;
    }
    this.integrity -= 1;
    this.invulnerableTimer = 1.35;
    this.hitSlowdown = 0.5;
    this.cameraShake = 1;
    this.emitBurst(obstacle.position.clone().add(new THREE.Vector3(0, 0.9, 0)), true, 18);
    this.emitEvent('hit', this.integrity);
    if (this.integrity <= 0) this.gameOver();
  }

  collectCore(core) {
    core.userData.collected = true;
    this.coreCount += 1;
    this.energy = clamp(this.energy + 9, 0, 100);
    this.bonusScore += 25 * this.multiplier * (this.overdriveTimer > 0 ? 2 : 1);
    this.emitBurst(core.position.clone(), false, 10);
    this.removeObject(core, this.cores);
    this.emitEvent('collect', this.multiplier);
  }

  removeObject(object, collection) {
    this.scene.remove(object);
    collection.splice(collection.indexOf(object), 1);
  }

  emitTrail() {
    const sprite = new THREE.Sprite(this.materials.trail.clone());
    sprite.position.set(this.playerX + (Math.random() - 0.5) * 0.42, 0.32 + this.jumpY * 0.5 + Math.random() * 0.25, PLAYER_Z + 0.15 + Math.random() * 0.3);
    const size = this.overdriveTimer > 0 ? 0.24 + Math.random() * 0.16 : 0.12 + Math.random() * 0.1;
    sprite.scale.set(size, size, 1);
    sprite.material.opacity = this.overdriveTimer > 0 ? 0.38 : 0.18;
    this.scene.add(sprite);
    this.trails.push({ sprite, life: this.overdriveTimer > 0 ? 0.34 : 0.24 });
  }

  emitBurst(position, danger = false, count = 10) {
    for (let index = 0; index < count; index += 1) {
      const mesh = new THREE.Mesh(this.geometries.spark, danger ? this.materials.sparkRed : this.materials.spark);
      mesh.position.copy(position);
      const velocity = new THREE.Vector3((Math.random() - 0.5) * 3.6, Math.random() * 2.8, (Math.random() - 0.35) * 4.2);
      const life = 0.35 + Math.random() * 0.28;
      mesh.scale.setScalar(0.7 + Math.random() * 1.3);
      this.scene.add(mesh);
      this.bursts.push({ mesh, velocity, life, baseScale: mesh.scale.x / life });
    }
  }

  start() {
    this.resetRun();
    this.state = 'playing';
    this.emitState();
    this.emitEvent('start');
  }

  resetRun() {
    for (const obstacle of [...this.obstacles]) this.scene.remove(obstacle);
    for (const core of [...this.cores]) this.scene.remove(core);
    for (const burst of [...this.bursts]) this.scene.remove(burst.mesh);
    for (const trail of [...this.trails]) this.scene.remove(trail.sprite);
    this.obstacles = [];
    this.cores = [];
    this.bursts = [];
    this.trails = [];
    this.distance = 0;
    this.score = 0;
    this.bonusScore = 0;
    this.coreCount = 0;
    this.multiplier = 1;
    this.energy = 0;
    this.integrity = 3;
    this.speed = 11.5;
    this.laneIndex = 1;
    this.playerX = 0;
    this.jumpY = 0;
    this.verticalVelocity = 0;
    this.slideTimer = 0;
    this.invulnerableTimer = 0;
    this.overdriveTimer = 0;
    this.hitSlowdown = 0;
    this.spawnCursor = -34;
    this.cameraShake = 0;
    this.onSnapshot(this.getSnapshot());
  }

  showMenu() {
    this.resetRun();
    this.state = 'menu';
    this.emitState();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.emitState();
    this.emitEvent('pause');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.emitState();
    this.emitEvent('resume');
  }

  togglePause() {
    if (this.state === 'playing') this.pause();
    else if (this.state === 'paused') this.resume();
  }

  move(direction) {
    if (this.state !== 'playing') return;
    const nextLane = clamp(this.laneIndex + direction, 0, LANES.length - 1);
    if (nextLane !== this.laneIndex) {
      this.laneIndex = nextLane;
      this.emitEvent('lane');
    }
  }

  jump() {
    if (this.state !== 'playing') return;
    if (this.jumpY <= 0.01 && this.slideTimer <= 0) {
      this.verticalVelocity = 9.7;
      this.jumpY = 0.01;
      this.emitEvent('jump');
    }
  }

  slide() {
    if (this.state !== 'playing') return;
    if (this.jumpY > 0.05) {
      this.verticalVelocity = Math.min(this.verticalVelocity, -8.5);
    } else {
      this.slideTimer = 0.78;
    }
    this.emitEvent('slide');
  }

  activateOverdrive() {
    if (this.state !== 'playing' || this.overdriveTimer > 0 || this.energy < 100) return false;
    this.overdriveTimer = 7;
    this.invulnerableTimer = Math.max(this.invulnerableTimer, 0.4);
    this.emitEvent('overdrive');
    return true;
  }

  gameOver() {
    this.state = 'gameover';
    this.speed = 0;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      window.localStorage.setItem(BEST_SCORE_KEY, String(this.highScore));
    }
    this.emitState();
    this.emitEvent('gameover', this.getSnapshot());
  }

  getSnapshot() {
    return {
      state: this.state,
      score: this.score,
      best: Math.max(this.highScore, this.score),
      cores: this.coreCount,
      multiplier: this.multiplier,
      energy: Math.round(this.energy),
      integrity: this.integrity,
      speed: Math.round(this.speed * 7.2),
      overdriveActive: this.overdriveTimer > 0,
      overdriveReady: this.energy >= 100 && this.overdriveTimer <= 0,
    };
  }

  emitState() {
    this.onStateChange(this.state, this.getSnapshot());
    this.onSnapshot(this.getSnapshot());
  }

  emitEvent(type, payload) {
    this.onEvent(type, payload);
  }

  destroy() {
    this.disposed = true;
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.resizeBound);
    document.removeEventListener('visibilitychange', this.visibilityBound);
    this.renderer?.dispose();
    this.container.innerHTML = '';
  }
}
