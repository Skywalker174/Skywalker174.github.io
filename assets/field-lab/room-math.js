// Pure movement math, shared by the room and the dependency-free checks.
export function blocked(x,z,r,solids){return solids.some(b=>x>b.minX-r&&x<b.maxX+r&&z>b.minZ-r&&z<b.maxZ+r);}
export function moveWithCollisions(position,dx,dz,solids,r=.26){
 const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.09));
 for(let i=0;i<steps;i++){const x=Math.max(-5.58,Math.min(5.58,position.x+dx/steps));if(!blocked(x,position.z,r,solids))position.x=x;const z=Math.max(-4.58,Math.min(4.58,position.z+dz/steps));if(!blocked(position.x,z,r,solids))position.z=z;}
 return position;
}
export function normalizeStick(x,y,radius){const length=Math.hypot(x,y),factor=length>radius?radius/length:1;return{x:x*factor/radius,y:y*factor/radius};}

// Distances use the reachable side of each object, rather than one exact spot.
export function interactionDistance(position,point){
 if(!point.zone)return Math.hypot(position.x-point.x,position.z-point.z);
 const [minX,maxX,minZ,maxZ]=point.zone;
 return Math.hypot(Math.max(minX-position.x,0,position.x-maxX),Math.max(minZ-position.z,0,position.z-maxZ));
}
export function nearbyInteraction(position,points,currentId,touch=false){
 let best=null,bestScore=Infinity,current=null,currentScore=Infinity;
 for(const point of points){const radius=(point.radius||.9)+(touch?.3:0),score=interactionDistance(position,point)/radius;if(point.id===currentId){current=point;currentScore=score;}if(score<=1&&score<bestScore){best=point;bestScore=score;}}
 // Retain the current prompt at the edge, unless another object is clearly closer.
 if(current&&currentScore<=1.2&&(!best||currentScore<=bestScore+.16))return current;
 return best;
}

export function shouldLeaveRest(x,y){return Math.hypot(x,y)>.03;}
