// camera.js — chase and cockpit cameras. The chase cam lags gently behind
// the courier and keeps the horizon honest; the cockpit sits at the pilot's
// eyes. Mouse drag adds a look offset that eases back to centre.
import { clamp, lerp, angleDeltaDeg, attitudeBasis, vec } from './render3d.js';
import { aircraftPoint } from './aircraft.js';

export class FlightCamera {
  constructor() {
    this.mode = 'chase'; // 'chase' | 'cockpit'
    this.smoothHeading = 0;
    this.smoothPitch = 0;
    this.smoothRoll = 0;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.shake = 0;
    this.initialised = false;
  }
  toggleMode() {
    this.mode = this.mode === 'chase' ? 'cockpit' : 'chase';
    return this.mode;
  }
  addLook(dx, dy) {
    this.lookYaw = clamp(this.lookYaw + dx * 0.22, -120, 120);
    this.lookPitch = clamp(this.lookPitch - dy * 0.16, -38, 38);
  }
  addShake(amount) { this.shake = clamp(this.shake + amount, 0, 1); }

  // Position the render camera for this frame. snap=true for shot poses.
  update(camera, plane, dt, time, snap = false) {
    if (!this.initialised || snap) {
      this.smoothHeading = plane.heading;
      this.smoothPitch = plane.pitch;
      this.smoothRoll = plane.roll;
      this.initialised = true;
    }
    const ease = snap ? 1 : 1 - Math.pow(0.0018, dt); // frame-rate independent lag
    this.smoothHeading += angleDeltaDeg(this.smoothHeading, plane.heading) * ease;
    this.smoothPitch = lerp(this.smoothPitch, plane.pitch, ease);
    this.smoothRoll = lerp(this.smoothRoll, plane.roll, ease * 0.8);
    if (!snap) {
      this.lookYaw = lerp(this.lookYaw, 0, dt * 0.35);
      this.lookPitch = lerp(this.lookPitch, 0, dt * 0.35);
    }
    this.shake = Math.max(0, this.shake - dt * 1.4);
    const shakeY = Math.sin(time * 47) * this.shake * 0.5;
    const shakeR = Math.sin(time * 39) * this.shake * 1.6;

    if (this.mode === 'cockpit') {
      const eye = aircraftPoint(plane, [-0.62, 1.05, 5.1]);
      camera.lookFrom(
        { x: eye.x, y: eye.y + shakeY * 0.3, z: eye.z },
        plane.heading + this.lookYaw,
        plane.pitch + this.lookPitch - 1.5,
        plane.roll * 0.96 + shakeR);
    } else {
      // Chase: behind, above and a touch to port so the courier sits
      // left-of-centre and the objective owns the middle of the frame.
      const basis = attitudeBasis(this.smoothHeading, this.smoothPitch * 0.55, 0);
      const back = 34, up = 10.5, side = 7.5;
      const pos = {
        x: plane.pos.x - basis.forward.x * back + basis.right.x * side,
        y: plane.pos.y + up + shakeY - this.smoothPitch * 0.16,
        z: plane.pos.z - basis.forward.z * back + basis.right.z * side,
      };
      camera.lookFrom(pos,
        this.smoothHeading + this.lookYaw - 4,
        this.smoothPitch * 0.55 - 7.5 + this.lookPitch,
        this.smoothRoll * 0.42 + shakeR);
    }
  }
}
export { vec };
