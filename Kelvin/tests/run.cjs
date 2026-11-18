// node tests/run.cjs <level> "$(cat tests/scripts/level1.json)" [out.png]
// serve this folder on PORT (default 8090) first. needs playwright
// node hrun.js level 'script json' out.png [vw vh] [cam json]
const { chromium } = require('playwright');
(async () => {
  const [lvl, script, out, vw = 960, vh = 540, cam] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const p = await b.newPage({ viewport: { width: +vw, height: +vh } });
  const logs = []; p.on('console', m => { const t = m.text(); if (!/Instance reference|TUNNEL/.test(t)) logs.push(m.type() + ': ' + t); }); p.on('pageerror', e => logs.push('ERR ' + e.message));
  await p.addInitScript({ path: __dirname + '/capture-init.js' });
  await p.goto('http://localhost:' + (process.env.PORT || 8090) + '/tests/harness.html');
  await p.waitForFunction(() => window.READY, null, { timeout: 60000 });
  await p.evaluate(i => H.load(i), +lvl);
  const sc = JSON.parse(script || '[]');
  const res = await p.evaluate(s => Array.isArray(s[0]) ? H.run(s) : H.play(s), sc);
  console.log(JSON.stringify(res));
  if (process.env.DUMP) console.log(await p.evaluate(() => { const g = H.game; return g.players.map(p => { const rows = []; for (let y = Math.floor((p.y + 1.6) * 8); y >= Math.floor((p.y - 0.4) * 8); y -= 1) { let r = ''; for (let x = Math.floor((p.x - 0.8) * 8); x <= Math.floor((p.x + 0.8) * 8); x++) r += ' #wIsLb?dv'[g.cell(x, y)] ?? '?'; rows.push(r); } return 'P' + p.elem + ' swim=' + p.swim + ' g=' + p.grounded + ' vy=' + p.vy.toFixed(2) + '\n' + rows.join('\n'); }).join('\n\n'); }));
  if (out && out !== '-') {
    if (cam) await p.evaluate(c => { H.r.debugCam = JSON.parse(c); }, cam);
    await p.evaluate(() => { H.draw(2); window.__img = null; window.__want = true; H.draw(1); });
    await p.waitForFunction(() => window.__img, null, { timeout: 170000 }).catch(() => logs.push('no grab'));
    const img = await p.evaluate(() => window.__img);
    if (img) { require('fs').writeFileSync(out + '.raw', Buffer.from(img.data)); require('child_process').execSync(`python3 -c "from PIL import Image;Image.frombytes('RGBA',(${img.w},${img.h}),open('${out}.raw','rb').read()).convert('RGB').save('${out}')"`); }
  }
  console.log(logs.slice(0, 25).join('\n'));
  await b.close();
})();
