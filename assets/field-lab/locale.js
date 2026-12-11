import { chinese, projectNames } from './language.js';

const translations = new Map(Object.entries({
  ...projectNames,
  "Education": "教育经历",
  "Compare American and Chinese Sign Language, then try signing numbers with your camera. The paper won second place at the SVR undergraduate symposium.": "对照美国手语和中国手语，用摄像头练习数字手势。论文获 SVR 本科生研讨会最佳论文奖第二名。",
  "Choose your view": "选择浏览方式",
  "2D portfolio": "二维作品集",
  "3D room": "三维房间",
  "A two-player puzzle game with heat transfer and phase changes.": "以热传导和物态变化为机制的双人解谜游戏。",
  "Explore the galaxy and planetary orbits in WebGL.": "用 WebGL 展示银河系和行星轨道。",
  "I studied computer science and engineering at Bucknell and now study computer engineering at Columbia. My projects span hand sign recognition, real-time graphics and simulation.": "我本科毕业于巴克内尔大学，现在哥伦比亚大学读计算机工程硕士。我做过手势识别、实时渲染和交互模拟。",
  "Sign2Sign uses a webcam to recognize numbers signed by hand. The paper won second place at the SVR undergraduate symposium.": "Sign2Sign 通过摄像头实时识别数字手势。论文获 SVR 本科生研讨会最佳论文奖第二名。",
  "Explore the Milky Way, then zoom in to Earth. Change the date to see how planetary positions and daylight shift.": "从银河系逐步放大到地球，调整日期，观察行星位置和昼夜分界的变化。",

  "Explore my room in 3D?": "想逛逛我的 3D 房间吗？",
  "Dismiss invitation": "关闭邀请", "View work": "继续浏览",
  "Computer engineering": "计算机工程",
  "Scroll to explore": "向下浏览",
  "Zoom from the Milky Way to Earth and follow the planets through time.": "从银河系放大到地球，观察行星随时间运行。",
  "Explore the atlas": "探索星图",
  "Real-time digit recognition from hand signs. Second-best paper at the SVR undergraduate symposium.": "实时识别数字手势。获 SVR 本科生研讨会最佳论文奖第二名。",
  "Simulate heat transfer between ice, water and lava.": "模拟冰、水和熔岩之间的热传递。",
  "Open the simulation": "打开模拟",
  "RENDERING": "渲染",
  "Real-time 3D Gaussian splatting in WebGPU.": "用 WebGPU 实时渲染三维高斯点。",
  "Triangle rasterization on the CPU in C++.": "用 C++ 在 CPU 上实现三角形光栅化。",
  "HARDWARE": "硬件",
  "An autonomous cart follows a marked path and stops at designated positions.": "小车沿标记路线自主行驶，并在指定位置停车。",
  "Watch the run": "观看演示",
  "Robotics": "机器人",
  "Home": "首页", "All projects": "全部项目",
  "Enter 3D": "进入 3D",
  "Explore the 3D room as the seal. Move with WASD or the touch joystick.": "在 3D 房间里，用 WASD 或触屏摇杆控制小海豹探索。",
  "Titus’s illustrated room": "提多的像素房间",
  "Electronics": "电子工作台",
  "Guitar": "吉他",
  "Research": "研究",
  "Contact": "联系",
  "3D is unavailable.": "当前设备无法打开 3D。",
  "Titus’s Room / FIELD LAB 174": "提多的房间 / FIELD LAB 174",
  "FIELD LAB 174. Titus Weng's interactive personal room: computer vision, graphics, systems, and hardware.": "FIELD LAB 174，翁提多的互动房间。探索计算机视觉、图形、系统和硬件作品。",
  "TITUS’S ROOM": "提多的房间",
  "TITUS'S ROOM": "提多的房间",
  "About / Titus Weng": "关于我 / 翁提多",
  "← Room": "← 返回房间",
  "Close menu": "关闭菜单",
  "TITUS-PC / DESKTOP": "TITUS-PC / 桌面",
  "UNIT 174 / LOCAL SESSION": "UNIT 174 / 本地会话",
  "FIELD OS / RESUME.PDF": "FIELD OS / 简历.pdf",
  "FIELD OS / REACH ME": "FIELD OS / 联系我",
  "WHITEBOARD / 06": "白板 / 06",
  "GUITAR / 07": "吉他 / 07",
  "RESEARCH DESK / 01": "研究桌 / 01",
  "PROJECTS / GRAPHICS MONITOR": "项目 / 图形显示器",
  "COMPUTER / SYSTEMS": "电脑 / 系统",
  "ELECTRONICS / 05": "电子工作台 / 05",
  "BACKPACK / ABOUT": "背包 / 关于我",
  "UNIT 174 / CONTROLS": "UNIT 174 / 操作说明",
  "COMPUTER VISION · SVR 2024": "计算机视觉 · SVR 2024",
  "CSCI 315 · TEACHING ASSISTANT": "CSCI 315 · 课程助教",
  "HARDWARE / SYSTEMS": "硬件 / 系统",
  "PULL": "拉",
  "Columbia": "哥伦比亚大学",
  "NOTES": "笔记",
  "SYSTEMS": "系统",
  "PROCESS / UPTIME": "进程 / 运行时间",
  "bind groups / pipelines": "绑定组 / 管线",
  "buffer -> compute -> draw": "缓冲区 → 计算 → 绘制",
  "// check orientation": "// 检查朝向",
  "GAME / WEBGPU / GALLERY": "游戏 / WebGPU / 画廊",
  "SELECT / EXPLORE": "选择 / 探索",
  "RESEARCH": "研究",
  "01 HAND TRACKING": "01 手部追踪",
  "02 TRAINING DATA": "02 训练数据",
  "03 CLASSIFICATION": "03 分类",
  "BOOKS": "书籍",
  "GRAPHICS / SYSTEMS": "图形 / 系统",
  "FINGERSTYLE": "指弹",
  "Sitting": "坐在椅子上",
  "Sleeping": "睡觉中",
  "FIELD NOTES":"工作笔记","HAND SIGN RECOGNITION":"手势识别","PERSONAL WORKSPACE":"个人工作室",
  "Open the project gallery":"浏览全部作品","WebGPU Learning Projects":"WebGPU 学习实验",
"Open accessible project index":"打开无障碍项目索引","Open menu":"打开菜单","Site menu":"网站菜单","Index":"索引","About":"关于我","Resume":"简历","Work":"作品索引","Email":"邮箱","← Return to room":"← 返回房间",
  "Click or tap a crystal to explore":"点击水晶，探索房间里的作品","DRAG THE SEAL TO OPEN":"向右拖动封条打开","Finish peeling →":"完成拆封 →","Opening the room…":"正在打开房间…","Ready":"就绪","USE":"互动","Click":"点击","— Move":"— 移动","— Interact":"— 互动","— Use objects":"— 与物件互动","Drag to move UNIT 174.":"拖动摇杆移动 UNIT 174。","USE COMPUTER":"使用电脑","Titus’s personal room":"提多的个人房间","Portfolio index":"作品索引","Direct links":"常用链接","Movement joystick":"移动摇杆","Rotate your phone for a wider view":"横屏可获得更宽的视野","Hold the lifted orange corner of the sticker and drag right to peel the seal":"按住橙色封条翘起的一角，向右拖动拆封","Sticker peel progress":"拆封进度","Field Lab 174, Titus Weng":"174 号实验室，翁提多",
  "Move UNIT 174 with WASD or arrow keys, or use the touch joystick. Click or tap an object to interact directly. E or the contextual button uses nearby objects. Crystal markers identify portfolio objects. The corner menu opens the accessible index.":"使用 WASD、方向键或触屏摇杆移动。点击物件即可互动，也可以按 E 使用附近物件。水晶标记了作品位置，角落菜单可打开文字索引。",
  "01 / Research desk":"01 / 研究桌","02 / Projects monitor":"02 / 项目显示器","03 / Computer":"03 / 电脑","04 / Electronics":"04 / 电子工作台","06 / Backpack":"06 / 背包","Hand sign recognition. SVR 2024, 2nd Best Paper Award.":"手语识别研究，获 SVR 2024 本科生研讨会最佳论文奖第二名。","Demo":"演示","Paper":"论文","Poster":"海报","Projects":"项目","Graphics, interactive, virtual-environment, and systems projects.":"图形、交互、虚拟环境与系统项目。","Operating Systems":"操作系统","Teaching assistant, CSCI 315. Processor management and memory allocation.":"担任 CSCI 315 操作系统课程助教，辅导处理器管理与内存分配。","Line-tracking robot":"自主循迹机器人","Autonomous line following and stopping at designated positions.":"机器人自主沿线行驶，并在指定位置停车。","Video":"视频","Titus Weng":"翁提多","M.S. Computer Engineering, Columbia University · expected December 2027":"哥伦比亚大学计算机工程硕士，预计 2027 年 12 月毕业","B.S. Computer Science & Engineering, Bucknell University · 2026":"巴克内尔大学计算机科学与工程学士，2026 年毕业","Computer vision · interactive graphics · virtual environments · systems":"计算机视觉 · 交互图形 · 虚拟环境 · 计算机系统",
  "Graphics: auto":"画质：自动","Graphics: light":"画质：低负载","Reset UNIT 174":"重置 UNIT 174","Controls":"操作说明","Close exhibit":"关闭展品","EXIT ×":"关闭 ×","ESC — CLOSE":"ESC — 关闭","About Me":"关于我","Reach Me":"联系我","Resume.pdf":"个人简历.pdf","Titus Weng / Resume":"翁提多 / 简历","View resume":"查看简历","Download PDF ↓":"下载 PDF ↓","Open contact form":"打开联系表单","Contact Titus Google Form":"联系提多的表单","Work / notes":"工作笔记","— Sign2Sign. SVR, 2nd Best Paper Award.":"— Sign2Sign 获 SVR 本科生研讨会最佳论文奖第二名。","— Graphics exercises. WebGPU / WGSL, CSCI 379.":"— CSCI 379 课程图形实验，使用 WebGPU 和 WGSL。","— Operating Systems teaching assistant, CSCI 315.":"— CSCI 315 操作系统课程助教。","Robot":"机器人","Fingerstyle":"指弹吉他","Learning fingerstyle guitar.":"我正在学指弹吉他。","Pluck a string ♪":"拨弦 ♪","Audio unavailable":"音频不可用","Hand sign recognition research. “Sign2Sign—A First Attempt,” 26th Symposium on Virtual and Augmented Reality. 2nd Best Paper Award.":"手语识别论文《Sign2Sign—A First Attempt》发表于第 26 届虚拟与增强现实研讨会，获本科生研讨会最佳论文奖第二名。","Compare six everyday expressions in American and Chinese Sign Language. Translate written vocabulary or try numbers and selected hand movements with your camera.":"对照美国手语和中国手语的六个日常词句，翻译中英文词汇，也可以用摄像头练习数字和部分手势。","Open demo":"打开演示","Research poster":"研究海报","PROJECTS":"项目","Graphics / Interactive / Virtual Environments / Systems":"图形 / 交互 / 虚拟环境 / 系统","Assisted students with processor management and memory allocation at Bucknell University.":"在巴克内尔大学辅导学生学习处理器管理和内存分配。","Operating Systems teaching assistant, CSCI 315. Processor management and memory allocation.":"CSCI 315 操作系统课程助教，辅导处理器管理和内存分配。","An autonomous robotic car programmed to follow a line and stop at designated positions.":"编写控制程序，使小车自主循迹并在指定位置停车。","Open video":"打开视频","Line-tracking robot demonstration":"循迹机器人演示",
  "EXPLORE":"探索","EXPLORE PROJECTS":"浏览项目","BACKPACK":"背包","OPEN":"打开","WORKBENCH":"工作台","INSPECT":"查看","WHITEBOARD":"白板","READ":"阅读","GUITAR":"吉他","STRUM":"拨弦","CHAIR":"椅子","SIT":"坐下","DESK LAMP":"台灯","TURN OFF":"关灯","TURN ON":"开灯","BED":"床","SLEEP":"睡觉","STAND UP":"起身","WAKE UP":"醒来","Moving":"移动中","/ arrows — move":"/ 方向键 — 移动","nearby exhibit":"与附近物件互动","reset unit":"重置 UNIT 174","Click or tap room objects to interact directly. Use WASD on desktop, or the left joystick on touch screens. Tap the contextual button to use, sit, sleep, stand up or wake up. Floating crystals mark portfolio objects.":"点击房间里的物件即可互动。电脑上使用 WASD 移动，触屏使用左侧摇杆。动作按钮可以使用物件、坐下、睡觉、起身或醒来。悬浮水晶标记作品位置。","Index in the corner menu provides direct project and contact links.":"从角落菜单打开索引，可直接浏览项目或查看联系方式。","3D is unavailable on this device. The project index is open.":"此设备无法运行 3D 房间，已打开项目索引。","3D could not load. The project index is open.":"3D 房间加载失败，已打开项目索引。",
  "2D Static":"二维静态图形","Animated":"动画","Interactive":"交互","Particles":"粒子","Deformation":"形变","3D Mesh":"三维网格","Volumetric":"体渲染","Ray Tracing":"光线追踪","Shading":"着色","Acceleration":"加速结构","Ringout (2-Player Brawl)":"Ringout（双人格斗）","Virtual Art Gallery":"虚拟美术馆","Software Rasterizer (C++)":"软件光栅化器（C++）","Token Queue (Inference Scheduling)":"Token Queue（推理调度）","Model Relay (AI Workflow)":"Model Relay（AI 工作流）","Stellar Atlas (3D Galaxy to Earth)":"星图（三维星系与地球）","Kelvin & Celsius (WebGPU Thermal Sandbox)":"热力沙盒（WebGPU）","Splat Viewer (WebGPU Gaussian Splatting)":"高斯泼溅查看器（WebGPU）"
}));

const itemCounts = [
  [/^Projects — (\d+) Items$/, n => `项目列表（${n} 项）`],
  [/^(\d+) projects and experiments\.$/, n => `${n} 个项目与实验。`],
  [/^(\d+) ENTRIES$/, n => `共 ${n} 项`],
];

export function translate(value) {
  if (!chinese) return value;
  const key = value.trim().replace(/\s+/g, ' ');
  if (!key) return value;
  let text = translations.get(key);
  if (!text) {
    const [, prefix = '', label, arrow = ''] = /^(\d+ \/ )?(.*?)( [↗→])?$/.exec(key);
    if (translations.has(label)) text = prefix + translations.get(label) + arrow;
    else for (const [pattern, format] of itemCounts) {
      const match = pattern.exec(key);
      if (match) { text = format(match[1]); break; }
    }
  }
  return text ? value.replace(/\S[\s\S]*\S|\S/, () => text) : value;
}

const translatedAttributes = ['aria-label', 'title', 'alt'];
function localizeAttribute(node, name) {
  const value = node.getAttribute(name);
  if (!value) return;
  const next = translate(value);
  if (next !== value) node.setAttribute(name, next);
}

function localize(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const next = translate(node.data);
    if (next !== node.data) node.data = next;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE || node.matches('script, style, noscript')) return;
  for (const name of translatedAttributes) localizeAttribute(node, name);
  node.childNodes.forEach(localize);
}

if (chinese) {
  document.documentElement.lang = 'zh-CN';
  document.title = translate(document.title);
  const description = document.querySelector('meta[name="description"]');
  if (description) localizeAttribute(description, 'content');
  localize(document.body);
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'childList') record.addedNodes.forEach(localize);
      else if (record.type === 'attributes') localizeAttribute(record.target, record.attributeName);
      else localize(record.target);
    }
  }).observe(document.body, {subtree: true, childList: true, characterData: true,
    attributes: true, attributeFilter: translatedAttributes});
}
