// main.js — Garuda Meridian game shell: input, sortie flow (menu, flying,
// pause, complete, crash), scene assembly and the deterministic shot poses
// used for the entry screenshots (?shot=1..4 renders real gameplay frames).
import { Camera, PolyQueue, clamp, attitudeBasis } from './render3d.js';
import {
  drawTerrain, drawRunways, drawTown, drawLighthouse, drawForest,
  drawVolcanoSmoke, terrainHeight,
} from './terrain.js';
import { drawAircraft } from './aircraft.js';
import { drawSky, drawClouds, drawBirds } from './sky.js';
import {
  MISSIONS, drawRings, currentObjective, ringPassed, scoreSortie,
  objectiveReadout, runwayById,
} from './missions.js';
import { newAircraftState, stepFlight, instrumentReadings } from './flight-model.js';
import { FlightCamera } from './camera.js';
import { drawFlightHud, drawCockpitPanel, drawCompassTape, drawMinimap, drawWarnings } from './hud.js';
import { FlightAudio } from './audio.js';

const WIDTH = 1280, HEIGHT = 720;
const canvas = document.getElementById('sky-canvas');
const ctx = canvas.getContext('2d');
const camera = new Camera(WIDTH, HEIGHT);
const flightCamera = new FlightCamera();
const audio = new FlightAudio();

const game = {
  screen: 'menu', // menu | flying | paused | complete | crashed
  missionIndex: 0,
  plane: null,
  ringIndex: 0,
  score: 0,
  seconds: 0,
  message: '',
  messageUntil: 0,
  finalScore: null,
  stallBeepAt: 0,
  shotMode: 0,
};
const keys = new Set();
let gearDown = true;
let lastTimestamp = 0;
let elapsed = 0;

function mission() { return MISSIONS[game.missionIndex]; }

function startSortie(index) {
  game.missionIndex = index;
  const m = mission();
  game.plane = newAircraftState(runwayById(m.startRunway), m.fuel);
  game.ringIndex = 0;
  game.score = 0;
  game.seconds = 0;
  game.finalScore = null;
  gearDown = true;
  flightCamera.mode = 'chase';
  flightCamera.initialised = false;
  game.screen = 'flying';
  showMessage(`${m.title} — throttle up with W, rotate at 75 kt`, 5);
  audio.ensureStarted();
  audio.uiClick();
}

function showMessage(text, seconds = 3.5) {
  game.message = text;
  game.messageUntil = elapsed + seconds;
}

// ---- deterministic screenshot poses (real gameplay state, frozen clock) ----
function applyShotPose(shot) {
  game.shotMode = shot;
  const poses = {
    1: { mission: 0, ring: 1, pos: { x: 905, y: 242, z: -838 }, heading: 55, pitch: 3, roll: -9, speed: 138, throttle: 0.78, gear: 0, fuel: 82, score: 400, seconds: 47, mode: 'chase' },
    2: { mission: 0, ring: 2, pos: { x: 1728, y: 222, z: -1332 }, heading: 62, pitch: 1, roll: 6, speed: 131, throttle: 0.72, gear: 0, fuel: 74, score: 800, seconds: 68, mode: 'cockpit' },
    3: { mission: 2, ring: 2, pos: { x: 2645, y: 305, z: 600 }, heading: 196, pitch: -2, roll: -35, speed: 124, throttle: 0.64, gear: 0, fuel: 52, score: 800, seconds: 88, mode: 'chase' },
    4: { mission: 1, ring: 6, pos: { x: 16, y: 96, z: 725 }, heading: 359, pitch: -3, roll: 2, speed: 89, throttle: 0.44, gear: 1, fuel: 31, score: 2400, seconds: 188, mode: 'chase' },
  };
  const p = poses[shot] ?? poses[1];
  game.missionIndex = p.mission;
  const m = mission();
  game.plane = newAircraftState(runwayById(m.startRunway), p.fuel);
  Object.assign(game.plane, {
    pos: { ...p.pos }, heading: p.heading, pitch: p.pitch, roll: p.roll,
    speedKnots: p.speed, throttle: p.throttle, gear: p.gear,
    onGround: false, airborneOnce: true, verticalSpeed: p.pitch * 0.55,
  });
  game.ringIndex = p.ring;
  game.score = p.score;
  game.seconds = p.seconds;
  gearDown = p.gear > 0.5;
  flightCamera.mode = p.mode;
  flightCamera.lookYaw = 0; flightCamera.lookPitch = 0;
  game.screen = 'flying';
  elapsed = 12.34;
  flightCamera.update(camera, game.plane, 0, elapsed, true);
}

// Menu backdrop: the courier parked in golden light over the home strip.
function menuPose() {
  game.missionIndex = 0;
  game.plane = newAircraftState(runwayById('home'), 100);
  Object.assign(game.plane, {
    pos: { x: 620, y: 265, z: -520 }, heading: 48, pitch: 2, roll: -12,
    speedKnots: 132, throttle: 0.74, gear: 0, onGround: false, airborneOnce: true,
  });
  game.ringIndex = 0; game.score = 0; game.seconds = 0;
  flightCamera.mode = 'chase';
  flightCamera.update(camera, game.plane, 0, elapsed, true);
}

// ---- simulation ----
function readInput() {
  const has = (...codes) => codes.some((c) => keys.has(c));
  return {
    throttleDelta: (has('KeyW') ? 1 : 0) + (has('KeyS') ? -1 : 0),
    pitch: (has('ArrowDown') ? 1 : 0) + (has('ArrowUp') ? -1 : 0),
    roll: (has('KeyD', 'ArrowRight') ? 1 : 0) + (has('KeyA', 'ArrowLeft') ? -1 : 0),
    yaw: (has('KeyE') ? 1 : 0) + (has('KeyQ') ? -1 : 0),
    airbrake: has('Space'),
    boost: has('ShiftLeft', 'ShiftRight'),
    gearDown,
  };
}

function updateFlying(dt) {
  const m = mission();
  const plane = game.plane;
  const prevPos = { ...plane.pos };
  const events = stepFlight(plane, readInput(), dt, m.wind);
  game.seconds += dt;

  // Ring capture.
  if (game.ringIndex < m.rings.length && !plane.onGround) {
    const ring = m.rings[game.ringIndex];
    if (ringPassed(prevPos, plane.pos, ring)) {
      game.ringIndex += 1;
      game.score += 400;
      audio.ringChime(game.ringIndex);
      flightCamera.addShake(0.12);
      showMessage(game.ringIndex < m.rings.length
        ? `Ring ${game.ringIndex} cleared — +400. Next ring ahead!`
        : 'All rings cleared — land at the destination strip!', 3.2);
    }
  }
  if (events.liftoff) showMessage('Airborne! Gear up with G, follow the golden beacon.', 3.5);
  if (events.touchdown) {
    audio.touchdownThump(events.touchdown.quality);
    flightCamera.addShake(0.35);
    const q = events.touchdown.quality;
    showMessage(events.touchdown.rough
      ? 'Rough-field landing. The parcel survived; the paint did not.'
      : q > 0.82 ? 'Greased it on — a landing to tell stories about!'
        : q > 0.55 ? 'Firm but fair touchdown.' : 'Heavy arrival. The gear earns its keep.', 4);
  }
  if (events.crash) {
    audio.crashBoom();
    flightCamera.addShake(1);
    game.screen = 'crashed';
  }
  if (plane.stallWarning && elapsed > game.stallBeepAt) {
    audio.stallBeep();
    game.stallBeepAt = elapsed + 0.85;
  }
  // Sortie complete: stopped on the destination strip with every ring done.
  if (game.screen === 'flying' && plane.onGround && plane.airborneOnce &&
      game.ringIndex >= m.rings.length && plane.landedAt === m.destRunway &&
      plane.speedKnots < 22) {
    game.finalScore = scoreSortie(m, {
      rings: game.ringIndex, seconds: game.seconds,
      fuelLeft: plane.fuel, landingQuality: plane.landingQuality,
    });
    game.score = game.finalScore.total;
    game.screen = 'complete';
    audio.fanfare();
  }
  audio.update(plane.throttle, plane.speedKnots, !plane.onGround);
}

// ---- rendering ----
function renderScene() {
  const plane = game.plane;
  const m = mission();
  drawSky(ctx, camera, WIDTH, HEIGHT);
  const queue = new PolyQueue(camera);
  drawTerrain(queue, camera, elapsed);
  drawRunways(queue, camera, elapsed, m.destRunway);
  drawTown(queue, camera, elapsed);
  drawLighthouse(queue, camera, elapsed);
  drawForest(queue, camera);
  drawVolcanoSmoke(queue, camera, elapsed);
  drawRings(queue, camera, m, game.ringIndex, elapsed);
  drawClouds(queue, camera, elapsed);
  if (flightCamera.mode === 'chase') drawAircraft(queue, plane, elapsed);
  queue.flush(ctx);
  drawBirds(ctx, camera, elapsed);
  // Exhaust shimmer puffs behind the nacelles at high throttle.
  if (flightCamera.mode === 'chase' && plane.throttle > 0.55 && !plane.onGround) {
    ctx.fillStyle = 'rgba(240,240,245,0.20)';
    for (const side of [-4.35, 4.35]) {
      const basis = attitudeBasis(plane.heading, plane.pitch, plane.roll);
      const p = {
        x: plane.pos.x + basis.right.x * side - basis.forward.x * 9,
        y: plane.pos.y + basis.up.y * 1.1 - 0.4,
        z: plane.pos.z + basis.right.z * side - basis.forward.z * 9,
      };
      const s = camera.project(p);
      if (s) { ctx.beginPath(); ctx.arc(s.x, s.y, 7 + plane.throttle * 7, 0, Math.PI * 2); ctx.fill(); }
    }
  }
}

function hudView() {
  const m = mission();
  const objective = currentObjective(m, game.ringIndex);
  return {
    width: WIDTH, height: HEIGHT, plane: game.plane,
    readings: instrumentReadings(game.plane),
    mission: m, ringIndex: game.ringIndex, objective,
    readout: objectiveReadout(game.plane.pos, game.plane.heading, objective),
    score: game.score, seconds: game.seconds, wind: m.wind, time: elapsed,
  };
}

function drawMessage() {
  if (elapsed > game.messageUntil || !game.message) return;
  ctx.font = '700 21px "Trebuchet MS", Verdana, sans-serif';
  const w = ctx.measureText(game.message).width + 44;
  ctx.beginPath(); ctx.roundRect(WIDTH / 2 - w / 2, 128, w, 42, 12);
  ctx.fillStyle = 'rgba(10,18,34,0.72)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,90,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = '#ffe9bd'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(game.message, WIDTH / 2, 150);
}

function panelBox(x, y, w, h) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 18);
  ctx.fillStyle = 'rgba(9,16,32,0.78)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,90,0.55)'; ctx.lineWidth = 1.8; ctx.stroke();
}
function text(str, x, y, size, color, align = 'center', weight = 700) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function drawMenu() {
  renderScene();
  // Title block.
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 14;
  text('GARUDA MERIDIAN', WIDTH / 2, 104, 74, '#ffffff', 'center', 900);
  ctx.shadowBlur = 0;
  text('✈  A R C H I P E L A G O   C O U R I E R  ✈', WIDTH / 2, 156, 24, '#ffc44d');
  text('Thread the golden rings between volcanic islands. Deliver the mail before last light.',
    WIDTH / 2, 192, 19, '#eaf6ff');

  // Sortie cards.
  MISSIONS.forEach((m, i) => {
    const x = 150 + i * 345, y = 412, w = 320, h = 186;
    panelBox(x, y, w, h);
    text(`PRESS ${i + 1}`, x + w / 2, y + 26, 15, '#57e6ff');
    text(m.title.replace(/^Sortie \d+ · /, ''), x + w / 2, y + 56, 24, '#ffffff', 'center', 800);
    wrapText(m.briefing, x + w / 2, y + 88, w - 36, 20, 15, 'rgba(220,238,255,0.92)');
    text(`${m.rings.length} rings · fuel ${m.fuel} · wind ${m.wind.knots} kt`,
      x + w / 2, y + h - 22, 14, '#ffc44d');
  });
  panelBox(250, 622, 780, 76);
  text('W/S throttle · ↑/↓ pitch · A/D bank · Q/E rudder · G gear · Space airbrake · Shift boost',
    WIDTH / 2, 646, 17, '#eaf6ff');
  text('C cockpit/chase · drag mouse to look · P pause · R restart · M mute',
    WIDTH / 2, 674, 17, 'rgba(200,230,255,0.9)');
}

function wrapText(str, cx, y, maxWidth, lineHeight, size, color) {
  ctx.font = `600 ${size}px "Trebuchet MS", Verdana, sans-serif`;
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(line, cx, yy, size, color, 'center', 600);
      line = word; yy += lineHeight;
    } else line = trial;
  }
  if (line) text(line, cx, yy, size, color, 'center', 600);
}

function drawEndScreen() {
  renderScene();
  if (flightCamera.mode === 'cockpit') drawCockpitPanel(ctx, hudView());
  else drawFlightHud(ctx, hudView());
  panelBox(WIDTH / 2 - 330, 168, 660, game.screen === 'complete' ? 372 : 300);
  if (game.screen === 'complete') {
    const s = game.finalScore;
    text('✈  DELIVERY COMPLETE  ✈', WIDTH / 2, 218, 38, '#8dffb0', 'center', 900);
    text(mission().title, WIDTH / 2, 258, 20, '#ffc44d');
    const rows = [
      ['Golden rings', s.ringPoints], ['Time bonus', s.timePoints],
      ['Fuel remaining', s.fuelPoints], ['Landing quality', s.landingPoints],
    ];
    rows.forEach(([name, pts], i) => {
      text(name, WIDTH / 2 - 190, 306 + i * 36, 19, '#eaf6ff', 'left', 600);
      text(String(pts), WIDTH / 2 + 190, 306 + i * 36, 19, '#ffffff', 'right', 800);
    });
    text(`TOTAL  ${s.total}`, WIDTH / 2, 466, 34, '#ffc44d', 'center', 900);
    text('Press 1–3 for another sortie · R to refly this one', WIDTH / 2, 512, 16, 'rgba(210,235,255,0.9)');
  } else {
    text('SORTIE LOST', WIDTH / 2, 224, 42, '#ff8a7a', 'center', 900);
    wrapText(game.plane.crashReason, WIDTH / 2, 282, 560, 28, 20, '#eaf6ff');
    text(`Rings cleared: ${game.ringIndex} / ${mission().rings.length} · Score ${game.score}`,
      WIDTH / 2, 356, 18, '#ffc44d');
    text('Press R to refly · 1–3 to pick another sortie', WIDTH / 2, 408, 16, 'rgba(210,235,255,0.9)');
  }
}

function drawPaused() {
  renderScene();
  drawFlightHud(ctx, hudView());
  ctx.fillStyle = 'rgba(6,10,22,0.45)';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  panelBox(WIDTH / 2 - 300, 196, 600, 300);
  text('PAUSED', WIDTH / 2, 248, 44, '#ffffff', 'center', 900);
  text(mission().title, WIDTH / 2, 292, 19, '#ffc44d');
  wrapText(mission().briefing, WIDTH / 2, 332, 520, 24, 16, 'rgba(220,238,255,0.92)');
  text('W/S throttle · ↑↓ pitch · A/D bank · Q/E rudder · G gear', WIDTH / 2, 412, 16, '#eaf6ff');
  text('Space airbrake · Shift boost · C camera · P resume · R restart', WIDTH / 2, 440, 16, '#eaf6ff');
}

function frame(timestamp) {
  requestAnimationFrame(frame);
  const dt = clamp((timestamp - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = timestamp;
  if (game.shotMode) { // frozen deterministic frame for screenshots
    renderScene();
    if (flightCamera.mode === 'cockpit') {
      drawCockpitPanel(ctx, hudView());
      drawCompassTape(ctx, game.plane.heading, WIDTH / 2, 44);
      const v = hudView();
      drawMinimap(ctx, WIDTH - 196, 44, 150, game.plane, mission(), game.ringIndex, v.objective, elapsed);
      drawWarnings(ctx, v);
    } else {
      drawFlightHud(ctx, hudView());
    }
    return;
  }
  elapsed += dt;
  if (game.screen === 'flying') {
    updateFlying(dt);
    flightCamera.update(camera, game.plane, dt, elapsed);
    renderScene();
    if (flightCamera.mode === 'cockpit') {
      drawCockpitPanel(ctx, hudView());
      drawCompassTape(ctx, game.plane.heading, WIDTH / 2, 44);
      const v = hudView();
      drawMinimap(ctx, WIDTH - 196, 44, 150, game.plane, mission(), game.ringIndex, v.objective, elapsed);
      drawWarnings(ctx, v);
    } else {
      drawFlightHud(ctx, hudView());
    }
    drawMessage();
  } else if (game.screen === 'menu') {
    // Gentle menu drift: the courier banks slowly over the home island.
    game.plane.heading = 48 + Math.sin(elapsed * 0.14) * 9;
    game.plane.roll = -12 + Math.sin(elapsed * 0.3) * 5;
    flightCamera.update(camera, game.plane, 0, elapsed, true);
    drawMenu();
  } else if (game.screen === 'paused') {
    drawPaused();
  } else {
    drawEndScreen();
  }
}

// ---- input wiring ----
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code);
  audio.ensureStarted();
  if (e.code === 'Digit1') startSortie(0);
  else if (e.code === 'Digit2') startSortie(1);
  else if (e.code === 'Digit3') startSortie(2);
  else if (e.code === 'KeyR' && game.screen !== 'menu') startSortie(game.missionIndex);
  else if (e.code === 'KeyP' && (game.screen === 'flying' || game.screen === 'paused')) {
    game.screen = game.screen === 'flying' ? 'paused' : 'flying';
  } else if (e.code === 'KeyC' && game.screen === 'flying') {
    const mode = flightCamera.toggleMode();
    showMessage(mode === 'cockpit' ? 'Cockpit view — instruments lit, mind the ring.' : 'Chase view.', 2);
    audio.uiClick();
  } else if (e.code === 'KeyG' && game.screen === 'flying') {
    gearDown = !gearDown;
    audio.gearClunk();
    showMessage(gearDown ? 'Gear down.' : 'Gear up — cleaner, faster.', 1.8);
  } else if (e.code === 'KeyM') {
    audio.setMuted(!audio.muted);
    showMessage(audio.muted ? 'Sound muted.' : 'Sound on.', 1.6);
  } else if (e.code === 'Enter' && game.screen === 'menu') startSortie(0);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

let dragging = false, lastMouse = null;
canvas.addEventListener('pointerdown', (e) => {
  dragging = true; lastMouse = { x: e.clientX, y: e.clientY };
  audio.ensureStarted();
  if (game.screen === 'menu') {
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * WIDTH;
    const y = (e.clientY - rect.top) / rect.height * HEIGHT;
    for (let i = 0; i < 3; i++) {
      const cx = 150 + i * 345;
      if (x >= cx && x <= cx + 320 && y >= 412 && y <= 598) { startSortie(i); return; }
    }
  }
});
window.addEventListener('pointermove', (e) => {
  if (!dragging || !lastMouse) return;
  flightCamera.addLook(e.clientX - lastMouse.x, e.clientY - lastMouse.y);
  lastMouse = { x: e.clientX, y: e.clientY };
});
window.addEventListener('pointerup', () => { dragging = false; lastMouse = null; });

// Boot: shot pose if requested, otherwise the menu over the home island.
const shotParam = new URLSearchParams(window.location.search).get('shot');
if (shotParam && /^[1-4]$/.test(shotParam)) applyShotPose(Number(shotParam));
else menuPose();
requestAnimationFrame(frame);

// Exposed for headless verification (no gameplay effect).
window.__garuda = { game, terrainHeight, startSortie };
