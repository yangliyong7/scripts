/* gen_extras.js
 * Reads the vocabulary from the DB via GET /api/vocab/all (window.VOCAB order,
 * vocab_word id ASC) + js/roots.js (window.VOCAB_ROOTS),
 * and emits js/extras.js (window.VOCAB_EXTRAS) with six derived dimensions:
 *   wordFamilies, confusables, chinglish, stress, zipf, heatmap
 * Usage: node tools/vocab/gen_extras.js [--api=http://localhost:8081/api/vocab/all]
 *   (or set VOCAB_API env). Requires the Spring Boot app running on :8081.
 * Regenerate after the DB vocab / roots.js change.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../src/main/resources/static');
const JS = path.join(ROOT, 'js');

global.window = {};
require(path.join(JS, 'roots.js'));
const ROOTS = global.window.VOCAB_ROOTS || {};

let VOCAB = [];
let byWord = {};

const API = (process.argv.find(a => a.startsWith('--api=')) || '').slice(6)
  || process.env.VOCAB_API || 'http://localhost:8081/api/vocab/all';
async function fetchVocab() {
  const res = await fetch(API);
  if (!res.ok) throw new Error('GET ' + API + ' -> HTTP ' + res.status);
  const arr = await res.json();
  if (!Array.isArray(arr) || !arr.length) throw new Error('empty vocab from ' + API);
  return arr;
}

/* ---------- 1. Word Family Web (from roots groups + suffixGroups) ---------- */
function buildWordFamilies() {
  const all = [].concat(ROOTS.groups || [], ROOTS.suffixGroups || []);
  all.sort((a, b) => b.count - a.count);
  const top = all.slice(0, 18);
  const nodes = [];
  const links = [];
  const seen = {};
  top.forEach((g, gi) => {
    const rid = 'R:' + g.form + ':' + gi;
    nodes.push({
      id: rid, name: g.form + ' (' + g.count + ')', value: g.count,
      category: g.type === 'suffix' ? 2 : (g.type === 'prefix' ? 1 : 0),
      symbolSize: Math.max(26, Math.min(64, Math.sqrt(g.count) * 5)),
      gloss: g.gloss || ''
    });
    (g.words || []).slice(0, 14).forEach(w => {
      const wid = w.toLowerCase();
      if (!seen[wid]) {
        seen[wid] = 1;
        const cat = (byWord[wid] && byWord[wid].cat) || '';
        nodes.push({ id: wid, name: w, category: 3, symbolSize: 12, cat });
      }
      links.push({ source: rid, target: wid });
    });
  });
  return { nodes, links };
}

/* ---------- 2. Confusable pairs (curated; enriched with data if present) ---------- */
const CONFUSABLES = [
  ['accept','except','接受 / 同意','除去，除了…之外','accept=动词"收下"；except=介词"除…外"。'],
  ['affect','effect','影响(动词)','效果/影响(名词)','aEffect 是名词，aAffect 是动词。'],
  ['advice','advise','建议(不可数名词)','建议(动词)','拼写: -ce 名词, -se 动词。'],
  ['among','between','三者及以上之间','两者之间','between 两方，among 多方。'],
  ['besides','beside','除…之外(还)','在…旁边','besides 多一个 s 表"加上"。'],
  ['economic','economical','经济(学)的','节约的','economical = 划算、省。'],
  ['historical','historic','有历史意义的','历史上的/有关历史的','historic event 重大事件。'],
  ['imply','infer','暗示','推断','说话者 imply，听话者 infer。'],
  ['later','latter','后来','后者','former…latter 前者…后者。'],
  ['loose','lose','松的','丢失','loose 两个 o，形容词。'],
  ['principal','principle','校长/主要的','原则','a principal rule 校长(比喻)。'],
  ['personal','personnel','个人的','人事(员工)','personnel 双 n。'],
  ['stationary','stationery','静止的','文具','e = 信封(文具)。'],
  ['respectful','respective','恭敬的','各自的','reSPectful 有 p 才"敬"。'],
  ['sensible','sensitive','明智的','敏感的','senSIble 理性，senSItive 感性。'],
  ['cite','site','引用','地点','同音不同义。'],
  ['quote','quota','引用','配额','quota 是定额。'],
  ['continual','continuous','间断性地持续','不间断地持续','continuous 中间不停。'],
  ['electric','electrical','用电的','有关电学的','electric car 电动车。'],
  ['considerable','considerate','相当大的','体贴的','considerATE 体贴。'],
  ['credulous','credible','轻信的','可信的','credible source 可靠来源。'],
  ['dramatic','dramat','戏剧的(误拼)','—','正确是 dramatic / theatrical。'],
  ['instinct','instinctive','本能','本能的','别把 instinct 当形容词。'],
  ['practise','practice','练习(动词,英)','练习(名词)','美式都拼 practice。'],
  ['prophecy','prophesy','预言(名词)','预言(动词)','重音不同。']
];
function buildConfusables() {
  return CONFUSABLES.map(c => {
    const A = byWord[c[0].toLowerCase()], B = byWord[c[1].toLowerCase()];
    return {
      a: c[0], b: c[1], aMean: c[2], bMean: c[3], tip: c[4],
      aSent: A ? A.sentence : '', bSent: B ? B.sentence : '',
      inLib: (A ? 1 : 0) + (B ? 1 : 0)
    };
  }).sort((x, y) => y.inLib - x.inLib);
}

/* ---------- 3. Chinglish errors (curated) ---------- */
const CHINGLISH = [
  ['I very like it.','I really like it.','very 不能修饰动词，用 really 或 like … very much。','我很喜欢它。'],
  ['open the light','turn on the light','灯/水龙头用 turn on，不是 open。','开灯'],
  ['play phone / play the mobile','use the phone / scroll on my phone','play 后接"游戏/乐器"，接设备不地道。','玩手机'],
  ['There have many people.','There are many people.','表"有"用 there are，不用 have。','人很多'],
  ['I agree you.','I agree with you.','agree with sb. 需介词。','我同意你'],
  ['discuss about sth','discuss sth','discuss 是及物动词，不加 about。','讨论某事'],
  ['marry with sb','marry sb','marry 直接接人。','和某人结婚'],
  ['Although…but…','Although… (去掉 but)','although 与 but 不同时用。','虽然…但是…'],
  ['Because…so…','Because… (去掉 so)','because 与 so 不同时用。','因为…所以…'],
  ['I am agree.','I agree.','agree 是动词，不加 am。','我同意'],
  ['He is more taller than me.','He is taller than me.','比较级不叠加 more。','他比我高'],
  ['I have 20 years old.','I am 20 (years old).','年龄用 be，不用 have。','我20岁'],
  ['She is good in English.','She is good at English.','be good at 固定搭配。','她英语好'],
  ['My body is healthy.','I am (in good) health.','身体用 I，body 指"躯体"。','我身体好'],
  ['learn knowledge','gain / acquire knowledge','knowledge 常与 acquire/gain 搭配。','获取知识'],
  ['big rain / heavy snow 说 big snow','heavy rain / heavy snow','雨雪大用 heavy。','大雨'],
  ['How to say this?','How do you say this?','疑问句需主语+助动词。','这怎么说?'],
  ['I very much like travelling.','I like travelling very much.','very much 放句末。','我非常喜欢旅行'],
  ['Wear a hat to prevent the sun.','…to protect yourself from the sun.','prevent the sun 不地道。','戴帽防晒'],
  ['Your English is very good. — No, no.','Thank you!','英语答夸奖别直译"哪里哪里"。','回应夸奖'],
  ["I'm so boring.", "I'm so bored.", 'boring=令人烦，bored=感到无聊。', '我好无聊'],
  ['The news is exciting.', "I'm very excited.", '注意 -ed/-ing 区别：-ed 修饰人，-ing 修饰物。', '—'],
  ['Can you tell me where is the bank?','…where the bank is?','宾语从句用陈述语序。','问路'],
  ['He said me.','He told me. / He said to me.','say 不直接接人，tell 才接。','他告诉我']
];
function buildChinglish() {
  return CHINGLISH.map(r => ({ wrong: r[0], right: r[1], note: r[2], zh: r[3] }));
}

/* ---------- 4. Stress patterns (from phonetic IPA marks) ---------- */
function countSyllables(phon) {
  const groups = phon.replace(/[ˈˌ]/g, '').match(/[aeiouəɛæɒɔʊɪuːɜ]/g);
  return groups ? groups.length : 0;
}
function buildStress() {
  const pos = { initial: 0, medial: 0, final: 0 };
  const syllDist = { 1: 0, 2: 0, 3: 0, 4: 0, '5+': 0 };
  const examples = { initial: [], medial: [], final: [] };
  const nounVerb = []; // words with stress shift examples
  VOCAB.forEach(v => {
    if (!v.phonetic || !/[ˈˌ]/.test(v.phonetic)) return;
    const p = v.phonetic;
    const idx = p.indexOf('ˈ');
    if (idx < 0) return;
    const before = p.slice(0, idx);
    const sylBefore = countSyllables(before);
    const total = countSyllables(p);
    if (total === 0) return;
    let bucket;
    if (sylBefore <= 0) { bucket = 'initial'; }
    else if (sylBefore >= total - 1) { bucket = 'final'; }
    else { bucket = 'medial'; }
    pos[bucket]++;
    if (examples[bucket].length < 8) examples[bucket].push(v.word);
    const kb = total >= 5 ? '5+' : String(total);
    syllDist[kb]++;
  });
  return { pos, syllDist, examples, covered: pos.initial + pos.medial + pos.final };
}

/* ---------- 5. Zipf curve (estimated difficulty/frequency proxy) ---------- */
/* No real corpus frequency in data.js, so we build a transparent proxy score:
   shorter + more common letters + belongs to a big root family => more frequent.
   Then sort into Zipf-like ranks and bucket by CEFR-ish bands.            */
function scoreAllWords() {
  const famSize = {};
  [].concat(ROOTS.groups || [], ROOTS.suffixGroups || []).forEach(g => {
    (g.words || []).forEach(w => { famSize[w.toLowerCase()] = (famSize[w.toLowerCase()] || 0) + g.count; });
  });
  const COMMON = 'etaoinshrdlucmfwypvbgkjqxz';
  const scored = VOCAB.filter(v => v.word && !/\s/.test(v.word)).map(v => {
    const w = v.word.toLowerCase();
    const lenPenalty = Math.pow(w.length, 1.6);
    let letterScore = 0;
    for (const ch of w) letterScore += (COMMON.indexOf(ch) >= 0 ? 2 : 1);
    const famBoost = famSize[w] ? Math.min(60, famSize[w]) : 0;
    const score = (letterScore * 3 + famBoost) / lenPenalty * 100;
    return { word: v.word, score, len: w.length };
  }).sort((a, b) => b.score - a.score);
  return { famSize, scored };
}
function buildZipf() {
  const { scored } = scoreAllWords();
  const N = scored.length;
  const step = Math.max(1, Math.floor(N / 300)); // sample ~300 points
  const points = [];
  for (let i = 0; i < N; i += step) {
    points.push([i + 1, scored[i].score, scored[i].word]);
  }
  if (points[points.length - 1][0] !== N) points.push([N, scored[N - 1].score, scored[N - 1].word]);

  const bands = [
    { name: '高频 (top 5%)', count: Math.round(N * 0.05) },
    { name: '次高频 (5-20%)', count: Math.round(N * 0.15) },
    { name: '中频 (20-50%)', count: Math.round(N * 0.30) },
    { name: '低频 (50-80%)', count: Math.round(N * 0.30) },
    { name: '罕见 (top 80%+)', count: N - Math.round(N * 0.80) }
  ];
  return { total: N, points, bands };
}

/* ---------- 5b. Word cloud (top words by the same proxy score) ---------- */
function buildWordCloud() {
  const { scored } = scoreAllWords();
  const top = scored.slice(0, 50);
  const max = top.length ? top[0].score : 1;
  return top.map(s => ({ name: s.word, value: Math.max(4, Math.round(s.score / max * 100)) }));
}

/* ---------- 6. Collocation heatmap (category × preposition) ---------- */
const PREPS = new Set(['about','above','across','after','against','along','among','around','as','at','before','behind','below','beneath','beside','between','beyond','by','despite','down','during','except','for','from','in','into','like','near','of','off','on','onto','over','past','per','since','through','to','toward','towards','under','until','up','upon','via','with','within','without']);
const SKIP = new Set(['a','an','the','his','her','their','its','our','my','your','this','that','some','any','no','very','more','most']);
function buildHeatmap() {
  const catLabel = {};
  const tally = {};
  const prepTotals = {};
  VOCAB.forEach(v => {
    if (!v.word || !v.sentence) return;
    catLabel[v.cat] = v.catLabel || v.cat;
    const kw = v.word.toLowerCase().split(/\s+/)[0];
    const tokens = v.sentence.toLowerCase().replace(/[^a-z' ]/g, ' ').split(/\s+/).filter(Boolean);
    let idx = tokens.indexOf(kw);
    if (idx === -1) { idx = tokens.findIndex(t => t.indexOf(kw) === 0); }
    if (idx === -1) return;
    let j = idx + 1, skipped = 0, prep = null;
    while (j < tokens.length && skipped < 3) {
      const t = tokens[j].replace(/[^a-z']/g, '');
      if (!t) { j++; continue; }
      if (PREPS.has(t)) { prep = t; break; }
      if (SKIP.has(t)) { j++; skipped++; continue; }
      break;
    }
    if (!prep) return;
    const key = v.cat + '|' + prep;
    tally[key] = (tally[key] || 0) + 1;
    prepTotals[prep] = (prepTotals[prep] || 0) + 1;
  });
  // top 26 cats by any hit, top 14 preps
  const cats = Object.keys(catLabel).filter(c => Object.keys(tally).some(k => k.indexOf(c + '|') === 0));
  cats.sort((a, b) => {
    const sa = Object.keys(tally).filter(k => k.indexOf(a + '|') === 0).reduce((s, k) => s + tally[k], 0);
    const sb = Object.keys(tally).filter(k => k.indexOf(b + '|') === 0).reduce((s, k) => s + tally[k], 0);
    return sb - sa;
  });
  const topCats = cats.slice(0, 20);
  const topPreps = Object.keys(prepTotals).sort((a, b) => prepTotals[b] - prepTotals[a]).slice(0, 14);
  const data = [];
  topCats.forEach((c, yi) => {
    topPreps.forEach((p, xi) => {
      const v = tally[c + '|' + p] || 0;
      if (v) data.push([xi, yi, v]);
    });
  });
  return {
    cats: topCats.map(c => catLabel[c]),
    preps: topPreps,
    data,
    total: Object.values(tally).reduce((a, b) => a + b, 0)
  };
}

/* ---------- 7. Category hierarchy (cat -> sub -> count) for Sunburst ---------- */
function buildHierarchy() {
  const catMap = {}, catLabel = {};
  VOCAB.forEach(v => {
    if (!v || !v.cat) return;
    catLabel[v.cat] = v.catLabel || v.cat;
    const sub = v.subLabel || v.sub || '其他';
    (catMap[v.cat] = catMap[v.cat] || {});
    catMap[v.cat][sub] = (catMap[v.cat][sub] || 0) + 1;
  });
  const arr = Object.keys(catMap).map(c => {
    const children = Object.keys(catMap[c])
      .map(s => ({ name: s, value: catMap[c][s] }))
      .sort((a, b) => b.value - a.value);
    const total = children.reduce((s, x) => s + x.value, 0);
    return { name: catLabel[c], total, children: children.slice(0, 12) };
  }).filter(x => x.total >= 20).sort((a, b) => b.total - a.total).slice(0, 26);
  return arr;
}

/* ---------- 8. Affix composition flow (type -> form -> word) for Sankey ---------- */
function buildSankey() {
  const all = [].concat(ROOTS.groups || [], ROOTS.suffixGroups || []);
  all.sort((a, b) => b.count - a.count);
  const TYPE = { root: '词根', prefix: '前缀', suffix: '后缀' };
  const nodes = [], links = [], nodeSeen = {}, wordSeen = {};
  const addNode = n => { if (!nodeSeen[n]) { nodeSeen[n] = 1; nodes.push({ name: n }); } };
  all.slice(0, 10).forEach(g => {
    const tname = TYPE[g.type] || g.type;
    const fname = g.form;
    if (tname === fname) return;                 // avoid self loop
    addNode(tname); addNode(fname);
    let wc = 0;
    (g.words || []).forEach(w => {
      if (wc >= 3) return;
      const wl = String(w).toLowerCase();
      if (wordSeen[wl] || nodeSeen[wl]) return;  // dedup + avoid name clash with a form
      wordSeen[wl] = 1; wc++;
      addNode(w);
      links.push({ source: fname, target: w, value: 1 });
    });
    if (wc > 0) links.push({ source: tname, target: fname, value: wc });
  });
  return { nodes, links };
}

/* ---------- 9. Per-category length / syllable distribution for Boxplot ---------- */
function syllOf(v) {
  if (v.phonetic) { const n = countSyllables(v.phonetic); if (n > 0) return n; }
  const w = String(v.word || '').toLowerCase();
  const m = w.match(/[aeiouy]+/g);
  let n = m ? m.length : 0;
  if (/[^aeiou]e$/.test(w) && n > 1) n--;
  return Math.max(1, n);
}
function quant(s, p) { const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (i - lo); }
function fiveNum(arr) {
  if (!arr || !arr.length) return null;
  const s = arr.slice().sort((a, b) => a - b);
  return [s[0], quant(s, .25), quant(s, .5), quant(s, .75), s[s.length - 1]].map(x => Math.round(x * 10) / 10);
}
function buildBoxplot() {
  const lens = {}, syls = {}, label = {};
  VOCAB.forEach(v => {
    if (!v || !v.cat || !v.word || /\s/.test(v.word)) return;
    label[v.cat] = v.catLabel || v.cat;
    (lens[v.cat] = lens[v.cat] || []).push(v.word.length);
    (syls[v.cat] = syls[v.cat] || []).push(syllOf(v));
  });
  const cats = Object.keys(lens).filter(c => lens[c].length >= 15)
    .sort((a, b) => lens[b].length - lens[a].length).slice(0, 14);
  const names = [], length = [], syll = [], counts = [];
  cats.forEach(c => {
    const L = fiveNum(lens[c]), S = fiveNum(syls[c]);
    if (L && S) { names.push(label[c]); length.push(L); syll.push(S); counts.push(lens[c].length); }
  });
  return { cats: names, length, syll, counts };
}

(async () => {
  VOCAB = await fetchVocab();
  byWord = {};
  VOCAB.forEach(v => { if (v && v.word) byWord[v.word.toLowerCase()] = v; });
  console.log('vocab loaded from API:', VOCAB.length, 'entries');

  const OUT = {
    generatedAt: new Date().toISOString().slice(0, 10),
    wordFamilies: buildWordFamilies(),
    confusables: buildConfusables(),
    chinglish: buildChinglish(),
    stress: buildStress(),
    zipf: buildZipf(),
    wordCloud: buildWordCloud(),
    heatmap: buildHeatmap(),
    hierarchy: buildHierarchy(),
    sankey: buildSankey(),
    boxplot: buildBoxplot()
  };

  const header = '/* AUTO-GENERATED by tools/vocab/gen_extras.js — do not edit by hand.\n   Regenerate: node tools/vocab/gen_extras.js (reads /api/vocab/all) */\n';
  fs.writeFileSync(path.join(JS, 'extras.js'), header + 'window.VOCAB_EXTRAS=' + JSON.stringify(OUT) + ';', 'utf8');

  console.log('Wrote js/extras.js');
  console.log('  wordFamilies nodes/links:', OUT.wordFamilies.nodes.length, '/', OUT.wordFamilies.links.length);
  console.log('  confusables:', OUT.confusables.length);
  console.log('  chinglish:', OUT.chinglish.length);
  console.log('  stress covered:', OUT.stress.covered);
  console.log('  zipf points/total:', OUT.zipf.points.length, '/', OUT.zipf.total);
  console.log('  wordCloud words:', OUT.wordCloud.length);
  console.log('  heatmap cells:', OUT.heatmap.data.length, '| cats:', OUT.heatmap.cats.length, '| preps:', OUT.heatmap.preps.length);
  console.log('  hierarchy cats:', OUT.hierarchy.length, '| subs total:', OUT.hierarchy.reduce((s, c) => s + c.children.length, 0));
  console.log('  sankey nodes/links:', OUT.sankey.nodes.length, '/', OUT.sankey.links.length);
  console.log('  boxplot cats:', OUT.boxplot.cats.length);
})().catch(e => { console.error('GEN_EXTRAS FAILED:', e && e.stack || e); process.exit(1); });
