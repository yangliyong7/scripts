// Reproduce freqSemanticSearch's out-of-dict branch exactly:
// Chinese query -> local model embed -> cosine vs precomputed vectors.js -> top English words.
const fs = require('fs');
const path = require('path');
process.chdir(path.resolve(__dirname, '../../src/main/resources/static'));
const { pipeline, env } = require('@xenova/transformers');

env.allowRemoteModels = false; env.allowLocalModels = true; env.useBrowserCache = false;
env.localModelPath = path.join(process.cwd(), 'model') + '/';
env.cacheDir = path.join(__dirname, 'hf-cache');

const API = (process.argv.find(a => a.startsWith('--api=')) || '').slice(6)
  || process.env.VOCAB_API || 'http://localhost:8081/api/vocab/all';
async function fetchVocab() {
  const res = await fetch(API);
  if (!res.ok) throw new Error('GET ' + API + ' -> HTTP ' + res.status);
  const arr = await res.json();
  if (!Array.isArray(arr) || !arr.length) throw new Error('empty vocab from ' + API);
  return arr;
}
function loadVec() {
  const src = fs.readFileSync(path.join(process.cwd(), 'js/vectors.js'), 'utf8');
  const m = src.match(/window\.VOCAB_VEC\s*=\s*(\{[\s\S]*?\});/);
  const o = JSON.parse(m[1]);
  return { dim: o.dim, n: o.n, scale: o.scale, i8: new Int8Array(Buffer.from(o.data, 'base64')) };
}

(async () => {
  const extractor = await pipeline('feature-extraction', 'Xenova/paraphrase-multilingual-MiniLM-L12-v2', { quantized: true });
  const V = await fetchVocab(); const { dim, n, scale, i8 } = loadVec();
  console.log('vocab', V.length, '| vec n', n, 'dim', dim, 'scale', scale);

  const queries = ['皮肤发炎发痒', '价格上涨变贵', '解决处理问题', '非常重要关键', '使数量增加'];
  for (const q of queries) {
    const t = await extractor(q, { pooling: 'mean', normalize: true });
    const qv = t.data;
    const scores = new Array(n);
    for (let i = 0; i < n; i++) { let dot = 0, base = i * dim; for (let d = 0; d < dim; d++) dot += qv[d] * i8[base + d]; scores[i] = dot; }
    const idx = [...Array(n).keys()].sort((a, b) => scores[b] - scores[a]).slice(0, 8);
    console.log('\n搜「' + q + '」→');
    console.log(idx.map(i => '  ' + V[i].word + '  ' + (V[i].meaning || '').slice(0, 18) + '  ' + Math.round(scores[i] / scale * 100) + '%').join('\n'));
  }
})().catch(e => { console.error('FAIL', e.stack || e); process.exit(1); });
