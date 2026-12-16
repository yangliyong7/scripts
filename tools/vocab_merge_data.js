// merge_data.js — build unified window.VOCAB from spelling DATA + encyclopedia.html + data.js
const fs = require('fs');
const path = require('path');
const DIR = path.resolve(__dirname, '../src/main/resources/static');

// ---- helpers ----
function read(f){ return fs.readFileSync(path.join(DIR,f),'utf8'); }
// bracket-match a JSON-ish array starting at index of first '['
function extractArray(src, startIdx){
  const i = src.indexOf('[', startIdx);
  if(i<0) throw new Error('no [ found');
  let depth=0, inStr=false, esc=false;
  for(let j=i;j<src.length;j++){
    const c=src[j];
    if(inStr){ if(esc){esc=false;} else if(c==='\\'){esc=true;} else if(c==='"'){inStr=false;} continue; }
    if(c==='"'){inStr=true;continue;}
    if(c==='[')depth++;
    else if(c===']'){depth--; if(depth===0) return src.slice(i,j+1);}
  }
  throw new Error('unbalanced');
}
function decodeEnt(s){
  return s.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
          .replace(/&quot;/g,'"').replace(/&#8217;/g,'\u2019').replace(/&#8216;/g,'\u2018')
          .replace(/&#8220;/g,'\u201C').replace(/&#8221;/g,'\u201D').replace(/&#39;/g,"'")
          .replace(/&nbsp;/g,' ').replace(/&#(\d+);/g,(m,d)=>String.fromCodePoint(+d))
          .trim();
}

// ---- 1. spelling DATA: word -> {phonetic, meaning} ----
const spell = read('spelling-trainer.html');
const dataArr = JSON.parse(extractArray(spell, spell.indexOf('var DATA')));
const spellMap = Object.create(null);
for(const row of dataArr){
  const w=String(row[0]||'').trim(), ph=String(row[1]||'').trim(), me=String(row[2]||'').trim();
  if(!w) continue;
  spellMap[w.toLowerCase()] = {phonetic:ph, meaning:me};
}
console.log('spelling words:', dataArr.length);

// ---- 2. current data.js: word -> sentence (fallback) ----
const dj = read('js/data.js');
const sentArr = JSON.parse(extractArray(dj, dj.indexOf('window.VOCAB_SENTENCES')));
const sentMap = Object.create(null);
for(const o of sentArr){ if(o.word) sentMap[String(o.word).toLowerCase()]=String(o.sentence||''); }
console.log('data.js sentences:', sentArr.length);

// ---- 3. encyclopedia.html: ordered entries with cat/sub/subLabel/color/sentence ----
const enc = read('encyclopedia.html');
// taxonomy map: (cat,subCode)->subLabel
const taxMatch = enc.match(/<script id="secondary-taxonomy"[^>]*>([\s\S]*?)<\/script>/);
const tax = taxMatch ? JSON.parse(taxMatch[1]) : {};
const subLabelMap = Object.create(null); // key cat|||code
for(const k in tax){ const cat=k.replace(/^cat-/,''); for(const pair of tax[k]) subLabelMap[cat+'|||'+pair[0]]=pair[1]; }

// category meta order + color + icon
const catMeta = Object.create(null); // cat -> {color, icon, order}
let order=0;
const secRe=/<section class="category" data-category="([^"]*)"[^>]*?(?:style="[^"]*--c:#[0-9A-Fa-f]{6}[^"]*")?/g;
// capture section color explicitly
const secChunks=[]; // {cat, color, html}
{
  const idxs=[]; const re=/<section class="category" data-category="([^"]*)"[^>]*>/g; let m;
  while((m=re.exec(enc))){ idxs.push({cat:m[1], start:m.index}); }
  for(let i=0;i<idxs.length;i++){
    const end = (i+1<idxs.length)?idxs[i+1].start:enc.indexOf('</body>',idxs[i].start);
    secChunks.push({cat:idxs[i].cat, html:enc.slice(idxs[i].start,end)});
  }
}
const articleRe=/<article class="entry"([^>]*)>([\s\S]*?)<\/article>/g;
const encEntries=[]; // ordered
const encCatColors=Object.create(null);
for(const sc of secChunks){
  const cat=sc.cat;
  // section color: from <section ...style="--c:#XXXXXX">
  const secColorM=sc.html.match(/<section[^>]*style="[^"]*--c:(#[0-9A-Fa-f]{6})/);
  const secColor=secColorM?secColorM[1]:'';
  const iconM=sc.html.match(/category-icon">([^<]*)/);
  const icon=iconM?iconM[1]:'';
  if(!(cat in encCatColors)) encCatColors[cat]=secColor;
  if(!catMeta[cat]) catMeta[cat]={color:secColor,icon,order:order++};
  let m; articleRe.lastIndex=0;
  while((m=articleRe.exec(sc.html))){
    const attrs=m[1], body=m[2];
    const subM=attrs.match(/data-subcategory="([^"]*)"/); const sub=subM?subM[1]:'';
    const colM=attrs.match(/--c:(#[0-9A-Fa-f]{6})/); const c=colM?colM[1]:'';
    const wM=body.match(/entry-word">([\s\S]*?)<\/h3>/); const word=wM?decodeEnt(wM[1]):'';
    const sM=body.match(/entry-sentence">([\s\S]*?)<\/p>/); const sentence=sM?decodeEnt(sM[1]):'';
    if(!word) continue;
    encEntries.push({word, cat, sub, c, sentence});
  }
}
console.log('encyclopedia entries:', encEntries.length, '| categories:', order);

// ---- 4. merge -> VOCAB (ency order first, then spelling-only) ----
const CAT_CODE = {
  '行为动作':'action','性格特质':'trait','物品物件':'object','动物世界':'animal','人物职业':'person',
  '地点建筑':'place','自然地理':'nature','人体部位':'body','食物饮料':'food','科技学术':'tech',
  '情感心理':'emotion','医学健康':'health','法律政治':'law','文化艺术':'culture','植物王国':'plant',
  '饮食烹饪':'cooking','心理认知':'cognition','度量数量':'measure','经济金融':'finance','运动娱乐':'sport',
  '社会关系':'society','服饰穿搭':'clothing','学习教育':'education','时间':'time',
  '属性与质感':'attribute','抽象概念':'abstract'
};
const GRAY='#7A7A8C';
const VOCAB=[];
const seen=Object.create(null);
for(const e of encEntries){
  const key=e.word.toLowerCase();
  if(seen[key]){ // duplicate word across sections: merge, keep first cat
    continue;
  }
  seen[key]=1;
  const sp=spellMap[key]||{};
  const catLabel=e.cat;
  const subLabel=subLabelMap[catLabel+'|||'+e.sub]||'';
  VOCAB.push({
    word:e.word,
    phonetic: sp.phonetic||'',
    meaning: sp.meaning||'',
    sentence: e.sentence || sentMap[key] || '',
    cat: CAT_CODE[catLabel]||'',
    catLabel,
    sub: e.sub,
    subLabel,
    c: e.c // literal accent color ('' = inherit category color)
  });
}
// append spelling-only words (not in encyclopedia) so spelling keeps full coverage
let extras=0;
for(const row of dataArr){
  const w=String(row[0]||'').trim(); const key=w.toLowerCase();
  if(!w||seen[key]) continue; seen[key]=1; extras++;
  VOCAB.push({word:w, phonetic:String(row[1]||'').trim(), meaning:String(row[2]||'').trim(),
    sentence:sentMap[key]||'', cat:'', catLabel:'', sub:'', subLabel:'', c:''});
}
console.log('VOCAB total:', VOCAB.length, '| enc-based:', VOCAB.length-extras, '| spelling-only extras:', extras);

// ---- 5. coverage stats ----
let hasPh=0,hasMean=0,hasSent=0,hasCat=0,hasSub=0;
for(const v of VOCAB){ if(v.phonetic)hasPh++; if(v.meaning)hasMean++; if(v.sentence)hasSent++; if(v.cat)hasCat++; if(v.sub)hasSub++; }
console.log('coverage => phonetic:',hasPh,'meaning:',hasMean,'sentence:',hasSent,'cat:',hasCat,'sub:',hasSub);

// ---- 6. category meta output (for encyclopedia generation later) ----
const CATS=[];
for(const cat in catMeta){ const m=catMeta[cat]; CATS.push({code:CAT_CODE[cat]||'', label:cat, color:m.color, icon:m.icon, order:m.order, count:VOCAB.filter(v=>v.catLabel===cat).length}); }
CATS.sort((a,b)=>a.order-b.order);

// ---- 7. write data.js ----
const out = []
  .concat('/* VOCAB unified dataset — generated by merge_data.js. Single source of truth.')
  .concat('   fields: word, phonetic, meaning, sentence, cat(code), catLabel, sub(code), subLabel, c(accent color or empty) */')
  .concat('window.VOCAB='+JSON.stringify(VOCAB)+';')
  .concat('window.VOCAB_CATS='+JSON.stringify(CATS)+';')
  .concat('// backward compat for spelling-trainer')
  .concat('window.VOCAB_SENTENCES=window.VOCAB.filter(function(v){return v.word&&v.sentence;}).map(function(v){return {word:v.word,sentence:v.sentence};});')
  .join('\n');
fs.writeFileSync(path.join(DIR,'js','data.js'), out, 'utf8');
console.log('written data.js bytes:', out.length);
// dump cats for inspection
fs.writeFileSync('C:/Users/ICN00069/.qoderwork/workspace/mx6xms4ngwsdm717/cats.json', JSON.stringify(CATS,null,2),'utf8');
