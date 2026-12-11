const lesson = 'https://x.08nm.com/course/playview/CCU00001001109/9093935/';
const pronouns = 'https://youth.scnu.edu.cn/news/2021/0730/16819.html';
const lifeprint = 'https://www.lifeprint.com/asl101/pages-signs/';
export const words = [
  {id:'hello', en:'Hello', zh:'你好', aliases:['hi','您好'], asl:['Move a relaxed flat hand away from your forehead in a small salute.','平掌从额边轻轻向外移。'], csl:['Point toward the other person, then raise your thumb.','先用食指指向对方，再竖起拇指。'], sources:['h/hello.htm','https://www.scst.edu.cn/rwsh/53/5b/c977a21339/pagem.psp']},
  {id:'thanks', en:'Thank you', zh:'谢谢', aliases:['thanks','多谢','謝謝'], asl:['Move the fingertips of a flat hand from your chin toward the person.','平掌指尖从下巴向对方移出。'], csl:['Extend your thumb and bend it forward twice.','竖起拇指，向前屈动两次。'], sources:['t/thankyou.htm',lesson]},
  {id:'bye', en:'Goodbye', zh:'再见', aliases:['bye','bye bye','再見','拜拜'], asl:['Use a farewell wave; another form opens and closes the fingers.','可挥手告别，也可用手指反复屈伸的形式。'], csl:['Raise an open hand, palm out, and wave from side to side.','抬起手，掌心向外，向左右摆动。'], sources:['b/bye.htm',lesson]},
  {id:'me', en:'Me', zh:'我', aliases:['i'], asl:['Point toward your chest with your index finger.','用食指指向自己胸前。'], csl:['Point to yourself with an extended index finger.','伸出食指，指向自己。'], sources:['m/me.htm',pronouns]},
  {id:'you', en:'You', zh:'你', aliases:['您'], asl:['Point your index finger toward the person you are addressing.','用食指指向交谈对象。'], csl:['Point to the other person with your index finger.','用食指指向对方。'], sources:['y/you.htm',pronouns]},
  {id:'ily', en:'I love you', zh:'我爱你', aliases:['ily','我愛你'], asl:['Extend the thumb, index and little finger; fold the middle and ring fingers.','伸出拇指、食指和小指，中指和无名指弯曲。'], csl:['The international ILY handshape is also used in China. Context matters: a similar handshape can mean mountain.','国内也使用国际通行的 ILY 手形；相似手形也能表示“山”，需要结合语境。'], sources:['i/ily.htm','https://news.ustc.edu.cn/info/1056/91994.htm']}
];
export const aslSource = word => lifeprint + word.sources[0];
const entries = [...words];
const english = 'one two three four five six seven eight nine ten'.split(' ');
Array.from('一二三四五六七八九十').forEach((zh, i) => {
  entries.push({id:String(i+1), en:english[i], zh, digit:i+1, aliases:[String(i+1)]});
});
const aliases = entries.flatMap(entry => [entry.zh,entry.en,...entry.aliases].map(key => [key.toLowerCase(),entry]))
  .sort((a,b) => b[0].length - a[0].length);

// Keep unknown input visible. Longest matches preserve multiword expressions.
export function translateText(value) {
  const tokens = [];
  let rest = value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
  while (rest) {
    const separator = /^[\s\p{P}]+/u.exec(rest);
    if (separator) { rest=rest.slice(separator[0].length); continue; }
    const numberRun = /^[一二三四五六七八九十百千万零〇两]+/.exec(rest)?.[0];
    if (numberRun && (numberRun.length > 1 || !entries.some(entry => entry.digit && entry.zh === numberRun))) {
      tokens.push({unknown:numberRun});
      rest = rest.slice(numberRun.length);
      continue;
    }
    const match = aliases.find(([key]) => rest.startsWith(key) &&
      (!/[a-z0-9]$/.test(key) || !/^[a-z0-9]/.test(rest.slice(key.length))));
    if (match) {
      tokens.push({entry:match[1]});
      rest=rest.slice(match[0].length);
    } else {
      const unknown = rest.match(/^[a-z0-9]+/i)?.[0] || Array.from(rest)[0];
      tokens.push({unknown});
      rest=rest.slice(unknown.length);
    }
  }
  return tokens;
}
