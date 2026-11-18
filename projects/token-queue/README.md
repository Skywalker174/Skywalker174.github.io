# Token Queue

A deterministic discrete-time inference scheduling simulator. Run the portfolio
with `python -m http.server 4174 --bind 127.0.0.1`, then open
`http://127.0.0.1:4174/projects/token-queue/`.

## Model

Each policy sees the same arrivals, prompt lengths and output lengths. Both admit
in FIFO order, enforce a slot limit and reserve the full prompt plus maximum
output in cache at admission. The reservation is released on completion. Fixed
batching refills only after the entire batch finishes. Continuous batching
refills at the next tick when a slot and enough cache are free.

Admission takes one prefill tick; every active decoding request then emits one
token per tick. TTFT and end-to-end latency include time in the queue. Percentiles
use nearest rank. Throughput divides completed output tokens by elapsed ticks
from first arrival to final completion.

This is a scheduling model, not a GPU benchmark. It assumes constant tick cost
regardless of batch size, no compute contention between prefill and decode, and
known output lengths for cache reservation. It does not model actual KV cache
bytes, memory bandwidth, preemption or variable prefill cost. These assumptions
can favor continuous batching; the results do not predict hardware speedups.

## Reproduce

Select seed 174, Staggered arrivals, 8 slots and 384 cache token slots. Each
policy handles the same 96 requests and 1,554 output tokens.

| Metric | Fixed | Continuous |
|---|---:|---:|
| Output tokens per tick | 2.44 | 4.06 |
| p95 time to first token (ticks) | 247 | 2 |
| p95 end-to-end latency (ticks) | 256 | 49 |
| Peak reserved cache (token slots) | 295 | 293 |

Switch to Four bursts to see a different tradeoff: throughput rises from 2.63
to 6.62 tokens per tick, while peak reservation rises from 305 to 375 slots.
Each row compares policies on the same trace; traffic presets are separate
experiments.

From the repository root, run `node --test tests/token-queue.test.mjs` to check
slot refilling, cache backpressure, token conservation and deterministic replay.
