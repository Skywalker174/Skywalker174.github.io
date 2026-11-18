import test from 'node:test';
import assert from 'node:assert/strict';
import { earthSpin, earthSunDirection, planetPosition } from '../projects/stellar-atlas/ephemeris.js';

test('J2000 Earth position and one-hour eastward spin', () => {
  const epoch = Date.UTC(2000,0,1,12);
  const [x,y] = planetPosition(2,epoch);
  assert.ok(Math.abs(x + .177) < .002 && Math.abs(y - .967) < .002);
  const degrees = (earthSpin(epoch + 3600000) - earthSpin(epoch)) * 180/Math.PI;
  assert.ok(Math.abs(degrees - 15.041) < .001);
});

test('Sun direction gives northern summer and southern summer', () => {
  for (const [month, sign] of [[5,1],[11,-1]]) {
    const direction = earthSunDirection(Date.UTC(2026,month,21));
    assert.ok(sign*direction[1]/Math.hypot(...direction) > .39);
  }
});

test('all eight planets have distinct live positions at plausible distances', () => {
  const now = Date.UTC(2026,10,12);
  const positions = Array.from({length:8},(_,i)=>planetPosition(i,now));
  for(let i=0;i<positions.length;i++) {
    assert.ok(positions[i].every(Number.isFinite));
    assert.notDeepEqual(positions[i],planetPosition(i,now+86400000));
    if(i)assert.ok(Math.hypot(...positions[i])>Math.hypot(...positions[i-1]));
  }
});

import { createTimeline } from '../projects/stellar-atlas/timeline.js';

test('speed changes and reversing preserve the current instant', () => {
  const utc = Date.UTC(2026,10,12);
  let elapsed = 0;
  const clock = createTimeline({wallNow:()=>utc+elapsed,elapsedNow:()=>elapsed});
  assert.equal(clock.setSpeed(3600).mode,'forward');
  elapsed = 1000;
  assert.equal(clock.read().date,utc+3600000);
  assert.equal(clock.setMode('reverse').date,utc+3600000);
  assert.equal(clock.setSpeed(60).date,utc+3600000);
  elapsed = 2000;
  assert.equal(clock.read().date,utc+3540000);
  clock.setMode('paused');
  clock.setSpeed(864000);
  elapsed = 3000;
  assert.deepEqual(clock.read(),{mode:'paused',date:utc+3540000,speed:864000});
  assert.deepEqual(clock.setMode('live'),{mode:'live',date:utc+3000,speed:864000});
});

test('time playback stops at the limits of the orbital model', () => {
  let elapsed = 0;
  const clock = createTimeline({wallNow:()=>Date.UTC(2050,11,31,23,59),elapsedNow:()=>elapsed});
  clock.setSpeed(864000);
  elapsed = 1000;
  const state = clock.read();
  assert.equal(state.mode,'paused');
  assert.equal(state.date,Date.UTC(2051,0,1)-1);
  clock.setMode('reverse');
  elapsed = 1001;
  assert.equal(clock.read().date,state.date-864000);
});
