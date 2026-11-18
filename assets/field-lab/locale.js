import { chinese } from './language.js';

const translations = new Map(Object.entries({
  "Titus’s Room / FIELD LAB 174":"提多的房间 / FIELD LAB 174",
  "TITUS’S ROOM":"提多的房间","Open accessible project index":"打开无障碍项目索引","Open menu":"打开菜单","Site menu":"网站菜单","Index":"索引","About":"关于我","Resume":"简历","Work":"项目","Email":"邮箱","← Return to room":"← 返回房间",
  "Click or tap a crystal to explore":"点击水晶，探索房间里的作品","DRAG THE SEAL TO OPEN":"向右拖动封条打开","Finish peeling →":"完成拆封 →","Opening the room…":"正在打开房间…","Ready":"就绪","USE":"互动","Click":"点击","— Move":"— 移动","— Interact":"— 互动","— Use objects":"— 与物件互动","Drag to move UNIT 174.":"拖动摇杆移动 174 号机器人。","USE COMPUTER":"使用电脑","Titus’s personal room":"提多的个人房间","Portfolio index":"作品索引","Direct links":"常用链接","Movement joystick":"移动摇杆","Rotate your phone for a wider view":"横屏可获得更宽的视野","Hold the lifted orange corner of the sticker and drag right to peel the seal":"按住橙色封条翘起的一角，向右拖动拆封","Sticker peel progress":"拆封进度","Field Lab 174, Titus Weng":"174 号实验室，翁提多",
  "Move UNIT 174 with WASD or arrow keys, or use the touch joystick. Click or tap an object to interact directly. E or the contextual button uses nearby objects. Crystal markers identify portfolio objects. The corner menu opens the accessible index.":"使用 WASD、方向键或触屏摇杆移动。点击物件即可互动，也可以按 E 使用附近物件。水晶标记了作品位置，角落菜单可打开文字索引。",
  "01 / Research desk":"01 / 研究桌","02 / Projects monitor":"02 / 项目显示器","03 / Computer":"03 / 电脑","04 / Electronics":"04 / 电子工作台","06 / Backpack":"06 / 背包","Hand sign recognition. SVR 2024, 2nd Best Paper Award.":"手语识别研究，获 SVR 2024 本科生研讨会最佳论文奖第二名。","Demo":"演示","Paper":"论文","Poster":"海报","Projects":"项目","Graphics, interactive, virtual-environment, and systems projects.":"图形、交互、虚拟环境与系统项目。","Operating Systems":"操作系统","Teaching assistant, CSCI 315. Processor management and memory allocation.":"担任 CSCI 315 操作系统课程助教，辅导处理器管理与内存分配。","Line-tracking robot":"自主循迹机器人","Autonomous line following and stopping at designated positions.":"机器人自主沿线行驶，并在指定位置停车。","Video":"视频","Titus Weng":"翁提多","M.S. Computer Engineering, Columbia University · expected December 2027":"哥伦比亚大学计算机工程硕士，预计 2027 年 12 月毕业","B.S. Computer Science & Engineering, Bucknell University · 2026":"巴克内尔大学计算机科学与工程学士，2026 年毕业","Computer vision · interactive graphics · virtual environments · systems":"计算机视觉 · 交互图形 · 虚拟环境 · 计算机系统",
  "Graphics: auto":"画质：自动","Graphics: light":"画质：低负载","Reset UNIT 174":"重置机器人","Controls":"操作说明","Close exhibit":"关闭展品","EXIT ×":"关闭 ×","ESC — CLOSE":"ESC — 关闭","About Me":"关于我","Reach Me":"联系我","Resume.pdf":"个人简历.pdf","Titus Weng / Resume":"翁提多 / 简历","View resume":"查看简历","Download PDF ↓":"下载 PDF ↓","Open contact form":"打开联系表单","Contact Titus Google Form":"联系提多的表单","Work / notes":"项目笔记","— Sign2Sign. SVR, 2nd Best Paper Award.":"— Sign2Sign 获 SVR 本科生研讨会最佳论文奖第二名。","— Graphics exercises. WebGPU / WGSL, CSCI 379.":"— CSCI 379 课程图形实验，使用 WebGPU 和 WGSL。","— Operating Systems teaching assistant, CSCI 315.":"— CSCI 315 操作系统课程助教。","Robot":"机器人","Fingerstyle":"指弹吉他","Learning fingerstyle guitar.":"我正在学指弹吉他。","Pluck a string ♪":"拨弦 ♪","Audio unavailable":"音频不可用","Hand sign recognition research. “Sign2Sign—A First Attempt,” 26th Symposium on Virtual and Augmented Reality. 2nd Best Paper Award.":"手语识别论文《Sign2Sign—A First Attempt》发表于第 26 届虚拟与增强现实研讨会，获本科生研讨会最佳论文奖第二名。","Web demo: webcam-based recognition of digits 1–10, with 11 as an exception. Trained on a small dataset; accuracy varies with hand orientation.":"网页演示通过摄像头识别数字手势 1 至 10，另支持 11。训练数据量较小，手部朝向会影响识别准确率。","Open demo":"打开演示","Research poster":"研究海报","PROJECTS":"项目","Graphics / Interactive / Virtual Environments / Systems":"图形 / 交互 / 虚拟环境 / 系统","Assisting students with processor management and memory allocation at Bucknell University.":"在巴克内尔大学辅导学生学习处理器管理和内存分配。","Operating Systems teaching assistant, CSCI 315. Processor management and memory allocation.":"CSCI 315 操作系统课程助教，辅导处理器管理和内存分配。","An autonomous robotic car programmed to follow a line and stop at designated positions.":"编写控制程序，使小车自主循迹并在指定位置停车。","Open video":"打开视频","Line-tracking robot demonstration":"循迹机器人演示",
  "EXPLORE":"探索","EXPLORE PROJECTS":"浏览项目","BACKPACK":"背包","OPEN":"打开","WORKBENCH":"工作台","INSPECT":"查看","WHITEBOARD":"白板","READ":"阅读","GUITAR":"吉他","STRUM":"拨弦","CHAIR":"椅子","SIT":"坐下","DESK LAMP":"台灯","TURN OFF":"关灯","TURN ON":"开灯","BED":"床","SLEEP":"睡觉","STAND UP":"起身","WAKE UP":"醒来","Moving":"移动中","/ arrows — move":"/ 方向键 — 移动","nearby exhibit":"与附近物件互动","reset unit":"重置机器人","Click or tap room objects to interact directly. Use WASD on desktop, or the left joystick on touch screens. Tap the contextual button to use, sit, sleep, stand up or wake up. Floating crystals mark portfolio objects.":"点击房间里的物件即可互动。电脑上使用 WASD 移动，触屏使用左侧摇杆。动作按钮可以使用物件、坐下、睡觉、起身或醒来。悬浮水晶标记作品位置。","Index in the corner menu provides direct project and contact links.":"从角落菜单打开索引，可直接浏览项目或查看联系方式。","3D is unavailable on this device. The project index is open.":"此设备无法运行 3D 房间，已打开项目索引。","3D could not load. The project index is open.":"3D 房间加载失败，已打开项目索引。",
  "2D Static":"二维静态图形","Animated":"动画","Interactive":"交互","Particles":"粒子","Deformation":"形变","3D Mesh":"三维网格","Volumetric":"体渲染","Ray Tracing":"光线追踪","Shading":"着色","Acceleration":"加速结构","Ringout (2-Player Brawl)":"Ringout（双人格斗）","Virtual Art Gallery":"虚拟美术馆","Software Rasterizer (C++)":"软件光栅化器（C++）","Token Queue (Inference Scheduling)":"Token Queue（推理调度）","Model Relay (AI Workflow)":"Model Relay（AI 工作流）","Stellar Atlas (3D Galaxy to Earth)":"Stellar Atlas（三维星系与地球）","Kelvin & Celsius (WebGPU Thermal Sandbox)":"Kelvin & Celsius（WebGPU 热力沙盒）","Splat Viewer (WebGPU Gaussian Splatting)":"Splat Viewer（WebGPU 三维高斯泼溅）"
}));

export function translate(value) {
  if (!chinese) return value;
  const key = value.trim().replace(/\s+/g, ' ');
  const [, prefix, label, arrow] = /^(\d+ \/ )?(.*?)( [↗→])?$/.exec(key);
  // counts change as projects get added, so these are matched by pattern
  const counted = [
    [/^Projects — (\d+) Items$/, n => `项目列表（${n} 项）`],
    [/^(\d+) projects and experiments\.$/, n => `${n} 个项目与实验。`],
    [/^(\d+) ENTRIES$/, n => `共 ${n} 项`],
  ].find(([re]) => re.test(key));
  const text = translations.get(key) ?? (counted ? counted[1](key.match(counted[0])[1]) : null) ?? (translations.has(label)
    ? (prefix || '') + translations.get(label) + (arrow || '') : null);
  return text === null ? value : value.replace(/\S[\s\S]*\S|\S/, text);
}

function localize(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const next = translate(node.data);
    if (next !== node.data) node.data = next;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE || node.matches('script, style, noscript')) return;
  for (const attribute of ['aria-label', 'title']) {
    if (node.hasAttribute(attribute)) {
      const value = node.getAttribute(attribute);
      const next = translate(value);
      if (next !== value) node.setAttribute(attribute, next);
    }
  }
  node.childNodes.forEach(localize);
}

if (chinese) {
  document.documentElement.lang = 'zh-CN';
  document.title = translate(document.title);
  localize(document.body);
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'childList') record.addedNodes.forEach(localize);
      else localize(record.target);
    }
  }).observe(document.body, {subtree: true, childList: true, characterData: true,
    attributes: true, attributeFilter: ['aria-label', 'title']});
}
