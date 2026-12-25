// merge_data.js — build unified VOCAB from spelling DATA + encyclopedia.html (+ /api/vocab/all sentence fallback)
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

// ---- 2. DB (via /api/vocab/all): word -> sentence (fallback) ----
const API = (process.argv.find(a => a.startsWith('--api=')) || '').slice(6)
  || process.env.VOCAB_API || 'http://localhost:8081/api/vocab/all';
function fetchSentArr(){
  // This bootstrapper is fully synchronous; shell out a tiny node fetch to stay sync.
  try {
    const out = require('child_process').execSync(
      'node -e "fetch(process.argv[1]).then(r=>r.json()).then(d=>process.stdout.write(JSON.stringify(d))).catch(e=>process.exit(1))" "' + API + '"',
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const arr = JSON.parse(out);
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    console.log('WARN: 无法从 ' + API + ' 读取句子兜底（' + (e && e.message || e) + '），仅用 encyclopedia 内联句');
    return [];
  }
}
const sentArr = fetchSentArr();
const sentMap = Object.create(null);
for (const o of sentArr) { if (o.word) sentMap[String(o.word).toLowerCase()] = String(o.sentence || ''); }
console.log('DB sentences:', sentArr.filter(o => o.sentence).length);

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

// ---- 7. emit JSON artifacts for DB import (data.js is NO LONGER the data source) ----
// The pages now read from MySQL vocabulary.vocab_word / vocab_category via the backend.
// This bootstrapper no longer writes static/js/data.js. Instead it dumps the merged
// dataset to JSON so it can be imported into the DB by the Python tooling.
const VOCAB_JSON = path.join(__dirname, 'vocab_merge.VOCAB.json');
const CATS_JSON = path.join(__dirname, 'vocab_merge.CATS.json');
fs.writeFileSync(VOCAB_JSON, JSON.stringify(VOCAB, null, 0), 'utf8');
fs.writeFileSync(CATS_JSON, JSON.stringify(CATS, null, 2), 'utf8');
console.log('wrote VOCAB artifact:', VOCAB_JSON, '(' + VOCAB.length + ' rows)');
console.log('wrote CATS artifact :', CATS_JSON, '(' + CATS.length + ' categories)');
console.log('\n下一步（把合并结果灌进数据库，而不是 data.js）：');
console.log('  python3 tools/vocab_merge_apply.py   # 读上面两个 JSON，upsert vocab_word/vocab_category/vocab_subcategory');
