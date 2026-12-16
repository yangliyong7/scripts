// Download Xenova/whisper-tiny.en (quantized ONNX + configs/tokenizers) into tools/vocab/hf-cache,
// then copy hf-cache/Xenova/whisper-tiny.en -> src/main/resources/static/model/. Lighter/faster than base.en,
// so live subtitles don't block the main thread (prevents browser freeze).
const path = require('path');
process.chdir(path.resolve(__dirname, '../../src/main/resources/static'));
const { pipeline, env } = require('@xenova/transformers');

env.allowRemoteModels = true;
env.allowLocalModels = false;
env.useBrowserCache = false;
env.cacheDir = path.join(__dirname, 'hf-cache');
env.remoteHost = 'https://hf-mirror.com/';
env.remotePathTemplate = '{model}/resolve/{revision}/';

const MODEL = 'Xenova/whisper-tiny.en';

(async () => {
  console.log('downloading', MODEL, '(quantized) ...');
  const t0 = Date.now();
  const pipe = await pipeline('automatic-speech-recognition', MODEL, { quantized: true });
  console.log('loaded OK in', ((Date.now() - t0) / 1000).toFixed(1), 's');
  const dummy = new Float32Array(16000); // 1s of silence
  const out = await pipe(dummy, { chunk_length_s: 30, stride_length_s: 5 });
  console.log('smoke transcription (silence):', JSON.stringify(out && out.text));
  console.log('DONE — files cached under tools/vocab/hf-cache/' + MODEL);
})().catch(e => { console.error('DOWNLOAD FAILED:', e && e.stack || e); process.exit(1); });
