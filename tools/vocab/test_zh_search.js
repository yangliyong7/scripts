// Reproduce freqSemanticSearch's out-of-dict branch exactly:
// Chinese query -> local model embed -> cosine vs precomputed vectors (/api/vocab/vectors) -> top English words.
const fs = require('fs');
const path = require('path');
process.chdir(path.resolve(__dirname, '../../src/main/resources/static'));
const { pipeline, env } = require('@xenova/transformers');

env.allowRemoteModels = false; env.allowLocalModels = true; env.useBrowserCache = false;
env.localModelPath = process.env.LOCAL_MODEL_PATH || '/var/www/vocab/model/';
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
async function loadVec() {
  // 向量已存库：从后端接口取（结构与原 vectors.js 同构，含 word->slot 的 index）
  const VEC_API = process.env.VEC_API || 'http://localhost:8081/api/vocab/vectors';
  const res = await fetch(VEC_API);
  if (!res.ok) throw new Error('GET ' + VEC_API + ' -> HTTP ' + res.status);
  const o = await res.json();
  return { dim: o.dim, n: o.n, scale: o.scale, index: o.index, i8: new Int8Array(Buffer.from(o.data, 'base64')) };
}

(async () => {
  const extractor = await pipeline('feature-extraction', 'Xenova/paraphrase-multilingual-MiniLM-L12-v2', { quantized: true });
  const V = await fetchVocab(); const { dim, n, scale, index, i8 } = await loadVec();
  console.log('vocab', V.length, '| vec n', n, 'dim', dim, 'scale', scale);

  const queries = ['皮肤发炎发痒', '价格上涨变贵', '解决处理问题', '非常重要关键', '使数量增加'];
  for (const q of queries) {
    const t = await extractor(q, { pooling: 'mean', normalize: true });
    const qv = t.data;
    const scores = new Array(n);
    for (let i = 0; i < n; i++) {
      const slot = index[String(V[i] && V[i].word || '').toLowerCase()];
      if (slot == null) { scores[i] = -1e9; continue; }
      let dot = 0, base = slot * dim; for (let d = 0; d < dim; d++) dot += qv[d] * i8[base + d];
      scores[i] = dot;
    }
    const idx = [...Array(n).keys()].sort((a, b) => scores[b] - scores[a]).slice(0, 8);
    console.log('\n搜「' + q + '」→');
    console.log(idx.map(i => '  ' + V[i].word + '  ' + (V[i].meaning || '').slice(0, 18) + '  ' + Math.round(scores[i] / scale * 100) + '%').join('\n'));
  }
})().catch(e => { console.error('FAIL', e.stack || e); process.exit(1); });
