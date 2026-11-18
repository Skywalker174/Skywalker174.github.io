// Model time is independent of the camera, rendering, and current view.
const MIN = Date.UTC(1800, 0, 1);
const MAX = Date.UTC(2051, 0, 1) - 1;
const clampDate = ms => Math.max(MIN, Math.min(MAX, ms));

export function createTimeline({ wallNow = Date.now, elapsedNow = () => performance.now() } = {}) {
  let mode = 'live', speed = 3600, anchorDate = 0, anchorElapsed = 0;
  const direction = () => mode === 'forward' ? 1 : mode === 'reverse' ? -1 : 0;

  function read(at = elapsedNow()) {
    if (mode === 'live') return { mode, speed, date: clampDate(wallNow()) };
    const sign = direction();
    const date = clampDate(anchorDate + (at - anchorElapsed) * speed * sign);
    if ((date === MIN && sign < 0) || (date === MAX && sign > 0)) {
      mode = 'paused';
      anchorDate = date;
      anchorElapsed = at;
    }
    return { mode, speed, date };
  }

  function setMode(next) {
    if (!['live', 'paused', 'forward', 'reverse'].includes(next)) throw new RangeError('Invalid time mode');
    const at = elapsedNow();
    anchorDate = read(at).date;
    anchorElapsed = at;
    mode = next;
    return read(at);
  }

  function setSpeed(next) {
    if (!Number.isFinite(next) || next < 1) throw new RangeError('Invalid time speed');
    const at = elapsedNow();
    anchorDate = read(at).date;
    anchorElapsed = at;
    speed = next;
    // Choosing a playback speed while live starts forward from the current UTC.
    if (mode === 'live') mode = 'forward';
    return read(at);
  }

  return { read, setMode, setSpeed };
}
