// render3d.js — tiny software 3D renderer: vectors, camera basis, perspective
// projection and a painter's-algorithm polygon queue on Canvas 2D.
// World axes: +x east, +y up, +z south. Compass heading 0 = north (-z).

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const DEG = Math.PI / 180;

export function wrapDegrees(deg) {
  let d = deg % 360;
  if (d < 0) d += 360;
  return d;
}
export function angleDeltaDeg(from, to) {
  let d = wrapDegrees(to - from);
  if (d > 180) d -= 360;
  return d;
}

// Deterministic hash noise so terrain, towns and trees are identical every run.
export function hash2(x, z) {
  let n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
export function smoothNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(
    lerp(hash2(xi, zi), hash2(xi + 1, zi), u),
    lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), u), v);
}

export const vec = {
  add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
  sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
  scale: (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s }),
  dot: (a, b) => a.x * b.x + a.y * b.y + a.z * b.z,
  cross: (a, b) => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }),
  len: (a) => Math.hypot(a.x, a.y, a.z),
  norm(a) { const l = vec.len(a) || 1; return vec.scale(a, 1 / l); },
  dist: (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
};

// Orthonormal basis for a heading/pitch/roll attitude (all degrees).
// roll > 0 banks right (right wing down).
export function attitudeBasis(headingDeg, pitchDeg, rollDeg) {
  const h = headingDeg * DEG, p = pitchDeg * DEG, r = rollDeg * DEG;
  const forward = {
    x: Math.sin(h) * Math.cos(p),
    y: Math.sin(p),
    z: -Math.cos(h) * Math.cos(p),
  };
  let right = vec.norm({ x: -forward.z, y: 0, z: forward.x });
  let up = vec.cross(right, forward);
  const cr = Math.cos(r), sr = Math.sin(r);
  const rightRolled = vec.add(vec.scale(right, cr), vec.scale(up, -sr));
  const upRolled = vec.add(vec.scale(right, sr), vec.scale(up, cr));
  right = rightRolled; up = upRolled;
  return { forward, right, up };
}

// Sun direction (toward the sun): low in the north-west, golden hour.
export const SUN_DIR = vec.norm({ x: -0.55, y: 0.34, z: -0.76 });

export function shadeColor(rgb, normal, ambient = 0.42) {
  const d = Math.max(0, vec.dot(vec.norm(normal), SUN_DIR));
  const f = ambient + (1 - ambient) * d;
  const warm = 1 + 0.10 * d; // golden-hour warmth on lit faces
  const r = clamp(Math.round(rgb[0] * f * warm), 0, 255);
  const g = clamp(Math.round(rgb[1] * f), 0, 255);
  const b = clamp(Math.round(rgb[2] * f * (2 - warm)), 0, 255);
  return `rgb(${r},${g},${b})`;
}

// Atmospheric haze: blend a colour toward the horizon peach by distance.
const HAZE = [248, 190, 140];
export function hazeColor(rgb, dist) {
  const t = clamp((dist - 900) / 5200, 0, 0.82);
  return [
    Math.round(lerp(rgb[0], HAZE[0], t)),
    Math.round(lerp(rgb[1], HAZE[1], t)),
    Math.round(lerp(rgb[2], HAZE[2], t)),
  ];
}
export const rgbCss = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export class Camera {
  constructor(width, height) {
    this.width = width; this.height = height;
    this.pos = { x: 0, y: 200, z: 0 };
    this.basis = attitudeBasis(0, 0, 0);
    this.focal = height * 1.05; // ~52 degree vertical field of view
    this.cx = width / 2; this.cy = height / 2;
  }
  lookFrom(pos, headingDeg, pitchDeg, rollDeg) {
    this.pos = pos;
    this.basis = attitudeBasis(headingDeg, pitchDeg, rollDeg);
  }
  // World point -> camera space {x right, y up, z forward}. z<=0 is behind.
  toCamera(p) {
    const d = vec.sub(p, this.pos);
    return {
      x: vec.dot(d, this.basis.right),
      y: vec.dot(d, this.basis.up),
      z: vec.dot(d, this.basis.forward),
    };
  }
  project(p) {
    const c = this.toCamera(p);
    if (c.z < 0.6) return null;
    return {
      x: this.cx + (c.x / c.z) * this.focal,
      y: this.cy - (c.y / c.z) * this.focal,
      z: c.z,
      scale: this.focal / c.z,
    };
  }
  // Project a far direction (sun, horizon features) at fixed depth.
  projectDirection(dir) {
    const c = {
      x: vec.dot(dir, this.basis.right),
      y: vec.dot(dir, this.basis.up),
      z: vec.dot(dir, this.basis.forward),
    };
    if (c.z < 0.05) return null;
    return {
      x: this.cx + (c.x / c.z) * this.focal,
      y: this.cy - (c.y / c.z) * this.focal,
      z: c.z,
    };
  }
}

// Collects world-space polygons, then paints them far-to-near.
export class PolyQueue {
  constructor(camera) { this.camera = camera; this.items = []; }
  // points: world-space corners; fill: css colour; opts: {alpha, stroke, glow}
  poly(points, fill, opts = {}) {
    const cam = points.map((p) => this.camera.toCamera(p));
    let depth = 0, visible = true;
    for (const c of cam) { depth += c.z; if (c.z < 1.2) visible = false; }
    if (!visible) return; // near-plane clip by rejection; camera stays clear of geometry
    depth /= cam.length;
    if (depth > 9000) return;
    const scr = cam.map((c) => ({
      x: this.camera.cx + (c.x / c.z) * this.camera.focal,
      y: this.camera.cy - (c.y / c.z) * this.camera.focal,
    }));
    // Cheap off-screen rejection.
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const s of scr) {
      if (s.x < minX) minX = s.x; if (s.x > maxX) maxX = s.x;
      if (s.y < minY) minY = s.y; if (s.y > maxY) maxY = s.y;
    }
    if (maxX < -80 || minX > this.camera.width + 80 ||
        maxY < -80 || minY > this.camera.height + 80) return;
    this.items.push({ scr, depth, fill, ...opts });
  }
  // A camera-facing disc (cloud puff, light glow, prop blur).
  billboard(center, radius, fill, opts = {}) {
    const p = this.camera.project(center);
    if (!p) return;
    const r = radius * p.scale;
    if (r < 0.4 || p.x < -r || p.x > this.camera.width + r ||
        p.y < -r || p.y > this.camera.height + r) return;
    this.items.push({ disc: { x: p.x, y: p.y, r }, depth: p.z, fill, ...opts });
  }
  flush(ctx) {
    this.items.sort((a, b) => b.depth - a.depth);
    for (const it of this.items) {
      ctx.globalAlpha = it.alpha ?? 1;
      ctx.fillStyle = it.fill;
      ctx.beginPath();
      if (it.disc) {
        ctx.ellipse(it.disc.x, it.disc.y, it.disc.r * (it.squashX ?? 1),
          it.disc.r * (it.squashY ?? 1), 0, 0, Math.PI * 2);
      } else {
        ctx.moveTo(it.scr[0].x, it.scr[0].y);
        for (let i = 1; i < it.scr.length; i++) ctx.lineTo(it.scr[i].x, it.scr[i].y);
        ctx.closePath();
      }
      ctx.fill();
      if (it.stroke) {
        ctx.strokeStyle = it.stroke;
        ctx.lineWidth = it.strokeWidth ?? 1;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    this.items.length = 0;
  }
}

// Face normal of a world polygon (first three corners).
export function faceNormal(points) {
  const a = vec.sub(points[1], points[0]);
  const b = vec.sub(points[2], points[0]);
  return vec.norm(vec.cross(a, b));
}
