// flight-model.js — arcade-but-honest flight physics: throttle, pitch, roll,
// coordinated turns, lift and stall, fuel burn, wind, ground handling,
// landing judgement and damage.
import { clamp, lerp, wrapDegrees, attitudeBasis, vec } from './render3d.js';
import { terrainHeight, RUNWAYS } from './terrain.js';

export const STALL_KNOTS = 52;
export const MAX_KNOTS = 212;
const KNOT_TO_MS = 0.514444;

export function newAircraftState(runway, fuel) {
  const fwd = { x: Math.sin(runway.heading * Math.PI / 180), z: -Math.cos(runway.heading * Math.PI / 180) };
  return {
    pos: {
      x: runway.x - fwd.x * (runway.length / 2 - 70),
      y: runway.elev + 2.6,
      z: runway.z - fwd.z * (runway.length / 2 - 70),
    },
    heading: runway.heading, pitch: 0, roll: 0,
    speedKnots: 0, throttle: 0, verticalSpeed: 0,
    fuel, damage: 0, gear: 1, onGround: true, airborneOnce: false,
    stallWarning: false, crashed: false, crashReason: '',
    landedAt: null, landingQuality: 0, touchdownSink: 0,
  };
}

// Which runway (if any) is under this point, and where along it?
export function runwayUnder(pos) {
  for (const rw of RUNWAYS) {
    const dx = pos.x - rw.x, dz = pos.z - rw.z;
    const fwd = { x: Math.sin(rw.heading * Math.PI / 180), z: -Math.cos(rw.heading * Math.PI / 180) };
    const along = dx * fwd.x + dz * fwd.z;
    const across = dx * -fwd.z + dz * fwd.x;
    if (Math.abs(along) < rw.length / 2 && Math.abs(across) < rw.width / 2) {
      return { runway: rw, along, across };
    }
  }
  return null;
}

// Advance the aircraft one step. input: {throttleDelta, pitch, roll, yaw,
// airbrake, boost, gearToggle}. Returns events {touchdown, crash, liftoff}.
export function stepFlight(state, input, dt, wind) {
  const events = {};
  if (state.crashed) return events;
  dt = Math.min(dt, 0.05);

  // Throttle lever moves at a human pace; boost burns fuel for power.
  state.throttle = clamp(state.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  const boosting = input.boost && state.fuel > 0 && !state.onGround;
  const power = state.fuel > 0 ? state.throttle * (boosting ? 1.35 : 1) : 0;
  state.fuel = Math.max(0, state.fuel - dt * (0.05 + state.throttle * 0.34 + (boosting ? 0.85 : 0)));

  // Control authority grows with airspeed: sloppy at taxi speed, crisp fast.
  const authority = clamp(state.speedKnots / 95, 0.12, 1);
  const pitchRate = 34 * authority, rollRate = 95 * authority;
  state.pitch = clamp(state.pitch + input.pitch * pitchRate * dt, -38, 34);
  state.roll = clamp(state.roll + input.roll * rollRate * dt, -72, 72);
  if (input.roll === 0) state.roll = lerp(state.roll, 0, dt * 0.55); // dihedral self-levels
  if (input.pitch === 0 && !state.onGround) {
    // Trim: nose settles toward the speed's natural attitude.
    const trimPitch = clamp((105 - state.speedKnots) * 0.05, -5, 5);
    state.pitch = lerp(state.pitch, trimPitch, dt * 0.35);
  }

  // Coordinated turn from bank, plus rudder yaw.
  const turnRate = state.onGround
    ? input.yaw * 26 * clamp(state.speedKnots / 30, 0, 1)
    : Math.tan(state.roll * Math.PI / 180) * 16 * authority + input.yaw * 7;
  state.heading = wrapDegrees(state.heading + turnRate * dt);

  // Energy: thrust, drag (parasitic + induced in turns), gravity along path.
  const drag = 0.00042 * state.speedKnots * state.speedKnots
    + Math.abs(state.roll) * 0.018
    + Math.max(0, state.pitch) * (state.speedKnots < 105 ? 0.16 : 0.04) // flare bleed
    + (input.airbrake ? 7.5 : 0)
    + (state.gear > 0.5 ? 1.1 : 0);
  const thrust = power * 21;
  const gravityAlongPath = -Math.sin(state.pitch * Math.PI / 180) * 19.5;
  state.speedKnots = clamp(
    state.speedKnots + (thrust - drag + gravityAlongPath) * dt, 0, MAX_KNOTS);

  // Lift and stall: below stall speed the wing lets go and the nose drops.
  const liftFactor = clamp((state.speedKnots - STALL_KNOTS + 14) / 30, 0, 1);
  state.stallWarning = !state.onGround && state.speedKnots < STALL_KNOTS + 9;
  if (!state.onGround && state.speedKnots < STALL_KNOTS) {
    state.pitch = lerp(state.pitch, -16, dt * 1.6);
    state.roll += Math.sin(performance.now() * 0.004) * 14 * dt; // wing rock
  }

  const basis = attitudeBasis(state.heading, state.pitch, state.roll);
  const speedMs = state.speedKnots * KNOT_TO_MS;
  const windMs = wind.knots * KNOT_TO_MS;
  const windVec = {
    x: Math.sin(wind.dir * Math.PI / 180) * windMs,
    z: -Math.cos(wind.dir * Math.PI / 180) * windMs,
  };
  // Flight path follows pitch only as far as lift allows; the rest is sink.
  const climb = Math.sin(state.pitch * Math.PI / 180) * speedMs * liftFactor
    - (1 - liftFactor) * 13
    - 1.1 // induced sink: level attitude still settles gently
    - clamp((76 - state.speedKnots) * 0.09, 0, 4);
  const prevY = state.pos.y;
  state.pos.x += (basis.forward.x * speedMs * Math.cos(state.pitch * Math.PI / 180) + windVec.x * 0.55) * dt;
  state.pos.z += (basis.forward.z * speedMs * Math.cos(state.pitch * Math.PI / 180) + windVec.z * 0.55) * dt;
  state.pos.y += climb * dt;
  state.verticalSpeed = dt > 0 ? (state.pos.y - prevY) / dt : 0;

  // Gear travels over about two seconds.
  const gearTarget = input.gearDown ? 1 : 0;
  state.gear = clamp(state.gear + Math.sign(gearTarget - state.gear) * dt * 0.5, 0, 1);

  // Ground contact: runway, terrain or sea.
  const under = runwayUnder(state.pos);
  const groundY = under ? under.runway.elev : Math.max(terrainHeight(state.pos.x, state.pos.z), 0);
  const gearHeight = 2.6;
  if (state.pos.y <= groundY + gearHeight) {
    const sink = -state.verticalSpeed;
    if (state.onGround) {
      state.pos.y = groundY + gearHeight;
      state.pitch = clamp(state.pitch, 0, state.speedKnots > 68 ? 13 : 2);
      if (state.speedKnots > 74 && state.pitch > 6) {
        state.onGround = false; state.airborneOnce = true; events.liftoff = true;
      }
      // Rolling off the strip onto rough ground scrubs speed and hurts.
      if (!under && state.speedKnots > 24) {
        state.damage = clamp(state.damage + dt * 9, 0, 100);
        state.speedKnots = Math.max(0, state.speedKnots - dt * 16);
      }
    } else {
      // Touchdown judgement.
      state.touchdownSink = sink;
      const aligned = under && Math.abs(((state.heading - under.runway.heading + 540) % 360) - 180) > 152
        || under && Math.abs(((state.heading - under.runway.heading + 540) % 360) - 180) < 28;
      const gentle = sink < 5.0 && Math.abs(state.roll) < 9 && state.gear > 0.8;
      if (groundY <= 0.5 && !under) {
        crash(state, events, 'Ditched in the lagoon. The mail is soggy, the crew is swimming.');
      } else if (sink > 9 || Math.abs(state.roll) > 26 || state.gear < 0.4) {
        crash(state, events, state.gear < 0.4
          ? 'Belly landing with the gear up. Sparks, pride, and a bent propeller.'
          : 'Hard arrival — the airframe folds and the sortie ends in the grass.');
      } else if (under && aligned && gentle) {
        state.onGround = true;
        state.pos.y = groundY + gearHeight;
        state.pitch = 0; state.roll = lerp(state.roll, 0, 0.7);
        state.landedAt = under.runway.id;
        state.landingQuality = clamp(1 - sink / 7.5 - Math.abs(state.roll) / 60
          - Math.abs(under.across) / (under.runway.width * 1.6), 0.15, 1);
        events.touchdown = { quality: state.landingQuality, sink };
      } else {
        // Rough-field landing: survivable, costly, and it ends the flying.
        state.damage = clamp(state.damage + 26 + sink * 4, 0, 100);
        state.onGround = true;
        state.pos.y = groundY + gearHeight;
        state.pitch = 0; state.roll = 12;
        state.speedKnots = Math.min(state.speedKnots, 18);
        state.landedAt = under ? under.runway.id : 'rough';
        state.landingQuality = 0.2;
        events.touchdown = { quality: 0.2, sink, rough: true };
        if (state.damage >= 100) crash(state, events, 'The airframe gives up on the rough ground.');
      }
    }
  } else if (state.pos.y > groundY + gearHeight + 1.2) {
    if (state.onGround && state.speedKnots > 74) {
      state.onGround = false; state.airborneOnce = true; events.liftoff = true;
    }
  }

  // Terrain strike at speed away from any strip.
  if (!state.onGround && !under && state.pos.y < groundY + 1.4 && state.speedKnots > 60) {
    crash(state, events, groundY <= 0.5
      ? 'Clipped the sea at speed. The archipelago keeps the parcel.'
      : 'Flew into the hillside. Terrain always wins.');
  }
  if (state.damage >= 100 && !state.crashed) {
    crash(state, events, 'Damage critical — the courier comes apart in the golden light.');
  }
  return events;
}

function crash(state, events, reason) {
  state.crashed = true;
  state.crashReason = reason;
  state.damage = 100;
  events.crash = reason;
}

// Instruments derived for the HUD.
export function instrumentReadings(state) {
  return {
    altitudeFt: Math.max(0, Math.round(state.pos.y * 3.28084)),
    speedKnots: Math.round(state.speedKnots),
    heading: Math.round(wrapDegrees(state.heading)) % 360,
    verticalFpm: Math.round(state.verticalSpeed * 196.85),
    fuelPct: clamp(state.fuel, 0, 100),
    throttlePct: Math.round(state.throttle * 100),
  };
}
export { vec };
