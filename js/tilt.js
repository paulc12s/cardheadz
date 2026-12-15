// Turns deviceorientation angles into "correct" and "pass". No DOM.
//
// beta and gamma jump around when a phone is held sideways and upright, so
// nothing here compares them directly. They are converted to the direction of
// "up" as seen by the phone, which is continuous and is the same for both
// landscape directions.

const RAD = Math.PI / 180;
const READY_LEAN = 35;     // degrees from vertical still accepted as "on the forehead"
const READY_HOLD = 600;    // ms it must stay there
const TRIGGER = 35;        // degrees away from the resting angle that count as an answer
const REARM = 17;          // degrees from the resting angle that count as "back up"
const MAX_REST = 20;       // foreheads slope, but not more than this

export function upVector(beta, gamma) {
  const b = beta * RAD, g = gamma * RAD;
  return { x: -Math.cos(b) * Math.sin(g), y: Math.sin(b), z: Math.cos(b) * Math.cos(g) };
}

// +90: screen faces the ceiling. 0: faces the room. -90: faces the floor.
export const facing = up => Math.asin(Math.max(-1, Math.min(1, up.z))) / RAD;

export class TiltDetector {
  constructor() { this.reset(); }

  reset() {
    this.mode = 'waiting'; // waiting -> settling -> armed <-> tripped
    this.rest = 0;
    this.since = null;
    this.side = 0;         // 1 or -1: which long edge is uppermost
  }

  // The round has begun. An answer only counts after the phone has been upright.
  go() { this.mode = 'tripped'; }

  feed(beta, gamma, now) {
    const up = upVector(beta, gamma);
    const angle = facing(up);
    if (Math.abs(up.x) > 0.6) this.side = Math.sign(up.x);

    if (this.mode === 'waiting') {
      if (Math.abs(up.x) < 0.7 || Math.abs(angle) > READY_LEAN) { this.since = null; return null; }
      if (this.since === null) { this.since = now; this.rest = angle; }
      this.learn(angle);
      if (now - this.since < READY_HOLD) return null;
      this.mode = 'settling';
      return 'ready';
    }
    if (this.mode === 'settling') {
      if (Math.abs(angle) <= READY_LEAN) this.learn(angle);
      return null;
    }

    const lean = angle - this.rest;
    if (this.mode === 'armed') {
      if (lean > -TRIGGER && lean < TRIGGER) return null;
      this.mode = 'tripped';
      return lean < 0 ? 'correct' : 'pass';
    }
    if (Math.abs(lean) > REARM) return null;
    this.mode = 'armed';
    return 'upright';
  }

  learn(angle) {
    const next = this.rest + (angle - this.rest) * 0.1;
    this.rest = Math.max(-MAX_REST, Math.min(MAX_REST, next));
  }
}
