// sky.js — golden-hour sky: gradient dome, low sun with glow, drifting
// cumulus puffs, distant island silhouettes and evening birds.
import { clamp, hash2, SUN_DIR } from './render3d.js';

// Paint the sky gradient and sun. Called before the polygon queue flushes.
export function drawSky(ctx, camera, width, height) {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#2c4470');
  grad.addColorStop(0.34, '#5d7cae');
  grad.addColorStop(0.55, '#c98d7e');
  grad.addColorStop(0.68, '#f7b267');
  grad.addColorStop(0.78, '#f9c784');
  grad.addColorStop(1, '#e8906f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Sun disc and halo where the sun direction projects.
  const sun = camera.projectDirection(SUN_DIR);
  if (sun) {
    const halo = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 340);
    halo.addColorStop(0, 'rgba(255,244,200,0.95)');
    halo.addColorStop(0.12, 'rgba(255,214,140,0.55)');
    halo.addColorStop(0.45, 'rgba(255,170,100,0.18)');
    halo.addColorStop(1, 'rgba(255,160,90,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sun.x - 340, sun.y - 340, 680, 680);
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,226,160,0.85)';
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, 40, 0, Math.PI * 2);
    ctx.fill();
  }

  // First stars in the deep blue overhead.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 70; i++) {
    const x = hash2(i, 77) * width;
    const y = hash2(i, 78) * height * 0.30;
    const tw = 0.35 + 0.65 * hash2(i, 79);
    ctx.globalAlpha = tw * clamp(1 - y / (height * 0.32), 0, 1);
    ctx.fillRect(x, y, 1.8, 1.8);
  }
  ctx.globalAlpha = 1;

  // Far sea band below the horizon line, so the mesh edge never shows sky.
  const horizon = camera.projectDirection({ x: camera.basis.forward.x, y: 0, z: camera.basis.forward.z });
  const hy = horizon ? clamp(horizon.y, height * 0.3, height) : height * 0.62;
  const seaGrad = ctx.createLinearGradient(0, hy, 0, height);
  seaGrad.addColorStop(0, '#e8a878');
  seaGrad.addColorStop(0.25, '#5fa8a0');
  seaGrad.addColorStop(1, '#1d6f7e');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, hy, width, height - hy);
}

// Cumulus field: fixed puffs on a wide ring, drifting slowly east.
const CLOUDS = [];
for (let i = 0; i < 46; i++) {
  const a = hash2(i, 201) * Math.PI * 2;
  const r = 1500 + hash2(i, 202) * 4200;
  CLOUDS.push({
    x: Math.cos(a) * r, z: Math.sin(a) * r,
    y: 430 + hash2(i, 203) * 340,
    size: 130 + hash2(i, 204) * 260,
    seed: i,
  });
}

export function drawClouds(queue, camera, time) {
  for (const cloud of CLOUDS) {
    const cx = cloud.x + ((time * 7 + cloud.seed * 900) % 9000) - 4500 + camera.pos.x * 0.12;
    const cz = cloud.z + camera.pos.z * 0.12;
    const dist = Math.hypot(cx - camera.pos.x, cz - camera.pos.z);
    if (dist > 6800) continue;
    const puffs = 6;
    for (let p = 0; p < puffs; p++) {
      const ox = (hash2(cloud.seed, p) - 0.5) * cloud.size * 1.7;
      const oy = (hash2(cloud.seed, p + 40) - 0.5) * cloud.size * 0.34;
      const oz = (hash2(cloud.seed, p + 80) - 0.5) * cloud.size * 0.7;
      const r = cloud.size * (0.34 + hash2(cloud.seed, p + 120) * 0.3);
      // Lit tops stay cream, bases shade rose-grey: two stacked billboards.
      queue.billboard({ x: cx + ox, y: cloud.y + oy - r * 0.18, z: cz + oz }, r,
        'rgba(196,150,150,0.42)', { squashY: 0.52 });
      queue.billboard({ x: cx + ox, y: cloud.y + oy + r * 0.22, z: cz + oz }, r * 0.92,
        'rgba(255,238,220,0.66)', { squashY: 0.55 });
    }
  }
}

// A loose flock of frigate birds circling the lighthouse thermals.
export function drawBirds(ctx, camera, time) {
  ctx.strokeStyle = 'rgba(30,34,52,0.85)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    const a = time * 0.11 + i * 0.7;
    const r = 260 + (i % 3) * 90;
    const p = camera.project({
      x: 1180 + Math.cos(a) * r,
      y: 210 + Math.sin(time * 0.4 + i) * 26 + i * 7,
      z: -1230 + Math.sin(a) * r,
    });
    if (!p || p.z > 2600) continue;
    const s = clamp(900 / p.z, 2, 13);
    const flap = Math.sin(time * 7 + i * 1.7) * s * 0.55;
    ctx.beginPath();
    ctx.moveTo(p.x - s, p.y - flap);
    ctx.quadraticCurveTo(p.x - s * 0.4, p.y + s * 0.25, p.x, p.y);
    ctx.quadraticCurveTo(p.x + s * 0.4, p.y + s * 0.25, p.x + s, p.y - flap);
    ctx.stroke();
  }
}
