// missions.js — courier sorties: ordered golden rings between islands,
// a destination strip to land on, wind, fuel budget and scoring.
import { clamp, vec, attitudeBasis, angleDeltaDeg } from './render3d.js';
import { RUNWAYS } from './terrain.js';

// Each sortie: take off, thread every ring in order, land at the destination.
export const MISSIONS = [
  {
    id: 'seroia-mail',
    title: 'Sortie 1 · Seroja Mail Run',
    briefing: 'Carry the evening mail north-east to Port Seroja. Thread the golden rings over Karang Kecil and land on strip 09 before the light goes.',
    startRunway: 'home', destRunway: 'port',
    fuel: 100, wind: { dir: 300, knots: 6 },
    rings: [
      { x: 520, y: 210, z: -620, heading: 42 },
      { x: 1250, y: 250, z: -1080, heading: 55 },
      { x: 1980, y: 215, z: -1480, heading: 62 },
      { x: 2520, y: 175, z: -1820, heading: 78 },
    ],
    parSeconds: 150,
  },
  {
    id: 'volcano-post',
    title: 'Sortie 2 · Volcano Post',
    briefing: 'Medicine for the crater-watch station. Skirt Gunung Api Biru, mind the ash and the crosswind, then bring her home to Meridian Strip.',
    startRunway: 'home', destRunway: 'home',
    fuel: 88, wind: { dir: 250, knots: 14 },
    rings: [
      { x: -820, y: 260, z: -760, heading: 318 },
      { x: -1620, y: 360, z: -1760, heading: 322 },
      { x: -2260, y: 520, z: -2760, heading: 335 },
      { x: -1760, y: 430, z: -3560, heading: 78 },
      { x: -820, y: 300, z: -2380, heading: 128 },
      { x: -260, y: 200, z: -980, heading: 162 },
    ],
    parSeconds: 240,
  },
  {
    id: 'terrace-harvest',
    title: 'Sortie 3 · Terrace Harvest',
    briefing: 'Seed rice for Terrace Isle at last light. Low rings over the paddies, a gusty final, and just enough fuel if you fly her gently.',
    startRunway: 'port', destRunway: 'terrace',
    fuel: 76, wind: { dir: 120, knots: 18 },
    rings: [
      { x: 3320, y: 200, z: -1050, heading: 148 },
      { x: 3050, y: 170, z: 60, heading: 172 },
      { x: 2520, y: 190, z: 1080, heading: 198 },
      { x: 2120, y: 165, z: 1780, heading: 186 },
    ],
    parSeconds: 210,
  },
];

export const RING_RADIUS = 46;

export function runwayById(id) {
  return RUNWAYS.find((r) => r.id === id) ?? RUNWAYS[0];
}

// The current objective for HUD and guidance: next ring, or the destination.
export function currentObjective(mission, ringIndex) {
  if (ringIndex < mission.rings.length) {
    const ring = mission.rings[ringIndex];
    return {
      kind: 'ring', pos: { x: ring.x, y: ring.y, z: ring.z },
      label: `RING ${ringIndex + 1} / ${mission.rings.length}`,
    };
  }
  const rw = runwayById(mission.destRunway);
  return {
    kind: 'runway', pos: { x: rw.x, y: rw.elev + 30, z: rw.z },
    label: `LAND · ${rw.name.toUpperCase()}`,
  };
}

// Has the aircraft crossed the ring disc since last frame?
export function ringPassed(prevPos, pos, ring) {
  const basis = attitudeBasis(ring.heading, 0, 0);
  const centre = { x: ring.x, y: ring.y, z: ring.z };
  const dPrev = vec.dot(vec.sub(prevPos, centre), basis.forward);
  const dNow = vec.dot(vec.sub(pos, centre), basis.forward);
  if (!((dPrev < 0 && dNow >= 0) || (dPrev > 0 && dNow <= 0))) return false;
  const t = Math.abs(dPrev) / (Math.abs(dPrev) + Math.abs(dNow) || 1);
  const cross = {
    x: prevPos.x + (pos.x - prevPos.x) * t,
    y: prevPos.y + (pos.y - prevPos.y) * t,
    z: prevPos.z + (pos.z - prevPos.z) * t,
  };
  return vec.dist(cross, centre) < RING_RADIUS;
}

// Score the sortie: rings, time against par, fuel left, landing quality.
export function scoreSortie(mission, result) {
  const ringPoints = result.rings * 400;
  const timePoints = Math.max(0, Math.round((mission.parSeconds - result.seconds) * 4));
  const fuelPoints = Math.round(result.fuelLeft * 6);
  const landingPoints = Math.round(result.landingQuality * 600);
  return {
    ringPoints, timePoints, fuelPoints, landingPoints,
    total: ringPoints + timePoints + fuelPoints + landingPoints,
  };
}

function ringPoint(ring, angle, radius) {
  const basis = attitudeBasis(ring.heading, 0, 0);
  const local = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, z: 0 };
  return {
    x: ring.x + basis.right.x * local.x + basis.up.x * local.y,
    y: ring.y + basis.right.y * local.x + basis.up.y * local.y,
    z: ring.z + basis.right.z * local.x + basis.up.z * local.y,
  };
}

// Golden torus rings: the active one blazes with a beacon pillar and chevrons,
// upcoming rings glow softly, cleared rings fade to green ghosts.
export function drawRings(queue, camera, mission, ringIndex, time) {
  mission.rings.forEach((ring, idx) => {
    const centre = { x: ring.x, y: ring.y, z: ring.z };
    const dist = vec.dist(centre, camera.pos);
    if (dist > 6500) return;
    const active = idx === ringIndex;
    const cleared = idx < ringIndex;
    const pulse = active ? 1 + Math.sin(time * 4) * 0.05 : 1;
    const radius = RING_RADIUS * pulse;
    const segs = 28, tube = active ? 3.4 : 2.2;
    const base = cleared ? [90, 220, 150] : active ? [255, 196, 64] : [255, 170, 90];
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2, a1 = ((s + 1) / segs) * Math.PI * 2;
      // Checker banding around the torus so rotation and size read at range.
      const band = s % 2 === 0 ? 1 : 0.72;
      const col = base.map((c) => Math.round(c * band));
      const quad = [
        ringPoint(ring, a0, radius - tube), ringPoint(ring, a1, radius - tube),
        ringPoint(ring, a1, radius + tube), ringPoint(ring, a0, radius + tube),
      ];
      queue.poly(quad, `rgba(${col[0]},${col[1]},${col[2]},${cleared ? 0.35 : 0.97})`);
      // Inner glow rim.
      const inner = [
        ringPoint(ring, a0, radius - tube * 2.1), ringPoint(ring, a1, radius - tube * 2.1),
        ringPoint(ring, a1, radius - tube), ringPoint(ring, a0, radius - tube),
      ];
      queue.poly(inner, `rgba(255,232,160,${active ? 0.5 : 0.18})`);
    }
    if (active) {
      // Beacon pillar of light so the next ring is findable across the sea.
      const top = { x: ring.x, y: ring.y + 900, z: ring.z };
      const bot = { x: ring.x, y: 0, z: ring.z };
      for (const [ox, oz] of [[-5, 0], [5, 0], [0, -5], [0, 5]]) {
        queue.poly([
          { x: bot.x + ox, y: bot.y, z: bot.z + oz },
          { x: top.x + ox, y: top.y, z: top.z + oz },
          { x: top.x - ox, y: top.y, z: top.z - oz },
          { x: bot.x - ox, y: bot.y, z: bot.z - oz },
        ], 'rgba(255,205,90,0.08)');
      }
      queue.billboard(centre, 60, 'rgba(255,214,110,0.20)');
      // Animated chevrons orbiting the rim.
      for (let k = 0; k < 4; k++) {
        const a = time * 1.6 + k * Math.PI / 2;
        queue.billboard(ringPoint(ring, a, radius + 9), 5.5, 'rgba(255,244,200,0.98)');
      }
      // Floating number tag is drawn by the HUD; here a centre sparkle.
      queue.billboard(centre, 7 + Math.sin(time * 5) * 2, 'rgba(255,250,225,0.9)');
    }
  });
}

// Bearing/distance helper for the objective readout.
export function objectiveReadout(planePos, planeHeading, objective) {
  const dx = objective.pos.x - planePos.x;
  const dz = objective.pos.z - planePos.z;
  const dist = Math.hypot(dx, dz, objective.pos.y - planePos.y);
  const bearing = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
  return { dist, bearing, turn: angleDeltaDeg(planeHeading, bearing) };
}

export { clamp };
