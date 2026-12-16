// Download Xenova/whisper-base.en (quantized ONNX + configs/tokenizers) into tools/vocab/hf-cache,
// by forcing a real pipeline load. After this, copy hf-cache/Xenova/whisper-base.en -> src/main/resources/static/model/.
const path = require('path');
process.chdir(path.resolve(__dirname, '../../src/main/resources/static'));
const { pipeline, env } = require('@xenova/transformers');

env.allowRemoteModels = true;
env.allowLocalModels = false;
env.useBrowserCache = false;
env.cacheDir = path.join(__dirname, 'hf-cache');
env.remoteHost = 'https://hf-mirror.com/';
env.remotePathTemplate = '{model}/resolve/{revision}/';

const MODEL = 'Xenova/whisper-base.en';

(async () => {
  console.log('downloading', MODEL, '(quantized) ...');
  const t0 = Date.now();
  const pipe = await pipeline('automatic-speech-recognition', MODEL, { quantized: true });
  console.log('loaded OK in', ((Date.now() - t0) / 1000).toFixed(1), 's');
  // sanity: transcribe a tiny silent buffer
  const dummy = new Float32Array(16000); // 1s of silence
  const out = await pipe(dummy, { chunk_length_s: 30, stride_length_s: 5 });
  console.log('smoke transcription (silence):', JSON.stringify(out && out.text));
  console.log('DONE — files cached under tools/vocab/hf-cache/' + MODEL);
})().catch(e => { console.error('DOWNLOAD FAILED:', e && e.stack || e); process.exit(1); });
