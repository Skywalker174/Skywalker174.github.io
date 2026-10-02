import test from 'node:test';
import assert from 'node:assert/strict';
import {blocked,moveWithCollisions,normalizeStick,nearbyInteraction,shouldLeaveRest} from '../assets/field-lab/room-math.js';
const bed={minX:-5.55,maxX:-3.05,minY:0,maxY:1.12,minZ:-4.625,maxZ:-.775};
test('movement cannot tunnel through the bed even for a large delta',()=>{const p={x:-2,z:-2};moveWithCollisions(p,-6,0,[bed]);assert.ok(p.x>=bed.maxX+.26);});
test('diagonal movement slides alongside furniture',()=>{const p={x:-2.75,z:-2};moveWithCollisions(p,-1,1,[bed]);assert.ok(p.x>=bed.maxX+.26);assert.ok(p.z> -1.1);});
test('room bounds contain movement in all four directions',()=>{const p={x:0,z:0};moveWithCollisions(p,100,100,[]);assert.equal(p.x,5.58);assert.equal(p.z,4.58);moveWithCollisions(p,-100,-100,[]);assert.equal(p.x,-5.58);assert.equal(p.z,-4.58);});
test('virtual stick stays inside the unit circle and supports analog input',()=>{assert.deepEqual(normalizeStick(0,0,40),{x:0,y:0});assert.equal(normalizeStick(10,0,40).x,.25);const s=normalizeStick(100,-100,40);assert.ok(Math.abs(Math.hypot(s.x,s.y)-1)<1e-9);assert.ok(s.y<0);});
test('standing clear of furniture is not considered blocked',()=>{assert.equal(blocked(0,0,.26,[bed]),false);assert.equal(blocked(-4,-2,.26,[bed]),true);});

test('workbench can be used along its reachable side, without precise positioning',()=>{const bench={id:'bench',zone:[3.75,4.25,-2.1,.65],radius:.95};for(const z of [-2,-1,0,.6])assert.equal(nearbyInteraction({x:3.2,z},[bench],null)?.id,'bench');assert.equal(nearbyInteraction({x:1,z:0},[bench],null),null);});
test('touch interaction is more forgiving than desktop proximity',()=>{const object={id:'notes',zone:[0,.5,0,.5],radius:.9};const position={x:1.6,z:.25};assert.equal(nearbyInteraction(position,[object],null),null);assert.equal(nearbyInteraction(position,[object],null,true)?.id,'notes');});
test('a prompt stays steady at the boundary but switches to a clearly closer object',()=>{const a={id:'a',x:0,z:0,radius:1},b={id:'b',x:1.8,z:0,radius:1};assert.equal(nearbyInteraction({x:.96,z:0},[a,b],'a')?.id,'a');assert.equal(nearbyInteraction({x:1.15,z:0},[a,b],'a')?.id,'b');assert.equal(nearbyInteraction({x:-1.1,z:0},[a,b],'a')?.id,'a');assert.equal(nearbyInteraction({x:-1.3,z:0},[a,b],'a'),null);});

test('movement exits rest only above three percent, including diagonal stick input',()=>{assert.equal(shouldLeaveRest(0,0),false);assert.equal(shouldLeaveRest(.03,0),false);assert.equal(shouldLeaveRest(.031,0),true);assert.equal(shouldLeaveRest(.022,.022),true);assert.equal(shouldLeaveRest(0,1),true);});
