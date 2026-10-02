// User input sets a target; time alone never advances past that target.
export function createPeelState(){return{progress:0,target:0};}
export function requestPeel(state,target){state.target=Math.max(state.target,Math.min(1,Math.max(0,target)));}
export function advancePeel(state,dt){state.progress=Math.min(state.target,state.progress+Math.max(0,dt)*.65);return state.progress;}
export function peelComplete(state){return state.progress>=1;}
