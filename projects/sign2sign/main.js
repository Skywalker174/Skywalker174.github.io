import {words, aslSource, translateText} from './vocabulary.js';
import {WordPractice} from './word-camera.js';
const byId = id => document.getElementById(id);
const url = new URL(location.href);
const preferred = navigator.languages.find(tag => /^(en|zh)\b/i.test(tag)) || 'en';
const language = url.searchParams.get('lang');
const chinese = language === 'zh' || (language !== 'en' && /^zh/i.test(preferred));
const t = (en, zh) => chinese ? zh : en;
document.documentElement.lang = t('en', 'zh-CN');
for (const el of document.querySelectorAll('[data-en]')) el.textContent = t(el.dataset.en, el.dataset.zh);
url.searchParams.set('lang', t('zh', 'en'));
byId('language').href = url.href;
byId('language').textContent = t('中文', 'English');
byId('start').textContent = t('Start camera', '开启摄像头');
byId('stop').textContent = t('Stop camera', '停止摄像头');
byId('digits').setAttribute('aria-label', t('Reference number', '选择数字'));
const imagePath = (lang, n) => './assets/signs/' + lang + '/' + n + '.png';

function selectNumber(n) {
  for (const button of byId('digits').children) button.setAttribute('aria-pressed', String(+button.textContent === n));
  for (const lang of ['asl', 'csl']) {
    byId(lang).src = imagePath(lang, n);
    byId(lang).alt = lang.toUpperCase() + t(' sign for ', ' 数字手势 ') + n;
  }
}
for (let n = 1; n <= 10; n++) {
  const button = document.createElement('button');
  button.textContent = String(n);
  button.onclick = () => selectNumber(n);
  byId('digits').append(button);
}
selectNumber(1);

const handsBase = 'https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/';
const ortBase = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
const scripts = new Map();
function loadScript(src) {
  if (!scripts.has(src)) {
    const script = document.createElement('script');
    script.src = src;
    scripts.set(src, new Promise((resolve, reject) => {
      script.onload = resolve;
      script.onerror = () => {
        scripts.delete(src);
        script.remove();
        reject(new Error('Dependency unavailable'));
      };
    }));
    document.head.append(script);
  }
  return scripts.get(src);
}

const models = new Map();
async function loadModel(lang) {
  if (models.has(lang)) return models.get(lang);
  const loading = (async () => {
    await loadScript(ortBase + 'ort.wasm.min.js');
    ort.env.wasm.wasmPaths = ortBase;
    ort.env.wasm.numThreads = 1;
    const response = await fetch('./models/' + lang + '_scaler.json');
    if (!response.ok) throw new Error('Scaler unavailable');
    const {mean, scale} = await response.json();
    if (mean.length !== 63 || scale.length !== 63 || scale.some(x => !Number.isFinite(x) || x <= 0))
      throw new Error('Invalid scaler');
    const session = await ort.InferenceSession.create('./models/' + lang + '_model.onnx', {executionProviders:['wasm']});
    return {mean, scale, session};
  })();
  models.set(lang, loading);
  try { return await loading; } catch (error) { models.delete(lang); throw error; }
}
let active = null;
let currentText = '';
const wordById = new Map(words.map(word => [word.id, word]));
function renderTranslation() {
  const box = byId('matches');
  box.replaceChildren();
  const text = byId('query').value;
  for (const token of translateText(text)) {
    const row = document.createElement('article');
    if (!token.entry) {
      row.textContent = token.unknown + t(' · Outside vocabulary', ' · 未收录');
    } else {
      const entry = token.entry;
      const title = document.createElement('h3');
      title.textContent = entry.en + ' · ' + entry.zh;
      row.append(title);
      for (const lang of ['asl','csl']) {
        if (entry.digit) {
          const image = new Image(100,80);
          image.src = imagePath(lang,entry.digit);
          image.alt = lang.toUpperCase() + ' ' + entry.digit;
          row.append(image);
        } else {
          const line = document.createElement('p');
          const link = document.createElement('a');
          link.textContent = lang.toUpperCase() + ' ↗';
          link.href = lang === 'asl' ? aslSource(entry) : entry.sources[1];
          line.append(link,' · ',t(...entry[lang]));
          row.append(line);
        }
      }
    }
    box.append(row);
  }
}
for (const word of words) {
  const button = document.createElement('button');
  button.textContent = t(word.en, word.zh);
  button.onclick = () => { byId('query').value = button.textContent; renderTranslation(); };
  byId('words').append(button);
}
byId('lookup').onsubmit = event => { event.preventDefault(); renderTranslation(); };
byId('query').value = t('Hello, thank you','你好，谢谢');
renderTranslation();
function display(value, lang) {
  const word = wordById.get(value);
  const target = lang === 'asl' ? 'csl' : 'asl';
  const number = typeof value === 'number' ? translateText(String(value))[0].entry : null;
  const entry = word || number;
  currentText = entry ? entry.en + ' · ' + entry.zh : '';
  const label = number ? String(value) : currentText || '—';
  byId('append').disabled = !currentText;
  if (byId('result').textContent === label) return;
  byId('result').textContent = label;
  byId('cue').textContent = word ? t(...word[target]) : currentText;
  byId('translation').hidden = typeof value !== 'number';
  if (typeof value === 'number') {
    byId('translation').src = imagePath(target, value);
    byId('translation').alt = target.toUpperCase() + ' · ' + value;
  }
}
byId('append').onclick = () => {
  if (currentText) byId('transcript').append((byId('transcript').textContent ? ' / ' : '') + currentText);
};
byId('clear').onclick = () => { byId('transcript').textContent = ''; };
function scope() {
  const daily = byId('practice').value === 'words';
  byId('scope').textContent = daily ? t('Motion practice: wave goodbye or hold the ILY handshape.','动作练习：左右挥手表示再见，或保持 ILY 手形表示我爱你。') +
    (byId('mode').value === 'csl' ? t(' For hello, point then raise your thumb.','“你好”先用食指指向对方，再竖起拇指。') : '') :
    t('The number model recognizes 1–10.','数字模型识别 1 至 10。');
}
scope();
function stop(message = '') {
  const run = active;
  active = null;
  if (run) {
    clearTimeout(run.timer);
    run.stream?.getTracks().forEach(track => track.stop());
    if (run.hands) Promise.resolve(run.frame).catch(() => {}).then(() => run.hands.close()).catch(console.error);
  }
  byId('camera').srcObject = null;
  pen.clearRect(0, 0, overlay.width, overlay.height);
  byId('live').hidden = true;
  byId('start').hidden = false;
  byId('stop').hidden = true;
  display(null);
  byId('status').textContent = message;
}

async function classify(points, model) {
  const features = Float32Array.from(points.flatMap(({x,y,z}) => [x,y,z]),
    (x,i) => (x - model.mean[i]) / model.scale[i]);
  const input = new ort.Tensor('float32', features, [1,63]);
  let outputs;
  try {
    outputs = await model.session.run({[model.session.inputNames[0]]: input});
    const scores = outputs[model.session.outputNames[0]].data;
    const label = 1 + scores.indexOf(Math.max(...scores));
    return label >= 1 && label <= 10 ? label : null;
  } finally {
    input.dispose();
    if (outputs) Object.values(outputs).forEach(output => output.dispose());
  }
}
const overlay = byId('overlay');
const pen = overlay.getContext('2d');
const fingers = [[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]];
function drawHand(points) {
  const width = byId('camera').videoWidth;
  const height = byId('camera').videoHeight;
  if (overlay.width !== width || overlay.height !== height) {
    overlay.width = width;
    overlay.height = height;
  }
  pen.clearRect(0, 0, width, height);
  if (!points) return;
  pen.beginPath();
  for (const finger of fingers) {
    for (const [i, index] of finger.entries()) {
      const {x,y} = points[index];
      if (i === 0) pen.moveTo(x * width, y * height);
      else pen.lineTo(x * width, y * height);
    }
  }
  pen.strokeStyle = '#85efc0';
  pen.lineWidth = 3;
  pen.stroke();
}
async function frame(run) {
  if (run !== active) return;
  run.points = null;
  await run.hands.send({image: byId('camera')});
  if (run !== active) return;
  const digit = run.words ? run.words.update(run.points, run.imagePoints, performance.now(), run.lang)
    : run.points ? await classify(run.points, run.model) : null;
  if (run !== active) return;
  display(digit, run.lang);
  run.timer = setTimeout(() => schedule(run), 90);
}
function schedule(run) {
  run.frame = frame(run);
  run.frame.catch(error => {
    console.error(error);
    if (run === active) stop(t('Recognition stopped. Start the camera to retry.', '识别已停止，请重新开启摄像头。'));
  });
}
async function start() {
  stop();
  const run = {lang:byId('mode').value, words:byId('practice').value === 'words' ? new WordPractice() : null};
  active = run;
  byId('start').hidden = true;
  byId('stop').hidden = false;
  byId('status').textContent = t('Waiting for camera permission…', '等待摄像头权限…');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({audio:false, video:{facingMode:'user', width:{ideal:640}, height:{ideal:480}}});
    if (run !== active) { stream.getTracks().forEach(track => track.stop()); return; }
    run.stream = stream;
    stream.getVideoTracks()[0].onended = () => { if (active === run) stop(t('Camera disconnected.', '摄像头连接已断开。')); };
    byId('camera').srcObject = stream;
    byId('status').textContent = t('Loading recognition…', '正在加载识别模型…');
    const [model] = await Promise.all([run.words ? null : loadModel(run.lang), loadScript(handsBase + 'hands.js'), byId('camera').play()]);
    if (run !== active) return;
    run.model = model;
    run.hands = new Hands({locateFile: file => handsBase + file});
    run.hands.setOptions({maxNumHands:1, modelComplexity:0, minDetectionConfidence:0.5, minTrackingConfidence:0.5});
    run.hands.onResults(results => {
      if (run !== active) return;
      run.imagePoints = results.multiHandLandmarks?.[0];
      drawHand(run.imagePoints);
      run.points = results.multiHandWorldLandmarks?.[0];
    });
    byId('target').textContent = run.lang === 'asl' ? t('Chinese Sign Language', '中国手语') : t('American Sign Language', '美国手语');
    byId('live').hidden = false;
    byId('caption-tools').hidden = false;
    byId('status').textContent = t('Camera on · show one hand', '摄像头已开启 · 请展示一只手');
    schedule(run);
  } catch (error) {
    if (run !== active) return;
    const message = error.name === 'NotAllowedError' ? t('Allow camera access in your browser, then try again.', '请在浏览器中允许使用摄像头，然后重试。')
      : error.name === 'NotFoundError' ? t('No camera found. You can still browse the reference signs.', '未检测到摄像头，可以继续浏览手势对照。')
      : t('Could not start recognition. Check your camera and network, then retry.', '无法启动识别，请检查摄像头和网络后重试。');
    stop(message);
  }
}
byId('start').onclick = start;
byId('stop').onclick = () => stop(t('Camera off.', '摄像头已关闭。'));
byId('mode').onchange = byId('practice').onchange = () => { scope(); if (active) start(); };
window.addEventListener('pagehide', () => stop());
document.addEventListener('visibilitychange', () => { if (document.hidden && active) stop(t('Camera off.', '摄像头已关闭。')); });
