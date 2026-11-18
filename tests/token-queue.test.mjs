import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate, workload } from '../projects/token-queue/scheduler.mjs';

test('continuous batching refills a slot while a long request is decoding', () => {
  const jobs = [1, 5, 1].map((output, id) => ({ id, output, prompt: 1, at: 0 }));
  const fixed = simulate(jobs, { policy: 'fixed', slots: 2 });
  const continuous = simulate(jobs, { slots: 2 });
  assert.equal(fixed.done.find(r => r.id === 2).admitted, 6);
  assert.equal(continuous.done.find(r => r.id === 2).admitted, 2);
  assert.equal(fixed.elapsed, 8);
  assert.equal(continuous.elapsed, 6);
});

test('cache pressure blocks admission until reservation is released', () => {
  const jobs = [{ id: 0, prompt: 4, output: 2, at: 0 }, { id: 1, prompt: 4, output: 1, at: 0 }];
  const result = simulate(jobs, { slots: 4, capacity: 6 });
  assert.equal(result.peak, 6);
  assert.equal(result.done[1].admitted, 3);
  assert.throws(() => simulate(jobs, { capacity: 5 }), RangeError);
});

test('seeded workloads replay without exceeding cache or batch limits', () => {
  for (const pattern of ['mixed', 'burst']) {
    const jobs = workload(174, pattern);
    assert.deepEqual(jobs, workload(174, pattern));
    for (const policy of ['fixed', 'continuous']) {
      const run = simulate(jobs, { slots: 8, capacity: 128, policy });
      assert.equal(run.tokens, jobs.reduce((sum, r) => sum + r.output, 0));
      assert.equal(new Set(run.done.map(r => r.id)).size, jobs.length);
      assert.ok(run.trace.every(p => p.active <= 8 && p.reserved <= 128));
      assert.ok(run.done.every(r => r.first === r.admitted + 2 && r.admitted >= r.at));
    }
  }
});

test('both policies agree with a single slot', () => {
  const jobs = workload();
  assert.deepEqual(simulate(jobs, { slots: 1 }), simulate(jobs, { slots: 1, policy: 'fixed' }));
});
