#!/usr/bin/env node
/**
 * 一次性 bootstrap：把旧 static/js/vectors.js（base64 int8 + index）灌进 MySQL vocab_vector。
 *
 * 之后向量由后端维护（admin 改释义 → VocabVectorService 单条重算），不需要再跑 gen_vectors.js。
 *
 * 用法（在 scripts/ 下）：
 *   node tools/vocab/import_vectors.js            # 写库（已存在的 word 跳过）
 *   node tools/vocab/import_vectors.js --force    # 已存在的 word 也覆盖
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const VEC = path.join(ROOT, 'src/main/resources/static/js/vectors.js');
const API = process.env.VOCAB_API || 'http://localhost:8081/api/vocab/all';
const FORCE = process.argv.includes('--force');

function sqlStr(v) {
  return '0x' + Buffer.from(String(v), 'utf8').toString('hex');
}

(async () => {
  const src = fs.readFileSync(VEC, 'utf8');
  const m = src.match(/window\.VOCAB_VEC=(\{[\s\S]*\});/);
  if (!m) throw new Error('no window.VOCAB_VEC in ' + VEC);
  const meta = JSON.parse(m[1]);
  const i8 = new Int8Array(Buffer.from(meta.data, 'base64'));
  const dim = meta.dim;
  const index = meta.index || null;
  const n = meta.n;
  if (!index) throw new Error('vectors.js has no "index" map (need word -> slot)');
  const words = Object.keys(index).sort((a, b) => index[a] - index[b]);

  // 取库里所有词的 meaning，算 md5
  const res = await fetch(API);
  if (!res.ok) throw new Error('GET ' + API + ' -> ' + res.status);
  const vocab = await res.json();
  const meaningOf = new Map();
  for (const v of vocab) {
    if (v && v.word) meaningOf.set(String(v.word).toLowerCase(), v.meaning || '');
  }

  const md5 = s => crypto.createHash('md5').update(String(s || ''), 'utf8').digest('hex');

  const parts = ['SET NAMES utf8mb4;', 'START TRANSACTION;'];
  let written = 0, skipped = 0;
  for (const w of words) {
    const slot = index[w];
    const vec = Buffer.from(i8.subarray(slot * dim, (slot + 1) * dim)).toString('hex');
    const meaning = meaningOf.get(w) || '';
    const hash = md5(meaning);
    const verb = FORCE ? 'REPLACE' : 'INSERT IGNORE';
    parts.push(`${verb} INTO vocab_vector (word, dim, model, vec, meaning_hash) VALUES (` +
      `'${w.replace(/'/g, "\\'")}', ${dim}, '${meta.model || 'Xenova/paraphrase-multilingual-MiniLM-L12-v2'}', ` +
      `0x${vec}, '${hash}');`);
    written++;
  }
  parts.push('COMMIT;');
  fs.writeFileSync('/tmp/import_vectors.sql', parts.join('\n'));
  execFileSync('mysql', ['--default-character-set=utf8mb4', 'vocabulary'], {
    input: fs.readFileSync('/tmp/import_vectors.sql'),
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  console.log(`imported ${written} vectors (skipped=${skipped}, force=${FORCE}), dim=${dim}, n=${n}`);
})().catch(e => { console.error('IMPORT FAILED:', e.message); process.exit(1); });
