// Generate Int8-quantized multilingual embeddings for all VOCAB meanings -> src/main/resources/static/js/vectors.js
// Slots follow GET /api/vocab/all (vocabulary.vocab_word ORDER BY id ASC), but consumers look vectors up
// BY WORD via the generated `index` map (word -> slot), so slot order is not a correctness dependency.
const fs = require('fs');
const path = require('path');
const { pipeline, env } = require('@xenova/transformers');

// 默认本地优先：离线机器（无外网）也能跑。设 HFLOCAL=1 时优先用本地目录里的模型。
// localModelPath 指向放 Xenova/<model> 的目录（默认 /var/www/vocab/model）。
env.allowLocalModels = process.env.HFLOCAL !== '0';
env.localModelPath = process.env.LOCAL_MODEL_PATH || '/var/www/vocab/model/';
env.useBrowserCache = false;
env.cacheDir = path.join(__dirname, 'hf-cache');

const VOCAB_DIR = path.resolve(__dirname, '../../src/main/resources/static');
const MODEL = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';
const BATCH = 32;
const SCALE = 127;

const API = (process.argv.find(a => a.startsWith('--api=')) || '').slice(6)
  || process.env.VOCAB_API || 'http://localhost:8081/api/vocab/all';

async function loadVocab() {
  const res = await fetch(API);
  if (!res.ok) throw new Error('GET ' + API + ' -> HTTP ' + res.status);
  const arr = await res.json();
  if (!Array.isArray(arr) || !arr.length) throw new Error('empty vocab from ' + API);
  return arr; // [{word, freq, phonetic, meaning, sentence, memo, cat, catLabel, sub, subLabel, c}, ...]
}

(async () => {
  const V = await loadVocab();
  console.log('vocab entries:', V.length, '(from ' + API + ')');
  const extractor = await pipeline('feature-extraction', MODEL);
  console.log('model loaded; embedding', V.length, 'meanings in batches of', BATCH);

  const dim = 384;
  const out = new Int8Array(V.length * dim);
  const t0 = Date.now();
  for (let start = 0; start < V.length; start += BATCH) {
    const batch = V.slice(start, start + BATCH);
    const slice = batch.map(e => (e.meaning || e.word || '').slice(0, 512));
    const res = await extractor(slice, { pooling: 'mean', normalize: true });

    // Flatten whatever the pipeline returns into one numeric array.
    // Single Tensor [batch, dim] -> res.data; array of Tensors -> concat each .data.
    let flat;
    if (Array.isArray(res)) {
      const parts = res.map(r => (r && r.data) ? r.data : r);
      const total = parts.reduce((a, p) => a + p.length, 0);
      flat = new Float32Array(total);
      let off = 0;
      for (const p of parts) { flat.set(p, off); off += p.length; }
    } else if (res && res.data) {
      flat = res.data;
    } else {
      flat = res; // already a flat array of numbers
    }

    const vecs = Math.floor(flat.length / dim);
    if (vecs !== batch.length) {
      throw new Error('batch shape mismatch at start=' + start + ': got ' + vecs +
        ' vectors of dim ' + dim + ' from ' + flat.length + ' floats, expected ' + batch.length +
        '. The model may have returned unpooled [batch,seq,dim]; check pooling option.');
    }
    for (let j = 0; j < vecs; j++) {
      const base = (start + j) * dim;
      const off = j * dim;
      for (let d = 0; d < dim; d++) {
        let v = flat[off + d] || 0;
        let q = Math.round(v * SCALE);
        if (q > 127) q = 127; if (q < -127) q = -127;
        out[base + d] = q;
      }
    }
    const done = Math.min(start + BATCH, V.length);
    if (done % 512 < BATCH || done === V.length) {
      const el = (Date.now() - t0) / 1000;
      console.log('  ' + done + '/' + V.length + '  (' + el.toFixed(0) + 's, ' + (el / done * 1000).toFixed(0) + 'ms/text)');
    }
  }

  // Validate: every vector must be non-zero
  let zeroVecs = 0;
  for (let i = 0; i < V.length; i++) {
    let s = 0; const base = i * dim;
    for (let d = 0; d < dim; d++) { const x = out[base + d]; s += x * x; }
    if (s === 0) zeroVecs++;
  }
  if (zeroVecs > 0) {
    console.error('WARNING: ' + zeroVecs + ' zero vectors after generation — aborting write to avoid corrupt output.');
    process.exit(1);
  }
  console.log('validation: all ' + V.length + ' vectors populated.');

  // Word-keyed index: vectors are aligned by data.js/API order, but the index tells the
  // frontend which slot belongs to which word. So a word's vector survives reordering,
  // id changes or disabled rows without recomputation (frontend looks up by word).
  const idxOf = {};
  for (let i = 0; i < V.length; i++) {
    const k = String(V[i].word || '').toLowerCase();
    if (!k) throw new Error('empty word at index ' + i);
    if (idxOf[k] != null) throw new Error('duplicate word in vocab: ' + k);
    idxOf[k] = i;
  }
  console.log('word index built: ' + Object.keys(idxOf).length + ' entries');

  // base64 (handle >64KB chunks safely)
  const b64 = Buffer.from(out.buffer, out.byteOffset, out.byteLength).toString('base64');
  const banner = '/* VOCAB meaning embeddings — model: ' + MODEL + ' (384-dim, L2-normalized, Int8 x127 quantized). '
    + 'Slots follow GET /api/vocab/all (vocab_word id ASC) but the "index" map (word -> slot) is authoritative: '
    + 'look vectors up by word, not by array position. Generated by tools/vocab/gen_vectors.js. Do not hand-edit. */\n';
  // index: word(lowercase) -> slot index into data. Keeps the flat data array (compact,
  // index-aligned with /api/vocab/all) while letting lookups key on the word.
  const js = banner + 'window.VOCAB_VEC=' + JSON.stringify({ model: MODEL, dim: dim, n: V.length, scale: SCALE, data: b64, index: idxOf }) + ';\n';
  fs.writeFileSync(path.join(VOCAB_DIR, 'js/vectors.js'), js, 'utf8');
  console.log('wrote js/vectors.js  (' + (js.length / 1048576).toFixed(2) + ' MB)');
})().catch(e => { console.error('GEN FAILED:', e && e.stack || e); process.exit(1); });
