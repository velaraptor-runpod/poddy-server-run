import './style.css';
import { AudioEngine } from './audio.js';
import { PoddyServerRun } from './game.js';

const $ = (selector) => document.querySelector(selector);

const audio = new AudioEngine();
let soundEnabled = true;

const elements = {
  loading: $('#loading-screen'),
  error: $('#error-message'),
  menu: $('#menu-screen'),
  hud: $('#game-hud'),
  pause: $('#pause-screen'),
  gameover: $('#gameover-screen'),
  start: $('#start-button'),
  restart: $('#restart-button'),
  menuButton: $('#menu-button'),
  resume: $('#resume-button'),
  pauseRestart: $('#pause-restart-button'),
  pauseButton: $('#pause-button'),
  sound: $('#sound-button'),
  fullscreen: $('#fullscreen-button'),
  score: $('#score-value'),
  best: $('#best-score'),
  cores: $('#cores-value'),
  speed: $('#speed-value'),
  multiplier: $('#multiplier-value'),
  energy: $('#energy-value'),
  energyFill: $('#energy-fill'),
  energyWrap: document.querySelector('.overdrive-wrap'),
  energyHint: $('#overdrive-hint'),
  integrity: $('#integrity-bars'),
  announcer: $('#announcer'),
  finalScore: $('#final-score'),
  finalCores: $('#final-cores'),
  finalBest: $('#final-best'),
  newBest: $('#new-best'),
  gameoverMessage: $('#gameover-message'),
  touchLeft: $('#touch-left'),
  touchRight: $('#touch-right'),
  touchJump: $('#touch-jump'),
  touchSlide: $('#touch-slide'),
};

const formatScore = (value) => String(Math.max(0, Math.floor(value))).padStart(6, '0');
const formatCores = (value) => String(Math.max(0, value)).padStart(2, '0');

let previousBest = 0;
let game;

function setScreenState(state, snapshot = {}) {
  document.body.classList.remove('state-menu', 'state-playing', 'state-paused', 'state-gameover');
  document.body.classList.add(`state-${state}`);
  elements.hud.hidden = state === 'menu';
  elements.pause.hidden = state !== 'paused';
  elements.gameover.hidden = state !== 'gameover';
  if (state === 'paused') audio.setPaused(true);
  else audio.setPaused(false);
  if (state === 'gameover') {
    const isNewBest = snapshot.score > previousBest && snapshot.score > 0;
    elements.finalScore.textContent = formatScore(snapshot.score || 0);
    elements.finalCores.textContent = formatCores(snapshot.cores || 0);
    elements.finalBest.textContent = formatScore(snapshot.best || 0);
    elements.newBest.hidden = !isNewBest;
    elements.gameoverMessage.textContent = isNewBest
      ? 'Poddy broke the local record before the crash.'
      : 'Even the best bots hit a firewall.';
  }
}

function updateHud(snapshot) {
  elements.score.textContent = formatScore(snapshot.score);
  elements.best.textContent = formatScore(snapshot.best);
  elements.cores.textContent = formatCores(snapshot.cores);
  elements.speed.textContent = snapshot.speed;
  elements.multiplier.textContent = `×${snapshot.multiplier}`;
  elements.energy.textContent = `${snapshot.energy}%`;
  elements.energyFill.style.width = `${snapshot.energy}%`;
  elements.energyWrap.classList.toggle('ready', snapshot.overdriveReady);
  elements.energyWrap.classList.toggle('active', snapshot.overdriveActive);
  elements.energyHint.textContent = snapshot.overdriveActive
    ? 'MAXIMUM THROUGHPUT'
    : snapshot.overdriveReady
      ? 'OVERDRIVE READY — PRESS E'
      : 'COLLECT DATA CORES TO CHARGE';
  [...elements.integrity.children].forEach((bar, index) => {
    bar.classList.toggle('lost', index >= snapshot.integrity);
  });
}

function announce(title, subtitle = '') {
  elements.announcer.innerHTML = `${title}${subtitle ? `<small>${subtitle}</small>` : ''}`;
  elements.announcer.classList.remove('show');
  void elements.announcer.offsetWidth;
  elements.announcer.classList.add('show');
}

async function startRun() {
  audio.click();
  previousBest = game.highScore;
  game.start();
  if (soundEnabled) await audio.startMusic();
}

async function handleGameEvent(type, payload) {
  if (type === 'start') announce('RUN INITIALIZED', 'KEEP THE CLOUD ALIVE');
  if (type === 'lane') audio.lane();
  if (type === 'jump') audio.jump();
  if (type === 'slide') audio.slide();
  if (type === 'collect') audio.collect(payload);
  if (type === 'hit') {
    audio.hit();
    announce(payload > 0 ? 'FIREWALL IMPACT' : 'CRITICAL FAILURE', payload > 0 ? `${payload} INTEGRITY REMAINING` : 'SIGNAL LOST');
  }
  if (type === 'smash') {
    audio.collect(5);
    announce('FIREWALL SMASHED', '+BONUS');
  }
  if (type === 'nearMiss') audio.tone(340, 0.07, 'triangle', 0.05, 500);
  if (type === 'multiplier') announce(`DATA STREAM ×${payload}`, 'MULTIPLIER INCREASED');
  if (type === 'overdrive') {
    audio.overdrive();
    announce('OVERDRIVE ENGAGED', 'SEVEN SECONDS OF MAXIMUM THROUGHPUT');
  }
  if (type === 'overdriveEnd') announce('OVERDRIVE EXPIRED', 'CHARGE MORE CORES');
  if (type === 'gameover') audio.gameOver();
  if (type === 'pause') audio.setPaused(true);
  if (type === 'resume') audio.setPaused(false);
}

async function boot() {
  try {
    game = new PoddyServerRun($('#game-world'), {
      onSnapshot: updateHud,
      onStateChange: setScreenState,
      onEvent: handleGameEvent,
    });
    await game.init();
    previousBest = game.highScore;
    updateHud(game.getSnapshot());
    elements.loading.classList.add('loaded');
    if (import.meta.env.DEV) {
      window.__poddyGame = game;
      window.__poddyAudio = audio;
    }
  } catch (error) {
    console.error(error);
    elements.loading.classList.add('loaded');
    elements.error.hidden = false;
  }
}

elements.start.addEventListener('click', startRun);
elements.restart.addEventListener('click', startRun);
elements.pauseRestart.addEventListener('click', startRun);
elements.resume.addEventListener('click', async () => {
  audio.click();
  game.resume();
  if (soundEnabled) await audio.startMusic();
});
elements.menuButton.addEventListener('click', () => {
  audio.click();
  audio.stopMusic();
  game.showMenu();
});
elements.pauseButton.addEventListener('click', () => {
  audio.click();
  game.pause();
});
elements.energyWrap.addEventListener('click', () => {
  if (game.activateOverdrive()) audio.click();
});
elements.energyWrap.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  if (game.activateOverdrive()) audio.click();
});

elements.sound.addEventListener('click', async () => {
  soundEnabled = !soundEnabled;
  elements.sound.setAttribute('aria-pressed', String(soundEnabled));
  elements.sound.setAttribute('aria-label', soundEnabled ? 'Mute sound' : 'Unmute sound');
  await audio.setEnabled(soundEnabled);
  if (soundEnabled && game.state === 'playing') await audio.startMusic();
});

elements.fullscreen.addEventListener('click', async () => {
  audio.click();
  if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
  else await document.exitFullscreen();
});

document.addEventListener('fullscreenchange', () => {
  elements.fullscreen.setAttribute('aria-label', document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen');
});

document.addEventListener('keydown', async (event) => {
  if (!game) return;
  const key = event.key.toLowerCase();
  const gameplayKey = ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' ', 'a', 'd', 'w', 's', 'shift', 'e', 'p', 'escape', 'enter'].includes(key);
  if (gameplayKey) event.preventDefault();
  if (event.repeat) return;

  if (key === 'enter' && (game.state === 'menu' || game.state === 'gameover')) {
    await startRun();
    return;
  }
  if (key === 'escape' || key === 'p') {
    game.togglePause();
    return;
  }
  if (game.state !== 'playing') return;
  if (key === 'arrowleft' || key === 'a') game.move(-1);
  if (key === 'arrowright' || key === 'd') game.move(1);
  if (key === 'arrowup' || key === 'w' || key === ' ') game.jump();
  if (key === 'arrowdown' || key === 's' || key === 'shift') game.slide();
  if (key === 'e') game.activateOverdrive();
});

let pointerStart = null;
document.addEventListener('pointerdown', (event) => {
  if (event.target !== game?.renderer?.domElement) return;
  pointerStart = { x: event.clientX, y: event.clientY };
});
document.addEventListener('pointerup', (event) => {
  if (!pointerStart || !game || game.state !== 'playing') return;
  const dx = event.clientX - pointerStart.x;
  const dy = event.clientY - pointerStart.y;
  pointerStart = null;
  if (Math.abs(dx) < 24 && Math.abs(dy) < 24) {
    game.jump();
  } else if (Math.abs(dx) > Math.abs(dy)) {
    game.move(dx > 0 ? 1 : -1);
  } else if (dy < 0) {
    game.jump();
  } else {
    game.slide();
  }
});

for (const [button, action] of [
  [elements.touchLeft, () => game?.move(-1)],
  [elements.touchRight, () => game?.move(1)],
  [elements.touchJump, () => game?.jump()],
  [elements.touchSlide, () => game?.slide()],
]) {
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    action();
  });
}

boot();
