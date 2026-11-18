export function workload(seed = 174, pattern = 'mixed') {
  const rng = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  let at = 0;
  return Array.from({ length: 96 }, (_, id) => {
    at += pattern === 'burst' ? (id % 24 === 0 ? 50 : 0) : 1 + Math.floor(rng() * 7);
    return { id, at, prompt: 4 + Math.floor(rng() * 24), output: id % 7 === 0 ? 48 : 4 + Math.floor(rng() * 14) };
  });
}

export function simulate(requests, { policy = 'continuous', slots = 8, capacity = 384 } = {}) {
  if (!['fixed', 'continuous'].includes(policy) || !Number.isInteger(slots) || slots < 1 ||
      !Number.isInteger(capacity) || capacity < 1) throw new RangeError('Invalid scheduler settings');
  if (requests.some(r => !Number.isInteger(r.at) || r.at < 0 ||
      !Number.isInteger(r.prompt) || r.prompt < 1 ||
      !Number.isInteger(r.output) || r.output < 1 || r.prompt + r.output > capacity)) {
    throw new RangeError('Invalid request or insufficient cache for a single request');
  }
  const pending = [...requests].sort((a, b) => a.at - b.at);
  const active = [], done = [], trace = [];
  let head = 0, arrived = 0, tick = 0, reserved = 0, peak = 0, tokens = 0;
  while (done.length < pending.length) {
    while (arrived < pending.length && pending[arrived].at <= tick) arrived++;
    if (policy === 'continuous' || active.length === 0) {
      while (head < arrived && active.length < slots) {
        const next = pending[head];
        const size = next.prompt + next.output;
        if (reserved + size > capacity) break;
        active.push({ ...next, size, admitted: tick, remaining: next.output });
        reserved += size;
        head++;
      }
    }
    peak = Math.max(peak, reserved);
    trace.push({ tick, queued: arrived - head, active: active.length, reserved });
    // One decode token per active request per tick, after one prefill tick.
    for (let i = active.length - 1; i >= 0; i--) {
      const r = active[i];
      if (r.admitted === tick) continue;
      if (r.first === undefined) r.first = tick + 1;
      tokens++;
      if (--r.remaining === 0) {
        done.push({ ...r, finished: tick + 1 });
        reserved -= r.size;
        active.splice(i, 1);
      }
    }
    tick++;
  }
  const elapsed = tick - (pending[0]?.at ?? 0);
  const p95 = values => values.sort((a, b) => a - b)[Math.ceil(values.length * .95) - 1] ?? 0;
  return { elapsed, tokens, peak, done, trace,
    throughput: elapsed ? tokens / elapsed : 0,
    latency: p95(done.map(r => r.finished - r.at)),
    ttft: p95(done.map(r => r.first - r.at)) };
}
