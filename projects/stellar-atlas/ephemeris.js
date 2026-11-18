// JPL approximate elements, Table 1 (1800–2050): a, e, I, L, perihelion, node.
const elements = [
  [[.38709927,.20563593,7.00497902,252.25032350,77.45779628,48.33076593],[.00000037,.00001906,-.00594749,149472.67411175,.16047689,-.12534081]],
  [[.72333566,.00677672,3.39467605,181.97909950,131.60246718,76.67984255],[.00000390,-.00004107,-.00078890,58517.81538729,.00268329,-.27769418]],
  [[1.00000261,.01671123,-.00001531,100.46457166,102.93768193,0],[.00000562,-.00004392,-.01294668,35999.37244981,.32327364,0]],
  [[1.52371034,.09339410,1.84969142,-4.55343205,-23.94362959,49.55953891],[.00001847,.00007882,-.00813131,19140.30268499,.44441088,-.29257343]],
  [[5.20288700,.04838624,1.30439695,34.39644051,14.72847983,100.47390909],[-.00011607,-.00013253,-.00183714,3034.74612775,.21252668,.20469106]],
  [[9.53667594,.05386179,2.48599187,49.95424423,92.59887831,113.66242448],[-.00125060,-.00050991,.00193609,1222.49362201,-.41897216,-.28867794]],
  [[19.18916464,.04725744,.77263783,313.23810451,170.95427630,74.01692503],[-.00196176,-.00004397,-.00242939,428.48202785,.40805281,.04240589]],
  [[30.06992276,.00859048,1.77004347,-55.12002969,44.96476227,131.78422574],[.00026291,.00005105,.00035372,218.45945325,-.32241464,-.00508664]]
];
const rad = Math.PI / 180;
const mod = (n, m) => ((n % m) + m) % m;
const days = ms => (ms - Date.UTC(2000,0,1,12)) / 86400000;

export function planetPosition(index, ms) {
  const [base, rates] = elements[index];
  const t = days(ms) / 36525;
  const [a,e,I,L,peri,node] = base.map((value,i) => value + rates[i]*t);
  const m = (mod(L-peri+180,360)-180)*rad;
  let E = m;
  for(let i=0;i<6;i++) E -= (E-e*Math.sin(E)-m)/(1-e*Math.cos(E));
  const x = a*(Math.cos(E)-e), y = a*Math.sqrt(1-e*e)*Math.sin(E);
  const w = (peri-node)*rad, n = node*rad, inc = I*rad;
  const u = x*Math.cos(w)-y*Math.sin(w);
  const v = x*Math.sin(w)+y*Math.cos(w);
  return [u*Math.cos(n)-v*Math.cos(inc)*Math.sin(n),
          u*Math.sin(n)+v*Math.cos(inc)*Math.cos(n),v*Math.sin(inc)];
}

export function earthSpin(ms) {
  return mod(18.697375 + 24.065709824279*days(ms),24)*Math.PI/12;
}

export function earthSunDirection(ms) {
  const [x,y,z] = planetPosition(2,ms);
  const obliquity = 23.43928*rad;
  // Three.js axes: +X is the equinox, +Y north, -Z positive right ascension.
  return [-x,-y*Math.sin(obliquity)-z*Math.cos(obliquity),y*Math.cos(obliquity)-z*Math.sin(obliquity)];
}
