const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
function straight(points,start) {
  const [a,b,c] = [points[start],points[start+1],points[start+3]];
  const ab=distance(a,b), bc=distance(b,c), ac=distance(a,c);
  return ac*ac > ab*ab + bc*bc + 1.2*ab*bc;
}
// Constrained one-hand practice using a short motion history, separate from digit inference.
export class WordPractice {
  history = [];
  update(points, imagePoints, now, lang) {
    if (!points || !imagePoints) { this.history=[]; return null; }
    if (this.history.length && now-this.history.at(-1).time>450) this.history=[];
    const extended=[5,9,13,17].map(i=>straight(points,i));
    const width=distance(points[5],points[17]);
    if (width < 0.001) { this.history=[]; return null; }
    const thumb=distance(points[4],points[5])/width;
    const signature=extended.map(Number).join('');
    const shape=signature==='1001' && thumb>0.9 ? 'ily' :
      signature==='1111' ? 'open' : signature==='1000' ? 'point' :
      signature==='0000' && thumb>0.7 ? 'thumb' : '';
    const x=imagePoints[9].x;
    const span=Math.max(.035,Math.hypot(imagePoints[5].x-imagePoints[17].x,imagePoints[5].y-imagePoints[17].y));
    this.history=this.history.filter(f=>now-f.time<=1500);
    this.history.push({time:now,shape,x});
    const last=this.history.slice(-3);
    if (last.length<3 || !last.every(f=>f.shape===shape) || now-last[0].time<100) return null;
    if (shape==='ily') return 'ily';
    if (lang==='csl' && shape==='thumb' && this.history.filter(f=>f.shape==='point' && now-f.time>220).length>=2) return 'hello';
    if (shape==='open') {
      let start=this.history.length-1;
      while(start>0 && this.history[start-1].shape==='open') start--;
      const wave=this.history.slice(start);
      const origin=wave[0].x;
      const travel=.55*span;
      if (wave.some(f=>(f.x-origin>travel && f.x-x>travel) || (origin-f.x>travel && x-f.x>travel))) return 'bye';
    }
    return null;
  }
}
