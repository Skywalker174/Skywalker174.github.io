import test from 'node:test';
import assert from 'node:assert/strict';
import {createPeelState,requestPeel,advancePeel,peelComplete} from '../assets/field-lab/peel-state.js';
test('time alone cannot unseal a fresh package',()=>{const s=createPeelState();advancePeel(s,100);assert.equal(s.progress,0);assert.equal(peelComplete(s),false);});
test('partial peel stays attached after release, even after a long wait',()=>{const s=createPeelState();requestPeel(s,.5);advancePeel(s,2);advancePeel(s,100);assert.equal(s.progress,.5);assert.equal(peelComplete(s),false);});
test('fast full swipe still visibly peels over at least 1.5 seconds',()=>{const s=createPeelState();requestPeel(s,1);advancePeel(s,1.5);assert.equal(peelComplete(s),false);advancePeel(s,.1);assert.equal(peelComplete(s),true);});
test('dragging backward cannot reseal or bypass completion',()=>{const s=createPeelState();requestPeel(s,.75);advancePeel(s,2);requestPeel(s,-1);advancePeel(s,1);assert.equal(s.progress,.75);requestPeel(s,10);advancePeel(s,1);assert.equal(s.progress,1);});
