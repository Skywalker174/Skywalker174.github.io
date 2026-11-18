// input.js - keyboard (both players on one keyboard) + gamepads
// use e.code so caps lock / other layouts dont break it

const FIRE_KEYS = { left: ['KeyA'], right: ['KeyD'], jump: ['KeyW', 'Space'], act: ['KeyS'] };
const ICE_KEYS = { left: ['ArrowLeft'], right: ['ArrowRight'], jump: ['ArrowUp'], act: ['ArrowDown'] };

export class Input {
  constructor() {
    this.down = new Set();
    this.hit = new Set();      // pressed since last poll
    this.prevJump = [false, false];
    addEventListener('keydown', e => {
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      if (!this.down.has(e.code)) this.hit.add(e.code);
      this.down.add(e.code);
    });
    addEventListener('keyup', e => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
  }

  pressed(code) {
    return this.hit.has(code);
  }

  _any(list) { return list.some(k => this.down.has(k)); }

  // called once per rendered frame
  poll() {
    const pads = (navigator.getGamepads ? [...navigator.getGamepads()] : []).filter(Boolean);
    const out = [FIRE_KEYS, ICE_KEYS].map((km, i) => {
      let left = this._any(km.left), right = this._any(km.right), jump = this._any(km.jump), act = this._any(km.act);
      const pad = pads[i];
      if (pad) {
        const ax = pad.axes[0] ?? 0;
        left ||= ax < -0.35 || !!pad.buttons[14]?.pressed;
        right ||= ax > 0.35 || !!pad.buttons[15]?.pressed;
        jump ||= !!pad.buttons[0]?.pressed;
        act ||= !!pad.buttons[2]?.pressed || !!pad.buttons[7]?.pressed;
      }
      const t = this.touch;
      if (t) {
        left ||= t.down(i, 'left');
        right ||= t.down(i, 'right');
        jump ||= t.down(i, 'jump');
        act ||= t.down(i, 'act');
      }
      // a tap that went down and up between two frames still counts
      const jumpPressed = (jump && !this.prevJump[i]) || km.jump.some(k => this.hit.has(k)) || !!t?.hit(i, 'jump');
      this.prevJump[i] = jump;
      return { left, right, jump, jumpPressed, act };
    });
    return out;
  }

  endFrame() { this.hit.clear(); this.touch?.endFrame(); }
}
