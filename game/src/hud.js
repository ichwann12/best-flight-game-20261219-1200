// hud.js — flight instruments: compass tape, airspeed and altimeter tapes,
// artificial horizon, throttle/fuel/damage bars, objective banner, minimap,
// warnings, and the lit cockpit dashboard for the pilot's-eye view.
import { clamp, wrapDegrees } from './render3d.js';
import { ISLANDS, VOLCANO, RUNWAYS } from './terrain.js';

const INK = '#eaf6ff';
const CYAN = '#57e6ff';
const AMBER = '#ffc44d';
const PANEL = 'rgba(10,18,34,0.62)';
const PANEL_EDGE = 'rgba(120,220,255,0.45)';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}
function label(ctx, text, x, y, size = 13, color = CYAN, align = 'left') {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}
function bigNumber(ctx, text, x, y, size = 40, color = INK, align = 'center') {
  ctx.fillStyle = color;
  ctx.font = `800 ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 6;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 0;
}

// Compass tape across the top centre with cardinal letters.
export function drawCompassTape(ctx, heading, cx, y) {
  const w = 430, h = 46;
  panel(ctx, cx - w / 2, y, w, h);
  const pxPerDeg = 3.1;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx - w / 2, y, w, h, 12); ctx.clip();
  for (let d = -80; d <= 80; d += 5) {
    const deg = wrapDegrees(Math.round((heading + d) / 5) * 5);
    const offset = ((deg - heading + 540) % 360) - 180;
    const x = cx + offset * pxPerDeg;
    if (x < cx - w / 2 + 8 || x > cx + w / 2 - 8) continue;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[deg];
    if (cardinal) {
      label(ctx, cardinal, x, y + 17, deg % 90 === 0 ? 21 : 15, deg === 0 ? AMBER : INK, 'center');
      ctx.fillStyle = CYAN; ctx.fillRect(x - 1, y + h - 12, 2, 9);
    } else if (deg % 10 === 0 && deg % 45 > 10 && deg % 45 < 35) {
      label(ctx, String(deg / 10).padStart(2, '0'), x, y + 15, 13, 'rgba(200,230,255,0.85)', 'center');
      ctx.fillStyle = 'rgba(160,220,255,0.8)'; ctx.fillRect(x - 1, y + h - 10, 2, 7);
    } else {
      ctx.fillStyle = 'rgba(160,220,255,0.55)'; ctx.fillRect(x - 0.5, y + h - 8, 1, 5);
    }
  }
  ctx.restore();
  // Centre lubber line and digital heading.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx - 9, y + h + 2); ctx.lineTo(cx + 9, y + h + 2); ctx.lineTo(cx, y + h + 14);
  ctx.closePath(); ctx.fill();
  bigNumber(ctx, `${String(Math.round(heading) % 360).padStart(3, '0')}°`, cx, y + h + 34, 30, AMBER);
  label(ctx, 'HDG', cx - 58, y + h + 34, 13, CYAN, 'right');
}

// Vertical tape (airspeed left, altitude right) with a bold digital readout.
function drawTape(ctx, opts) {
  const { x, y, w, h, value, step, unit, title, color, dangerBelow, dangerAbove } = opts;
  panel(ctx, x, y, w, h);
  label(ctx, title, x + w / 2, y + 16, 13, CYAN, 'center');
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y + 26, w, h - 92, 8); ctx.clip();
  const cy = y + 26 + (h - 92) / 2;
  const pxPerUnit = (h - 92) / (step * 6);
  const first = Math.floor((value - step * 3.4) / step) * step;
  for (let v = first; v <= value + step * 3.4; v += step) {
    if (v < 0) continue;
    const ty = cy - (v - value) * pxPerUnit;
    const danger = (dangerBelow !== undefined && v < dangerBelow) ||
      (dangerAbove !== undefined && v > dangerAbove);
    ctx.fillStyle = danger ? '#ff6b5e' : 'rgba(190,230,255,0.9)';
    ctx.fillRect(x + w - 20, ty - 1, 13, 2);
    label(ctx, String(v), x + w - 26, ty, 14, danger ? '#ff8a7a' : INK, 'right');
  }
  ctx.restore();
  // Readout window.
  ctx.beginPath(); ctx.roundRect(x + 7, y + h - 60, w - 14, 50, 9);
  ctx.fillStyle = 'rgba(6,26,40,0.92)'; ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
  bigNumber(ctx, String(Math.round(value)), x + w / 2, y + h - 42, 34, color);
  label(ctx, unit, x + w / 2, y + h - 17, 11, CYAN, 'center');
}

// Artificial horizon ball with pitch ladder and bank pointer.
export function drawAttitudeIndicator(ctx, cx, cy, r, pitch, roll) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-roll * Math.PI / 180);
  const pitchPx = clamp(pitch, -40, 40) * (r / 42);
  ctx.translate(0, pitchPx);
  ctx.fillStyle = '#3d7dc4'; ctx.fillRect(-r * 1.6, -r * 2.2, r * 3.2, r * 2.2);
  ctx.fillStyle = '#8a5a33'; ctx.fillRect(-r * 1.6, 0, r * 3.2, r * 2.2);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-r * 1.6, -1.5, r * 3.2, 3);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
  for (const p of [-20, -10, 10, 20]) {
    const ly = -p * (r / 42);
    const half = p % 20 === 0 ? r * 0.42 : r * 0.26;
    ctx.beginPath(); ctx.moveTo(-half, ly); ctx.lineTo(half, ly); ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bezel.
  ctx.strokeStyle = AMBER; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.18, cy); ctx.lineTo(cx - r * 0.18, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.18, cy); ctx.lineTo(cx + r * 0.18, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(160,225,255,0.75)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  // Bank pointer.
  const ba = (-90 + clamp(roll, -60, 60)) * Math.PI / 180;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(ba) * (r - 3), cy + Math.sin(ba) * (r - 3));
  ctx.lineTo(cx + Math.cos(ba + 0.14) * (r - 14), cy + Math.sin(ba + 0.14) * (r - 14));
  ctx.lineTo(cx + Math.cos(ba - 0.14) * (r - 14), cy + Math.sin(ba - 0.14) * (r - 14));
  ctx.closePath(); ctx.fill();
}

function drawBar(ctx, x, y, w, labelText, pct, color, warnBelow) {
  label(ctx, labelText, x, y, 12, CYAN);
  ctx.beginPath(); ctx.roundRect(x + 62, y - 8, w, 16, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  const fillW = Math.max(0, (w - 4) * clamp(pct, 0, 100) / 100);
  const danger = warnBelow !== undefined && pct < warnBelow;
  ctx.beginPath(); ctx.roundRect(x + 64, y - 6, fillW, 12, 6);
  ctx.fillStyle = danger ? '#ff5e4d' : color; ctx.fill();
  label(ctx, `${Math.round(pct)}`, x + 70 + w, y, 13, danger ? '#ff8a7a' : INK);
}

// Minimap: islands, strips, rings and the courier as a heading triangle.
export function drawMinimap(ctx, x, y, size, plane, mission, ringIndex, objective, time) {
  panel(ctx, x, y, size, size, 14);
  const world = 4600; // half-extent shown
  const toMap = (wx, wz) => ({
    x: x + size / 2 + (wx / world) * (size / 2 - 8),
    y: y + size / 2 + (wz / world) * (size / 2 - 8),
  });
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 14); ctx.clip();
  ctx.fillStyle = 'rgba(16,70,96,0.55)'; ctx.fillRect(x, y, size, size);
  for (const isl of ISLANDS) {
    const p = toMap(isl.x, isl.z);
    const r = (isl.r / world) * (size / 2 - 8);
    ctx.fillStyle = 'rgba(88,190,110,0.85)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.92, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(240,220,170,0.9)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 1.08, r, 0, 0, Math.PI * 2);
    ctx.globalCompositeOperation = 'destination-over'; ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  const vp = toMap(VOLCANO.x, VOLCANO.z);
  const vr = (VOLCANO.r / world) * (size / 2 - 8);
  ctx.fillStyle = 'rgba(120,104,96,0.95)';
  ctx.beginPath(); ctx.ellipse(vp.x, vp.y, vr, vr * 0.92, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff7a3c';
  ctx.beginPath(); ctx.arc(vp.x, vp.y, 3.4, 0, Math.PI * 2); ctx.fill();
  for (const rw of RUNWAYS) {
    const p = toMap(rw.x, rw.z);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(rw.heading * Math.PI / 180);
    ctx.fillStyle = '#f2f5f9'; ctx.fillRect(-2, -11, 4, 22);
    ctx.restore();
  }
  mission.rings.forEach((ring, idx) => {
    const p = toMap(ring.x, ring.z);
    ctx.strokeStyle = idx < ringIndex ? 'rgba(110,230,160,0.7)' : idx === ringIndex ? AMBER : 'rgba(255,190,100,0.75)';
    ctx.lineWidth = idx === ringIndex ? 3 : 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, idx === ringIndex ? 7 + Math.sin(time * 5) * 1.6 : 5, 0, Math.PI * 2); ctx.stroke();
  });
  // Objective diamond.
  const op = toMap(objective.pos.x, objective.pos.z);
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(op.x, op.y - 8); ctx.lineTo(op.x + 6, op.y); ctx.lineTo(op.x, op.y + 8); ctx.lineTo(op.x - 6, op.y);
  ctx.closePath(); ctx.fill();
  // Aircraft triangle.
  const ap = toMap(plane.pos.x, plane.pos.z);
  ctx.save(); ctx.translate(ap.x, ap.y); ctx.rotate(plane.heading * Math.PI / 180);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#c81f30'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  label(ctx, 'N', x + size / 2, y + 13, 14, AMBER, 'center');
  label(ctx, 'ARCHIPELAGO', x + size / 2, y + size - 12, 10, 'rgba(190,230,255,0.8)', 'center');
}

// Full chase-view HUD. view: everything the instruments need this frame.
export function drawFlightHud(ctx, view) {
  const { width, height, plane, readings, mission, ringIndex, objective, readout, score, seconds, wind, time } = view;
  drawCompassTape(ctx, plane.heading, width / 2, 14);

  // Mission + score card, top-left.
  panel(ctx, 16, 14, 300, 86);
  label(ctx, mission.title.toUpperCase(), 32, 36, 15, AMBER);
  label(ctx, `SCORE ${score}`, 32, 62, 20, INK);
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(Math.floor(seconds % 60)).padStart(2, '0');
  label(ctx, `TIME ${mm}:${ss}   WIND ${String(wind.dir).padStart(3, '0')}°/${wind.knots}KT`, 32, 84, 13, 'rgba(200,230,255,0.9)');

  // Objective banner, top-right.
  panel(ctx, width - 316, 14, 300, 86);
  label(ctx, 'OBJECTIVE', width - 300, 34, 12, CYAN);
  label(ctx, objective.label, width - 300, 58, 21, AMBER);
  const km = (readout.dist / 1000).toFixed(1);
  const arrow = readout.turn > 12 ? '▶' : readout.turn < -12 ? '◀' : '▲';
  label(ctx, `${arrow} ${km} KM · BRG ${String(Math.round(readout.bearing)).padStart(3, '0')}°`, width - 300, 84, 15, INK);

  // Airspeed and altitude tapes.
  drawTape(ctx, {
    x: 16, y: height / 2 - 150, w: 104, h: 300, value: readings.speedKnots,
    step: 20, unit: 'KNOTS', title: 'AIRSPEED', color: CYAN, dangerBelow: 62,
  });
  drawTape(ctx, {
    x: width - 120, y: height / 2 - 150, w: 104, h: 300, value: readings.altitudeFt,
    step: 200, unit: 'FEET', title: 'ALTITUDE', color: '#8dffb0',
  });
  // Vertical speed chip above the altimeter tape.
  panel(ctx, width - 120, height / 2 - 202, 104, 44);
  label(ctx, 'V/S', width - 104, height / 2 - 180, 12, CYAN);
  label(ctx, `${readings.verticalFpm > 0 ? '+' : ''}${readings.verticalFpm}`, width - 30, height / 2 - 180, 16,
    readings.verticalFpm < -900 ? '#ff8a7a' : INK, 'right');

  // Engine / fuel / damage cluster, bottom-left.
  panel(ctx, 16, height - 128, 308, 112);
  drawBar(ctx, 32, height - 102, 118, 'THROTTLE', readings.throttlePct, AMBER);
  drawBar(ctx, 32, height - 72, 118, 'FUEL', readings.fuelPct, '#57e6ff', 18);
  drawBar(ctx, 32, height - 42, 118, 'DAMAGE', plane.damage, '#ff7a5e', undefined);
  const gearText = plane.gear > 0.9 ? 'GEAR ▼ DOWN' : plane.gear < 0.1 ? 'GEAR ▲ UP' : 'GEAR … TRANSIT';
  label(ctx, gearText, 276, height - 72, 11, plane.gear > 0.9 ? '#8dffb0' : AMBER, 'center');

  // Attitude ball bottom-centre-left, minimap bottom-right.
  drawAttitudeIndicator(ctx, 392, height - 74, 56, plane.pitch, plane.roll);
  label(ctx, 'ATTITUDE', 392, height - 10, 10, 'rgba(190,230,255,0.8)', 'center');
  drawMinimap(ctx, width - 196, height - 196, 180, plane, mission, ringIndex, objective, time);

  // Centre flight-path marker.
  ctx.strokeStyle = 'rgba(255,220,140,0.9)'; ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, 13, 0, Math.PI * 2);
  ctx.moveTo(width / 2 - 30, height / 2); ctx.lineTo(width / 2 - 15, height / 2);
  ctx.moveTo(width / 2 + 15, height / 2); ctx.lineTo(width / 2 + 30, height / 2);
  ctx.stroke();

  drawWarnings(ctx, view);
}

export function drawWarnings(ctx, view) {
  const { width, height, plane, time } = view;
  const warnings = [];
  if (plane.stallWarning) warnings.push(['STALL — NOSE DOWN · ADD POWER', '#ff5e4d']);
  if (plane.fuel <= 0.01 && !plane.onGround) warnings.push(['FUEL EXHAUSTED — GLIDE TO A STRIP', '#ff5e4d']);
  else if (plane.fuel < 15) warnings.push(['LOW FUEL', AMBER]);
  if (plane.damage > 55) warnings.push(['AIRFRAME DAMAGE CRITICAL', '#ff8a5e']);
  if (!plane.onGround && plane.gear < 0.5 && plane.pos.y < 130 && plane.speedKnots < 105) {
    warnings.push(['GEAR UP — PRESS G BEFORE LANDING', AMBER]);
  }
  warnings.slice(0, 2).forEach(([text, color], i) => {
    const blink = 0.72 + 0.28 * Math.sin(time * 7);
    ctx.globalAlpha = blink;
    panel(ctx, width / 2 - 230, height - 196 + i * 42, 460, 36);
    label(ctx, `⚠ ${text}`, width / 2, height - 178 + i * 42, 17, color, 'center');
    ctx.globalAlpha = 1;
  });
}

// Round steam-gauge for the cockpit panel.
function drawGauge(ctx, cx, cy, r, title, valueText, frac, color) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#101c2c'; ctx.fill();
  ctx.strokeStyle = 'rgba(150,220,255,0.7)'; ctx.lineWidth = 2.4; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i >= 8 ? '#ff8a7a' : 'rgba(220,240,255,0.9)';
    ctx.lineWidth = i % 5 === 0 ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
    ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
    ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * r * 0.18, cy - Math.sin(na) * r * 0.18);
  ctx.lineTo(cx + Math.cos(na) * (r - 13), cy + Math.sin(na) * (r - 13));
  ctx.stroke();
  ctx.fillStyle = '#eaf6ff';
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
  label(ctx, title, cx, cy + r * 0.52, 11, CYAN, 'center');
  bigNumber(ctx, valueText, cx, cy + r * 0.30, 19, INK);
}

// Cockpit dashboard: glareshield, six lit gauges, yoke and windshield frame.
export function drawCockpitPanel(ctx, view) {
  const { width, height, plane, readings } = view;
  // Windshield pillars.
  ctx.fillStyle = 'rgba(16,20,30,0.96)';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(120, 0); ctx.lineTo(240, height * 0.62); ctx.lineTo(0, height * 0.78);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(width, 0); ctx.lineTo(width - 120, 0); ctx.lineTo(width - 240, height * 0.62); ctx.lineTo(width, height * 0.78);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, width, 34);
  label(ctx, 'GARUDA MERIDIAN · GM-207 “SENJA”', width / 2, 18, 14, 'rgba(220,238,255,0.85)', 'center');

  // Main panel slab.
  const panelY = height - 238;
  const grad = ctx.createLinearGradient(0, panelY, 0, height);
  grad.addColorStop(0, '#2a3448'); grad.addColorStop(0.12, '#1c2436'); grad.addColorStop(1, '#111827');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(60, height); ctx.lineTo(150, panelY + 26);
  ctx.quadraticCurveTo(width / 2, panelY - 34, width - 150, panelY + 26);
  ctx.lineTo(width - 60, height); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,90,0.5)'; ctx.lineWidth = 2; ctx.stroke();

  // Six-pack: attitude centre, gauges around it.
  drawAttitudeIndicator(ctx, width / 2, panelY + 104, 74, plane.pitch, plane.roll);
  drawGauge(ctx, width / 2 - 238, panelY + 100, 62, 'AIRSPEED KT', String(readings.speedKnots),
    readings.speedKnots / 220, CYAN);
  drawGauge(ctx, width / 2 + 238, panelY + 100, 62, 'ALTITUDE FT', String(readings.altitudeFt),
    (readings.altitudeFt % 1000) / 1000, '#8dffb0');
  drawGauge(ctx, width / 2 - 392, panelY + 104, 52, 'HEADING', `${String(readings.heading).padStart(3, '0')}°`,
    readings.heading / 360, AMBER);
  drawGauge(ctx, width / 2 + 392, panelY + 104, 52, 'FUEL %', String(Math.round(readings.fuelPct)),
    readings.fuelPct / 100, readings.fuelPct < 18 ? '#ff5e4d' : CYAN);
  drawGauge(ctx, width / 2 - 238, panelY + 186, 40, 'THROTTLE', `${readings.throttlePct}%`,
    readings.throttlePct / 100, AMBER);
  drawGauge(ctx, width / 2 + 238, panelY + 186, 40, 'V/S FPM', String(readings.verticalFpm),
    0.5 + clamp(readings.verticalFpm, -2000, 2000) / 4000, INK);

  // Annunciator lights.
  const lamps = [
    ['GEAR', plane.gear > 0.9 ? '#57ff8a' : '#3a4658'],
    ['STALL', plane.stallWarning ? '#ff5e4d' : '#3a4658'],
    ['FUEL', plane.fuel < 15 ? '#ffb84d' : '#3a4658'],
    ['DMG', plane.damage > 40 ? '#ff8a5e' : '#3a4658'],
  ];
  lamps.forEach(([text, color], i) => {
    const x = width / 2 - 132 + i * 88, y = panelY + 200;
    ctx.beginPath(); ctx.roundRect(x - 38, y - 15, 76, 30, 7);
    ctx.fillStyle = 'rgba(8,14,24,0.9)'; ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke();
    label(ctx, text, x, y, 13, color, 'center');
  });

  // Yoke, turning with roll.
  ctx.save();
  ctx.translate(width / 2 - 330, height - 36);
  ctx.rotate(clamp(plane.roll, -60, 60) * Math.PI / 180 * 0.7);
  ctx.strokeStyle = '#0c1018'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 26, 64, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
  ctx.strokeStyle = '#39445c'; ctx.lineWidth = 11;
  ctx.beginPath(); ctx.arc(0, 26, 64, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
  ctx.fillStyle = '#c81f30';
  ctx.beginPath(); ctx.arc(0, -38, 13, 0, Math.PI * 2); ctx.fill();
  label(ctx, 'GM', 0, -38, 11, '#ffffff', 'center');
  ctx.restore();
}
