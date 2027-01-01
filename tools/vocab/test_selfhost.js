// Smoke test: load the SELF-HOSTED model from src/main/resources/static/model (no network),
// embed a Chinese query, and verify it produces a sane 384-dim normalized vector.
const path = require('path');
process.chdir(path.resolve(__dirname, '../../src/main/resources/static'));
const { pipeline, env } = require('@xenova/transformers');

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.useBrowserCache = false;
env.localModelPath = process.env.LOCAL_MODEL_PATH || '/var/www/vocab/model/';
env.cacheDir = path.join(__dirname, 'hf-cache');

const MODEL = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';

const API = (process.argv.find(a => a.startsWith('--api=')) || '').slice(6)
  || process.env.VOCAB_API || 'http://localhost:8081/api/vocab/all';
async function fetchVocab() {
  const res = await fetch(API);
  if (!res.ok) throw new Error('GET ' + API + ' -> HTTP ' + res.status);
  const arr = await res.json();
  if (!Array.isArray(arr) || !arr.length) throw new Error('empty vocab from ' + API);
  return arr;
}

(async () => {
  console.log('localModelPath =', env.localModelPath);
  const t0 = Date.now();
  const extractor = await pipeline('feature-extraction', MODEL, { quantized: true });
  console.log('model loaded in', ((Date.now() - t0) / 1000).toFixed(1), 's  (OFFLINE, no HF/jsdelivr)');

  const V = await fetchVocab();
  const q = '皮肤发炎发痒';
  const t = await extractor(q, { pooling: 'mean', normalize: true });
  const v = t.data;
  let norm = 0; for (let i = 0; i < v.length; i++) norm += v[i] * v[i];
  console.log('query:', q, '| dim =', v.length, '| L2 =', Math.sqrt(norm).toFixed(4));

  // brute cosine against all meanings (float, unquantized reference)
  const scored = V.map((e, i) => ({ i, w: e.word, m: e.meaning || '' }));
  // need their vectors; recompute quickly is expensive — instead rank by re-embedding top sample meanings
  // cheap check: just ensure the pipeline returned a finite normalized vector of the right size
  const ok = v.length === 384 && isFinite(norm) && Math.abs(Math.sqrt(norm) - 1) < 0.02;
  console.log(ok ? 'PASS: model embeds Chinese offline, 384-dim, L2-normalized.' : 'FAIL: unexpected vector');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error('SMOKE FAILED:', e && e.stack || e); process.exit(1); });
