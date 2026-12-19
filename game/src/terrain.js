// terrain.js — the archipelago: island heightfield, sea, runways, port town,
// lighthouse, rice terraces and palm forest, all drawn as shaded polygons.
import { clamp, lerp, hash2, smoothNoise, vec, shadeColor, hazeColor, rgbCss, faceNormal } from './render3d.js';

// Island table: centre, radius, peak height. The volcano is its own cone.
export const ISLANDS = [
  { name: 'Meridian Home', x: 0, z: 0, r: 1050, h: 74 },
  { name: 'Port Seroja', x: 2750, z: -1950, r: 950, h: 88 },
  { name: 'Terrace Isle', x: 1950, z: 2350, r: 900, h: 120 },
  { name: 'Karang Kecil', x: 1250, z: -950, r: 420, h: 46 },
  { name: 'Pulau Burung', x: -1550, z: -1250, r: 520, h: 58 },
  { name: 'Atol Senja', x: -1900, z: 1450, r: 640, h: 34 },
  { name: 'Batu Layar', x: 3900, z: 350, r: 560, h: 66 },
  { name: 'Gili Angin', x: -350, z: -2900, r: 470, h: 52 },
];
export const VOLCANO = { name: 'Gunung Api Biru', x: -2550, z: -3350, r: 1350, h: 560 };

export const RUNWAYS = [
  { id: 'home', name: 'Meridian Strip 36', x: 0, z: 0, heading: 0, length: 880, width: 46, elev: 9 },
  { id: 'port', name: 'Port Seroja 09', x: 2750, z: -1950, heading: 90, length: 820, width: 44, elev: 10 },
  { id: 'terrace', name: 'Terrace Isle 18', x: 1950, z: 2350, heading: 180, length: 760, width: 42, elev: 11 },
];

function islandHeight(isl, x, z) {
  const d = Math.hypot(x - isl.x, z - isl.z) / isl.r;
  if (d >= 1.25) return 0;
  const dome = Math.max(0, 1 - d * d);
  const ridge = 0.72 + 0.28 * smoothNoise(x * 0.0016 + isl.x, z * 0.0016 + isl.z);
  return isl.h * Math.pow(dome, 1.35) * ridge;
}

function volcanoHeight(x, z) {
  const d = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  const t = clamp(1 - d / VOLCANO.r, 0, 1);
  let h = VOLCANO.h * Math.pow(t, 1.7);
  if (d < 150) h -= (150 - d) * 0.55; // crater bowl
  h += 26 * smoothNoise(x * 0.004, z * 0.004) * t; // lava-flow ribs
  return Math.max(0, h);
}

// Flatten the ground under each runway so strips sit on a level bench.
function runwayBench(x, z) {
  for (const rw of RUNWAYS) {
    const dx = x - rw.x, dz = z - rw.z;
    const along = rw.heading === 0 || rw.heading === 180 ? -dz : dx;
    const across = rw.heading === 0 || rw.heading === 180 ? dx : dz;
    const la = Math.abs(along) / (rw.length / 2 + 260);
    const lb = Math.abs(across) / (rw.width / 2 + 300);
    const m = Math.max(la, lb);
    if (m < 1) return { elev: rw.elev - 1.5, blend: clamp((1 - m) * 2.2, 0, 1) };
  }
  return null;
}

export function terrainHeight(x, z) {
  let h = -14; // sea floor
  for (const isl of ISLANDS) h = Math.max(h, islandHeight(isl, x, z) - 6);
  h = Math.max(h, volcanoHeight(x, z) - 6);
  if (h > 2) h += 7 * smoothNoise(x * 0.006, z * 0.006) * clamp(h / 60, 0, 1);
  const bench = runwayBench(x, z);
  if (bench) h = lerp(h, bench.elev, bench.blend);
  return h;
}
export const groundHeight = (x, z) => Math.max(0, terrainHeight(x, z));

// Biome colour for a terrain facet, before sun shading and haze.
function biomeColor(x, z, h, slope) {
  if (h < 1.2) { // lagoon shallows to deep channel
    const t = clamp((1.2 - h) / 15, 0, 1);
    return [lerp(64, 16, t), lerp(196, 110, t), lerp(196, 158, t)];
  }
  if (h < 5) return [238, 214, 160]; // sand ring
  const volcDist = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  if (volcDist < 210 && h > 330) return [74, 62, 66]; // crater rock
  if (volcDist < VOLCANO.r && h > 240) return [96, 84, 78]; // ash slopes
  if (slope > 0.62) return [112, 96, 84]; // cliff
  // Rice terraces: contour bands on the Terrace Isle slopes.
  const terrDist = Math.hypot(x - 1950, z - 2350);
  if (terrDist < 820 && h > 14 && h < 96) {
    const band = Math.floor(h / 7) % 3;
    if (band === 0) return [168, 214, 92];
    if (band === 1) return [96, 186, 84];
    return [196, 226, 120];
  }
  const n = smoothNoise(x * 0.01, z * 0.01);
  if (h > 130) return [70, 128, 74];
  return [lerp(52, 96, n), lerp(150, 188, n), lerp(70, 92, n)]; // jungle green
}

// Draw the heightfield mesh around the camera into the polygon queue.
export function drawTerrain(queue, camera, time) {
  const step = 95, extent = 2700;
  const cx = Math.round(camera.pos.x / step) * step;
  const cz = Math.round(camera.pos.z / step) * step;
  const n = Math.floor(extent / step);
  // Pre-sample heights once per frame on the snapped grid.
  const heights = [];
  for (let j = -n; j <= n; j++) {
    const row = [];
    for (let i = -n; i <= n; i++) row.push(terrainHeight(cx + i * step, cz + j * step));
    heights.push(row);
  }
  for (let j = -n; j < n; j++) {
    for (let i = -n; i < n; i++) {
      const x0 = cx + i * step, z0 = cz + j * step;
      const h00 = heights[j + n][i + n], h10 = heights[j + n][i + n + 1];
      const h01 = heights[j + n + 1][i + n], h11 = heights[j + n + 1][i + n + 1];
      const midH = (h00 + h10 + h01 + h11) / 4;
      const mx = x0 + step / 2, mz = z0 + step / 2;
      const dist = Math.hypot(mx - camera.pos.x, mz - camera.pos.z);
      if (dist > extent + step) continue;
      // Two triangles per cell so ridges and shorelines read crisply.
      const tris = [
        [{ x: x0, y: Math.max(h00, -2), z: z0 }, { x: x0 + step, y: Math.max(h10, -2), z: z0 }, { x: x0, y: Math.max(h01, -2), z: z0 + step }],
        [{ x: x0 + step, y: Math.max(h10, -2), z: z0 }, { x: x0 + step, y: Math.max(h11, -2), z: z0 + step }, { x: x0, y: Math.max(h01, -2), z: z0 + step }],
      ];
      for (const tri of tris) {
        const normal = faceNormal(tri);
        const slope = 1 - Math.abs(normal.y);
        let base = biomeColor(mx, mz, midH, slope);
        if (midH < 1.2) {
          // Gentle two-tone swell pattern on the water.
          const swell = hash2(Math.floor(mx / step), Math.floor(mz / step));
          if (swell > 0.72) base = [base[0] + 14, base[1] + 16, base[2] + 12];
          const sea = hazeColor(base, dist);
          queue.poly(tri, rgbCss(sea));
        } else {
          const lit = shadeColor(base, normal.y < 0 ? vec.scale(normal, -1) : normal);
          const m = lit.match(/\d+/g).map(Number);
          queue.poly(tri, rgbCss(hazeColor(m, dist)));
        }
      }
    }
  }
}

function runwayCorners(rw, inset = 0) {
  const fwd = { x: Math.sin(rw.heading * Math.PI / 180), z: -Math.cos(rw.heading * Math.PI / 180) };
  const right = { x: -fwd.z, z: fwd.x };
  const hl = rw.length / 2 - inset, hw = rw.width / 2 - inset;
  const c = (a, b) => ({ x: rw.x + fwd.x * a + right.x * b, y: rw.elev, z: rw.z + fwd.z * a + right.z * b });
  return { fwd, right, corners: [c(-hl, -hw), c(-hl, hw), c(hl, hw), c(hl, -hw)], at: c };
}

// Asphalt strip, threshold bars, centreline dashes and edge lights.
export function drawRunways(queue, camera, time, activeId) {
  for (const rw of RUNWAYS) {
    const dist = Math.hypot(rw.x - camera.pos.x, rw.z - camera.pos.z);
    if (dist > 5200) continue;
    const { corners, at } = runwayCorners(rw);
    queue.poly(corners, rgbCss(hazeColor([52, 56, 66], dist)));
    const inner = runwayCorners(rw, 3).corners.map((p) => ({ ...p, y: p.y + 0.15 }));
    queue.poly(inner, rgbCss(hazeColor([66, 70, 82], dist)));
    // Threshold piano keys at both ends.
    for (const endSign of [-1, 1]) {
      for (let k = -2; k <= 2; k++) {
        const a = endSign * (rw.length / 2 - 26);
        const b = k * (rw.width / 5.4);
        const p = at(a, b);
        const q = [
          { x: p.x - 3, y: rw.elev + 0.3, z: p.z - 14 }, { x: p.x + 3, y: rw.elev + 0.3, z: p.z - 14 },
          { x: p.x + 3, y: rw.elev + 0.3, z: p.z + 14 }, { x: p.x - 3, y: rw.elev + 0.3, z: p.z + 14 },
        ];
        queue.poly(q, 'rgba(245,247,250,0.92)');
      }
    }
    // Centreline dashes.
    for (let a = -rw.length / 2 + 70; a < rw.length / 2 - 60; a += 64) {
      const p = at(a, 0), q2 = at(a + 30, 0);
      const side = { x: (q2.z - p.z), z: -(q2.x - p.x) };
      const sl = Math.hypot(side.x, side.z) || 1;
      const sx = side.x / sl * 1.6, sz = side.z / sl * 1.6;
      queue.poly([
        { x: p.x - sx, y: rw.elev + 0.3, z: p.z - sz }, { x: p.x + sx, y: rw.elev + 0.3, z: p.z + sz },
        { x: q2.x + sx, y: rw.elev + 0.3, z: q2.z + sz }, { x: q2.x - sx, y: rw.elev + 0.3, z: q2.z - sz },
      ], 'rgba(250,250,246,0.95)');
    }
    // Edge lights: amber for the active strip, cool white elsewhere.
    const lit = rw.id === activeId;
    for (let a = -rw.length / 2; a <= rw.length / 2; a += 72) {
      for (const sideSign of [-1, 1]) {
        const p = at(a, sideSign * (rw.width / 2 + 3));
        const pulse = 0.75 + 0.25 * Math.sin(time * 3 + a * 0.05);
        queue.billboard({ x: p.x, y: rw.elev + 1.6, z: p.z }, lit ? 2.6 : 1.8,
          lit ? 'rgba(255,190,80,0.95)' : 'rgba(220,235,255,0.8)', { alpha: pulse });
      }
    }
    // Approach strobes ("rabbit") running toward the threshold.
    if (lit) {
      for (let k = 1; k <= 6; k++) {
        const p = at(-rw.length / 2 - k * 55, 0);
        const phase = (time * 2.2 - k * 0.16) % 1;
        queue.billboard({ x: p.x, y: rw.elev + 2, z: p.z }, 3.2,
          'rgba(255,255,240,0.98)', { alpha: phase < 0.18 ? 1 : 0.25 });
      }
    }
  }
}

// Deterministic building layout for the port town and home village.
function townBuildings() {
  const list = [];
  const addTown = (cx, cz, count, spread, seed) => {
    for (let i = 0; i < count; i++) {
      const a = hash2(seed + i, 1) * Math.PI * 2;
      const r = 60 + hash2(seed + i, 2) * spread;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r * 0.8;
      const h = terrainHeight(x, z);
      if (h < 3 || h > 60) continue;
      // Keep approach paths and strips clear of buildings.
      let nearStrip = false;
      for (const rw of RUNWAYS) {
        const along = rw.heading === 0 || rw.heading === 180 ? Math.abs(z - rw.z) : Math.abs(x - rw.x);
        const across = rw.heading === 0 || rw.heading === 180 ? Math.abs(x - rw.x) : Math.abs(z - rw.z);
        if (along < rw.length / 2 + 340 && across < 150) nearStrip = true;
      }
      if (nearStrip) continue;
      list.push({
        x, z, base: h, w: 16 + hash2(seed + i, 3) * 22, d: 16 + hash2(seed + i, 4) * 22,
        hgt: 12 + hash2(seed + i, 5) * 34,
        tone: hash2(seed + i, 6),
      });
    }
  };
  addTown(2750, -2350, 90, 430, 100);   // Port Seroja harbour town
  addTown(340, 420, 44, 330, 400);      // Meridian home village
  addTown(1650, 2050, 36, 300, 700);    // Terrace Isle village
  return list;
}
const BUILDINGS = townBuildings();
const WALL_TONES = [[244, 231, 210], [238, 205, 178], [214, 228, 236], [246, 214, 196], [226, 236, 214]];
const ROOF_TONES = [[178, 72, 52], [150, 58, 46], [96, 110, 128], [186, 96, 58]];

export function drawTown(queue, camera, time) {
  for (const b of BUILDINGS) {
    const dist = Math.hypot(b.x - camera.pos.x, b.z - camera.pos.z);
    if (dist > 3600) continue;
    const hw = b.w / 2, hd = b.d / 2, top = b.base + b.hgt;
    const c = [
      { x: b.x - hw, z: b.z - hd }, { x: b.x + hw, z: b.z - hd },
      { x: b.x + hw, z: b.z + hd }, { x: b.x - hw, z: b.z + hd },
    ];
    const wall = WALL_TONES[Math.floor(b.tone * WALL_TONES.length) % WALL_TONES.length];
    const roof = ROOF_TONES[Math.floor(b.tone * 7) % ROOF_TONES.length];
    for (let s = 0; s < 4; s++) {
      const p = c[s], q = c[(s + 1) % 4];
      const quad = [
        { x: p.x, y: b.base - 2, z: p.z }, { x: q.x, y: b.base - 2, z: q.z },
        { x: q.x, y: top, z: q.z }, { x: p.x, y: top, z: p.z },
      ];
      const lit = shadeColor(wall, faceNormal(quad), 0.5);
      queue.poly(quad, rgbCss(hazeColor(lit.match(/\d+/g).map(Number), dist)));
    }
    // Pitched roof: two slabs meeting at a ridge.
    const ridgeY = top + b.w * 0.22;
    const roofQuad = (p, q) => [
      { x: p.x, y: top, z: p.z }, { x: q.x, y: top, z: q.z },
      { x: q.x, y: ridgeY, z: (c[0].z + c[2].z) / 2 }, { x: p.x, y: ridgeY, z: (c[0].z + c[2].z) / 2 },
    ];
    for (const [p, q] of [[c[0], c[1]], [c[2], c[3]]]) {
      const quad = roofQuad(p, q);
      const lit = shadeColor(roof, faceNormal(quad), 0.5);
      queue.poly(quad, rgbCss(hazeColor(lit.match(/\d+/g).map(Number), dist)));
    }
    // Lit windows at dusk: warm dots on the camera side.
    if (dist < 1500) {
      const rows = Math.max(1, Math.floor(b.hgt / 11));
      for (let rI = 0; rI < rows; rI++) {
        for (let wI = 0; wI < 3; wI++) {
          if (hash2(b.x + wI * 13, b.z + rI * 29) < 0.45) continue;
          const wx = b.x - hw + (wI + 0.5) * (b.w / 3);
          queue.billboard({ x: wx, y: b.base + 6 + rI * 11, z: b.z - hd - 0.6 }, 1.5,
            'rgba(255,205,110,0.95)');
        }
      }
    }
  }
}

// Red-and-white lighthouse on the Karang Kecil reef, with a sweeping beam.
export const LIGHTHOUSE = { x: 1180, z: -1230 };
export function drawLighthouse(queue, camera, time) {
  const base = Math.max(terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z), 2);
  const dist = Math.hypot(LIGHTHOUSE.x - camera.pos.x, LIGHTHOUSE.z - camera.pos.z);
  if (dist > 5200) return;
  const segs = 8, height = 62;
  for (let band = 0; band < 5; band++) {
    const y0 = base + (height / 5) * band, y1 = base + (height / 5) * (band + 1);
    const r0 = 7 - band * 0.7, r1 = 7 - (band + 1) * 0.7;
    const col = band % 2 === 0 ? [214, 48, 49] : [248, 246, 240];
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2, a1 = ((s + 1) / segs) * Math.PI * 2;
      const quad = [
        { x: LIGHTHOUSE.x + Math.cos(a0) * r0, y: y0, z: LIGHTHOUSE.z + Math.sin(a0) * r0 },
        { x: LIGHTHOUSE.x + Math.cos(a1) * r0, y: y0, z: LIGHTHOUSE.z + Math.sin(a1) * r0 },
        { x: LIGHTHOUSE.x + Math.cos(a1) * r1, y: y1, z: LIGHTHOUSE.z + Math.sin(a1) * r1 },
        { x: LIGHTHOUSE.x + Math.cos(a0) * r1, y: y1, z: LIGHTHOUSE.z + Math.sin(a0) * r1 },
      ];
      const lit = shadeColor(col, faceNormal(quad), 0.48);
      queue.poly(quad, rgbCss(hazeColor(lit.match(/\d+/g).map(Number), dist)));
    }
  }
  const lamp = { x: LIGHTHOUSE.x, y: base + height + 4, z: LIGHTHOUSE.z };
  queue.billboard(lamp, 5, 'rgba(255,240,190,0.98)');
  queue.billboard(lamp, 13, 'rgba(255,220,150,0.30)');
  // Rotating beam cone, faked with two translucent triangles.
  const ang = time * 0.55;
  for (const dir of [ang, ang + Math.PI]) {
    const tip = { x: lamp.x + Math.cos(dir) * 620, y: lamp.y - 26, z: lamp.z + Math.sin(dir) * 620 };
    queue.poly([
      { x: lamp.x, y: lamp.y + 3, z: lamp.z },
      { x: lamp.x, y: lamp.y - 3, z: lamp.z },
      tip,
    ], 'rgba(255,238,180,0.16)');
  }
}

// Palm and jungle canopy: instanced cones scattered by hash on green ground.
export function drawForest(queue, camera) {
  const cell = 130, radius = 1500;
  const cx = Math.round(camera.pos.x / cell), cz = Math.round(camera.pos.z / cell);
  const n = Math.floor(radius / cell);
  for (let j = -n; j <= n; j++) {
    for (let i = -n; i <= n; i++) {
      const gx = cx + i, gz = cz + j;
      for (let k = 0; k < 3; k++) {
        const x = gx * cell + hash2(gx * 3 + k, gz) * cell;
        const z = gz * cell + hash2(gx, gz * 3 + k) * cell;
        const h = terrainHeight(x, z);
        if (h < 5 || h > 150) continue;
        const dist = Math.hypot(x - camera.pos.x, z - camera.pos.z);
        if (dist > radius) continue;
        const treeH = 15 + hash2(gx + k, gz - k) * 13;
        const r = 8 + hash2(gx - k, gz + k) * 6;
        const apex = { x, y: h + treeH, z };
        const green = [38 + hash2(gx, gz + k) * 30, 118 + hash2(gx + k, gz) * 44, 58];
        for (let s = 0; s < 5; s++) {
          const a0 = (s / 5) * Math.PI * 2 + hash2(gx, gz) * 3;
          const a1 = ((s + 1) / 5) * Math.PI * 2 + hash2(gx, gz) * 3;
          const tri = [
            { x: x + Math.cos(a0) * r, y: h + 2, z: z + Math.sin(a0) * r },
            { x: x + Math.cos(a1) * r, y: h + 2, z: z + Math.sin(a1) * r },
            apex,
          ];
          const lit = shadeColor(green, faceNormal(tri), 0.46);
          queue.poly(tri, rgbCss(hazeColor(lit.match(/\d+/g).map(Number), dist)));
        }
      }
    }
  }
}

// Volcano smoke plume: rising puffs drifting east, plus crater glow.
export function drawVolcanoSmoke(queue, camera, time) {
  const craterY = terrainHeight(VOLCANO.x, VOLCANO.z);
  const dist = Math.hypot(VOLCANO.x - camera.pos.x, VOLCANO.z - camera.pos.z);
  if (dist > 8000) return;
  queue.billboard({ x: VOLCANO.x, y: craterY + 6, z: VOLCANO.z }, 34, 'rgba(255,110,50,0.55)');
  for (let i = 0; i < 16; i++) {
    const phase = (time * 0.045 + i / 16) % 1;
    const x = VOLCANO.x + phase * 520 + Math.sin(phase * 9 + i) * 26;
    const y = craterY + 30 + phase * 330;
    const z = VOLCANO.z + phase * 120;
    const r = 42 + phase * 130;
    const grey = Math.round(lerp(120, 238, phase));
    queue.billboard({ x, y, z }, r, `rgba(${grey},${grey - 6},${grey + 4},${0.34 * (1 - phase) + 0.08})`,
      { squashY: 0.62 });
  }
}
