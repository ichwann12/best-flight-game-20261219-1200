// aircraft.js — the Garuda Meridian twin-prop courier, built from low-poly
// parts: ring-section fuselage, tapered wing, engine nacelles, spinning
// propellers, tail feathers, landing gear and navigation lights.
// Local axes: +x right wing, +y up, +z toward the nose. Units are metres.
import { vec, attitudeBasis, shadeColor, faceNormal } from './render3d.js';

const LIVERY = {
  white: [250, 248, 244],
  red: [206, 32, 44],
  deepRed: [158, 22, 34],
  belly: [222, 226, 232],
  glass: [26, 44, 66],
  dark: [38, 40, 48],
  tyre: [24, 24, 28],
  steel: [150, 158, 168],
};

// Fuselage stations: [forward, radius, centreHeight]
const FUSELAGE_STATIONS = [
  [-8.2, 0.32, 0.55], [-7.0, 0.78, 0.42], [-5.0, 1.18, 0.26],
  [-2.5, 1.42, 0.12], [0.5, 1.52, 0.05], [3.0, 1.50, 0.05],
  [5.0, 1.34, 0.10], [6.4, 1.05, 0.05], [7.4, 0.62, -0.05], [8.0, 0.16, -0.12],
];

function localToWorld(plane, basis, p) {
  return {
    x: plane.pos.x + basis.right.x * p[0] + basis.up.x * p[1] + basis.forward.x * p[2],
    y: plane.pos.y + basis.right.y * p[0] + basis.up.y * p[1] + basis.forward.y * p[2],
    z: plane.pos.z + basis.right.z * p[0] + basis.up.z * p[1] + basis.forward.z * p[2],
  };
}

class PartBuilder {
  constructor(queue, plane, basis) { this.queue = queue; this.plane = plane; this.basis = basis; }
  face(points, color, opts = {}) {
    const world = points.map((p) => localToWorld(this.plane, this.basis, p));
    const normal = faceNormal(world);
    const lit = shadeColor(color, normal, opts.ambient ?? 0.46);
    this.queue.poly(world, lit, opts);
  }
  // Axis-aligned box in local space, optionally tapered toward +z.
  box(cx, cy, cz, sx, sy, sz, color, taper = 1) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const f = taper, b = 1;
    const v = [
      [cx - hx * b, cy - hy * b, cz - hz], [cx + hx * b, cy - hy * b, cz - hz],
      [cx + hx * b, cy + hy * b, cz - hz], [cx - hx * b, cy + hy * b, cz - hz],
      [cx - hx * f, cy - hy * f, cz + hz], [cx + hx * f, cy - hy * f, cz + hz],
      [cx + hx * f, cy + hy * f, cz + hz], [cx - hx * f, cy + hy * f, cz + hz],
    ];
    const faces = [
      [0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7],
      [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0],
    ];
    for (const fIdx of faces) this.face(fIdx.map((i) => v[i]), color);
  }
  // Cylinder along the forward axis (engine nacelle, spinner).
  tubeZ(cx, cy, z0, z1, r0, r1, color, sides = 10) {
    for (let s = 0; s < sides; s++) {
      const a0 = (s / sides) * Math.PI * 2, a1 = ((s + 1) / sides) * Math.PI * 2;
      this.face([
        [cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0, z0],
        [cx + Math.cos(a1) * r0, cy + Math.sin(a1) * r0, z0],
        [cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1, z1],
        [cx + Math.cos(a0) * r1, cy + Math.sin(a0) * r1, z1],
      ], color);
    }
  }
}

function buildFuselage(parts) {
  const sides = 12;
  for (let i = 0; i < FUSELAGE_STATIONS.length - 1; i++) {
    const [z0, r0, c0] = FUSELAGE_STATIONS[i];
    const [z1, r1, c1] = FUSELAGE_STATIONS[i + 1];
    for (let s = 0; s < sides; s++) {
      const a0 = (s / sides) * Math.PI * 2, a1 = ((s + 1) / sides) * Math.PI * 2;
      const ringPoint = (z, r, c, a) => [
        Math.cos(a) * r * 0.94,
        c + Math.sin(a) * r - (Math.sin(a) < 0 ? r * 0.12 : 0),
        z,
      ];
      const midSin = Math.sin((a0 + a1) / 2);
      // Livery: white crown, red cheatline through the windows, pale belly.
      let color = LIVERY.white;
      if (midSin < -0.42) color = LIVERY.belly;
      else if (midSin < 0.18 && z0 > -6.4) color = LIVERY.red;
      // Cockpit glazing wraps the upper nose.
      if (z0 >= 5.0 && midSin > 0.25) color = LIVERY.glass;
      parts.face([
        ringPoint(z0, r0, c0, a0), ringPoint(z0, r0, c0, a1),
        ringPoint(z1, r1, c1, a1), ringPoint(z1, r1, c1, a0),
      ], color);
    }
  }
  // Cabin window dots along the cheatline.
  for (const sideSign of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const z = 3.6 - k * 1.35;
      parts.box(sideSign * 1.42, 0.52, z, 0.1, 0.42, 0.62, LIVERY.glass);
    }
  }
  // Cargo door outline on the rear fuselage (it is a courier, after all).
  parts.box(1.18, 0.1, -4.6, 0.08, 1.5, 1.9, LIVERY.deepRed);
}

function buildWing(parts) {
  // High wing with dihedral: two tapered panels meeting over the cabin.
  for (const sideSign of [-1, 1]) {
    const root = sideSign * 0.8, tip = sideSign * 10.2;
    const rootY = 1.62, tipY = 2.35;
    const chordRoot = 3.1, chordTip = 1.9, thick = 0.34;
    const panel = (yOff, color) => parts.face([
      [root, rootY + yOff, 1.9], [tip, tipY + yOff, 1.35],
      [tip, tipY + yOff, 1.35 - chordTip], [root, rootY + yOff, 1.9 - chordRoot],
    ], color);
    panel(thick / 2, LIVERY.white);       // upper surface
    panel(-thick / 2, LIVERY.belly);      // lower surface
    // Leading and trailing edges.
    parts.face([
      [root, rootY - thick / 2, 1.9], [tip, tipY - thick / 2, 1.35],
      [tip, tipY + thick / 2, 1.35], [root, rootY + thick / 2, 1.9],
    ], LIVERY.red);
    parts.face([
      [root, rootY - thick / 2, 1.9 - chordRoot], [tip, tipY - thick / 2, 1.35 - chordTip],
      [tip, tipY + thick / 2, 1.35 - chordTip], [root, rootY + thick / 2, 1.9 - chordRoot],
    ], LIVERY.steel);
    // Red wingtip cap.
    parts.box(tip - sideSign * 0.45, tipY, 0.42, 0.95, thick + 0.04, chordTip, LIVERY.red);
  }
  // Centre-section fairing over the cabin roof.
  parts.box(0, 1.72, 0.35, 2.2, 0.5, 3.2, LIVERY.white, 0.92);
}

function buildTail(parts) {
  // Horizontal stabiliser.
  for (const sideSign of [-1, 1]) {
    parts.face([
      [sideSign * 0.3, 0.95, -6.6], [sideSign * 4.1, 1.25, -6.9],
      [sideSign * 4.1, 1.25, -8.3], [sideSign * 0.3, 0.95, -8.5],
    ], LIVERY.white);
    parts.box(sideSign * 3.85, 1.25, -7.6, 0.55, 0.16, 1.4, LIVERY.red);
  }
  // Swept fin in courier red with a white meridian stripe.
  for (const sideSign of [-1, 1]) {
    const x = sideSign * 0.14;
    parts.face([
      [x, 0.8, -5.4], [x, 4.35, -7.1], [x, 4.35, -8.35], [x, 0.95, -8.6],
    ], LIVERY.red);
    parts.face([
      [x + sideSign * 0.02, 2.5, -6.55], [x + sideSign * 0.02, 3.15, -6.85],
      [x + sideSign * 0.02, 3.15, -8.2], [x + sideSign * 0.02, 2.5, -8.35],
    ], LIVERY.white);
  }
  parts.box(0, 4.42, -7.7, 0.3, 0.18, 1.35, LIVERY.deepRed);
}

function buildEngine(parts, queue, plane, basis, sideSign, propAngle, throttle) {
  const cx = sideSign * 4.35, cy = 1.28;
  parts.tubeZ(cx, cy, -0.7, 2.5, 0.62, 0.74, LIVERY.white);
  parts.tubeZ(cx, cy, 2.5, 3.15, 0.74, 0.66, LIVERY.red);
  parts.tubeZ(cx, cy, 3.15, 3.62, 0.30, 0.05, LIVERY.dark); // spinner
  // Exhaust stub under the nacelle.
  parts.box(cx + sideSign * 0.5, cy - 0.62, 1.4, 0.22, 0.22, 1.1, LIVERY.dark);
  // Propeller: three blades inside a translucent blur disc.
  const hub = localToWorld(plane, basis, [cx, cy, 3.45]);
  const blurAlpha = 0.10 + throttle * 0.16;
  queue.billboard(hub, 2.05, `rgba(230,235,245,${blurAlpha})`);
  for (let b = 0; b < 3; b++) {
    const a = propAngle + (b / 3) * Math.PI * 2;
    const dx = Math.cos(a), dy = Math.sin(a);
    const px = -dy * 0.16, py = dx * 0.16;
    parts.face([
      [cx + px, cy + py, 3.42],
      [cx - px, cy - py, 3.42],
      [cx + dx * 2.0 - px * 0.5, cy + dy * 2.0 - py * 0.5, 3.42],
      [cx + dx * 2.0 + px * 0.5, cy + dy * 2.0 + py * 0.5, 3.42],
    ], LIVERY.dark, { alpha: 0.88 });
    // Yellow blade tips.
    parts.face([
      [cx + dx * 1.72 + px * 0.6, cy + dy * 1.72 + py * 0.6, 3.43],
      [cx + dx * 1.72 - px * 0.6, cy + dy * 1.72 - py * 0.6, 3.43],
      [cx + dx * 2.0 - px * 0.5, cy + dy * 2.0 - py * 0.5, 3.43],
      [cx + dx * 2.0 + px * 0.5, cy + dy * 2.0 + py * 0.5, 3.43],
    ], [246, 196, 52]);
  }
}

function buildGear(parts, gearDown) {
  if (gearDown < 0.05) return;
  const drop = gearDown;
  // Nose leg.
  parts.box(0, -1.15 - drop * 0.75, 5.6, 0.18, 1.5 * drop + 0.2, 0.18, LIVERY.steel);
  parts.box(0, -1.95 * drop - 0.35, 5.6, 0.34, 0.72, 0.72, LIVERY.tyre);
  // Main legs under the nacelles.
  for (const sideSign of [-1, 1]) {
    parts.box(sideSign * 4.35, -0.1 - drop * 0.8, 0.4, 0.2, 1.7 * drop + 0.2, 0.2, LIVERY.steel);
    parts.box(sideSign * 4.35, -1.05 - drop * 1.05, 0.4, 0.42, 0.95, 0.95, LIVERY.tyre);
    parts.box(sideSign * 4.35, -1.05 - drop * 1.05, 0.4, 0.46, 0.4, 0.4, LIVERY.steel);
  }
}

function buildLights(queue, plane, basis, time) {
  const port = localToWorld(plane, basis, [-10.25, 2.35, 0.5]);
  const starboard = localToWorld(plane, basis, [10.25, 2.35, 0.5]);
  const tail = localToWorld(plane, basis, [0, 4.5, -7.7]);
  queue.billboard(port, 0.55, 'rgba(255,60,60,0.98)');
  queue.billboard(starboard, 0.55, 'rgba(60,255,140,0.98)');
  const strobe = (time % 1.1) < 0.07;
  queue.billboard(tail, strobe ? 1.5 : 0.5,
    strobe ? 'rgba(255,255,255,1)' : 'rgba(255,90,80,0.9)');
  // Landing light beam cone from the left wing root.
  const lamp = localToWorld(plane, basis, [-1.6, 1.3, 2.0]);
  queue.billboard(lamp, 0.8, 'rgba(255,246,210,0.98)');
}

// Draw the whole aircraft. plane: {pos, heading, pitch, roll, throttle, gear}
export function drawAircraft(queue, plane, time) {
  const basis = attitudeBasis(plane.heading, plane.pitch, plane.roll);
  const parts = new PartBuilder(queue, plane, basis);
  const propAngle = time * (14 + plane.throttle * 46);
  buildFuselage(parts);
  buildWing(parts);
  buildTail(parts);
  buildEngine(parts, queue, plane, basis, -1, propAngle, plane.throttle);
  buildEngine(parts, queue, plane, basis, 1, -propAngle * 1.03, plane.throttle);
  buildGear(parts, plane.gear ?? 0);
  buildLights(queue, plane, basis, time);
  return basis;
}

// World position of a point on the airframe (camera anchor, exhaust, etc).
export function aircraftPoint(plane, local) {
  const basis = attitudeBasis(plane.heading, plane.pitch, plane.roll);
  return localToWorld(plane, basis, local);
}
export { vec };
