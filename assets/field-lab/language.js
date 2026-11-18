export const chinese = (navigator.languages?.length ? navigator.languages : [navigator.language])
  .map(language => language.toLowerCase().split('-')[0])
  .find(language => language === 'zh' || language === 'en') === 'zh';
