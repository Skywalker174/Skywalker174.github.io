// touch.js - on screen buttons for phones / tablets
// 1P: one set of buttons, swap who you control
// 2P: left half is Celsius, right half is Kelvin (share the phone)

export const isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches;

const MODE_KEY = 'kelvin-touch-mode';

const LAYOUTS = {
  // [cluster side, player ('a' = whoever is active), rows of [key, label]]
  1: [
    ['left', 'a', [[['left', '◀'], ['right', '▶']]]],
    ['right', 'a', [[['swap', '⇄'], ['act', '']], [['jump', '▲']]]],
  ],
  2: [
    ['left', 0, [[['jump', '▲'], ['act', 'Heat']], [['left', '◀'], ['right', '▶']]]],
    ['right', 1, [[['act', 'Chill'], ['jump', '▲']], [['left', '◀'], ['right', '▶']]]],
  ],
};

export class Touch {
  constructor(root, onSwap) {
    this.root = root;
    this.onSwap = onSwap;
    this.held = new Set();   // "p:key"
    this.hits = new Set();
    this.ptr = new Map();    // pointerId -> button
    this.active = 0;
    let m = 1;
    try { m = +localStorage.getItem(MODE_KEY) || 1; } catch (e) { }
    this.setMode(m);

    root.addEventListener('pointerdown', e => {
      const b = e.target.closest('[data-k]');
      if (!b) return;
      e.preventDefault();
      if (b.dataset.k === 'swap') { this.swap(); return; }
      this._press(e.pointerId, b);
    });
    // sliding a thumb from one button onto another should just work
    addEventListener('pointermove', e => {
      if (!this.ptr.has(e.pointerId)) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const b = el && el.closest && el.closest('[data-k]');
      const cur = this.ptr.get(e.pointerId);
      if (b === cur) return;
      this._release(e.pointerId);
      if (b && b.dataset.k !== 'swap' && root.contains(b)) this._press(e.pointerId, b);
      else this.ptr.set(e.pointerId, null);
    }, { passive: true });
    const up = e => { this._release(e.pointerId); this.ptr.delete(e.pointerId); };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => this.clear());
    root.addEventListener('contextmenu', e => e.preventDefault());
  }

  setMode(m) {
    this.mode = m === 2 ? 2 : 1;
    try { localStorage.setItem(MODE_KEY, String(this.mode)); } catch (e) { }
    this.clear();
    this.root.innerHTML = '';
    for (const [side, p, rows] of LAYOUTS[this.mode]) {
      const c = document.createElement('div');
      c.className = `cluster ${side}` + (p === 0 ? ' fire' : p === 1 ? ' ice' : '');
      for (const row of rows) {
        const r = document.createElement('div');
        r.className = 'prow';
        for (const [k, label] of row) {
          const b = document.createElement('div');
          b.className = `tb k-${k}`;
          b.dataset.k = k;
          b.dataset.p = p;
          b.textContent = label;
          r.appendChild(b);
        }
        c.appendChild(r);
      }
      this.root.appendChild(c);
    }
    this._paint();
  }

  swap() {
    this.active ^= 1;
    this.clear();
    this._paint();
    this.onSwap?.(this.active);
  }

  _paint() {
    this.root.dataset.active = this.active;
    this.root.dataset.mode = this.mode;
    for (const b of this.root.querySelectorAll('.k-act')) {
      if (b.dataset.p === 'a') b.textContent = this.active ? 'Chill' : 'Heat';
    }
  }

  _who(b) { return b.dataset.p === 'a' ? this.active : +b.dataset.p; }

  _press(id, b) {
    const key = this._who(b) + ':' + b.dataset.k;
    this.ptr.set(id, b);
    this.held.add(key);
    this.hits.add(key);
    b.classList.add('down');
  }

  _release(id) {
    const b = this.ptr.get(id);
    if (!b) return;
    b.classList.remove('down');
    const key = this._who(b) + ':' + b.dataset.k;
    // another finger might still be on the same button
    for (const [pid, o] of this.ptr) if (pid !== id && o === b) return;
    this.held.delete(key);
  }

  clear() {
    this.held.clear();
    this.ptr.clear();
    for (const b of this.root.querySelectorAll('.down')) b.classList.remove('down');
  }

  down(p, k) { return this.held.has(p + ':' + k); }
  hit(p, k) { return this.hits.has(p + ':' + k); }
  endFrame() { this.hits.clear(); }
}
