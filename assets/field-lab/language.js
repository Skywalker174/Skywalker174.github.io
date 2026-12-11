const requested = new URL(location.href).searchParams.get('lang');
const explicitLanguage = requested === 'en' || requested === 'zh' ? requested : null;
function browserLanguage() {
  const choices = navigator.languages?.length ? navigator.languages : [navigator.language];
  return choices.map(tag => tag?.toLowerCase().split(/[-_]/)[0])
    .find(code => code === 'zh' || code === 'en') ?? 'en';
}
export const chinese = (explicitLanguage ?? browserLanguage()) === 'zh';
document.documentElement.lang = chinese ? 'zh-CN' : 'en';
if (!explicitLanguage) {
  const sync = () => {
    if ((browserLanguage() === 'zh') !== chinese) location.reload();
  };
  window.addEventListener('languagechange', sync);
  window.addEventListener('pageshow', sync);
}

// Keep the same display names in the room, index and project gallery.
export const projectNames = {
  'Stellar Atlas': '星图',
  'Kelvin & Celsius': '热力沙盒',
  'Splat Viewer': '高斯泼溅查看器',
  'Software Rasterizer': '软件光栅化器',
  'softraster (C++)': '软件光栅化器（C++）',
  'Ringout': '擂台对战',
  'Token Queue': '推理调度模拟器',
  'Model Relay': '多模型协作工具',
  'Sign2Sign': 'Sign2Sign 手势识别'
};

// An explicit preview language travels with portfolio links. A regular visit
// always follows the browser again, including when both languages are installed.
const siteRoot = new URL('../../', import.meta.url);
const pagePaths = new Set(['', 'index.html', ...['bio', 'projects', 'projects/sign2sign', 'resume'].flatMap(
  path => [path, path + '/', path + '/index.html']
)].map(path => siteRoot.pathname + path));

export function preserveLanguageLinks(root) {
  if (!explicitLanguage) return;
  for (const anchor of root.querySelectorAll('a[href]')) {
    const href = anchor.getAttribute('href');
    if (!href || href.startsWith('#')) continue;
    const target = new URL(href, document.baseURI);
    if (target.origin !== siteRoot.origin || !pagePaths.has(target.pathname) || target.searchParams.has('lang')) continue;
    target.searchParams.set('lang', explicitLanguage);
    anchor.href = target.href;
  }
}

preserveLanguageLinks(document);

const languageSwitch = document.getElementById('language-switch');
if (languageSwitch) {
  const alternate = new URL(location.href);
  alternate.searchParams.set('lang', chinese ? 'en' : 'zh');
  languageSwitch.href = alternate.href;
  languageSwitch.hreflang = languageSwitch.lang = chinese ? 'en' : 'zh-CN';
  languageSwitch.textContent = chinese ? 'English' : '中文';
}
