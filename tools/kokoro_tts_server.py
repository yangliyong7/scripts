#!/usr/bin/env python3
"""kokoro_tts_server.py — 本地 Kokoro TTS 常驻服务（把整句变成一段真人感语音）

为什么需要它：
  有道 dictvoice 对**整句**基本都返回 500，只能逐词拼，听感很差（用户已否决）。
  Kokoro-82M 是本地离线神经 TTS，整句一次合成，效果接近真人，无需联网。

用法:
  python3 tools/kokoro_tts_server.py [--port 8099] [--voice af_heart] [--speed 1.0]

接口:
  GET /tts?text=<urlencoded>&voice=af_heart&speed=1.0
      -> 200 audio/mpeg （整句一次合成；磁盘缓存命中时是毫秒级）
  GET /health -> {"ok":true,"ready":true}
"""
import argparse
import hashlib
import json
import os
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL_DIR = os.path.join(BASE, "models", "kokoro")
MODEL = os.path.join(MODEL_DIR, "kokoro-v1.0.fp16.onnx")
VOICES = os.path.join(MODEL_DIR, "voices.bin")
CACHE_DIR = os.environ.get("KOKORO_CACHE_DIR", "/var/www/vocab/audio")
DEFAULT_VOICE = "af_heart"
MAX_TEXT = 400

_model = None
_model_lock = threading.Lock()


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def get_model():
    global _model
    if _model is None:
        with _model_lock:
            if _model is None:
                from kokoro_onnx import Kokoro
                t0 = time.time()
                _model = Kokoro(MODEL, VOICES)
                log("kokoro model loaded in %.2fs" % (time.time() - t0))
    return _model


def cache_path(text, voice, speed):
    key = "%s|%.2f|%s" % (voice, float(speed), text)
    h = hashlib.sha1(key.encode("utf-8")).hexdigest()
    return os.path.join(CACHE_DIR, h + ".mp3"), h


def synth_mp3(text, voice, speed):
    """合成整句 -> mp3 bytes（带磁盘缓存）。"""
    speed = float(speed)
    path, h = cache_path(text, voice, speed)
    if os.path.exists(path) and os.path.getsize(path) > 200:
        with open(path, "rb") as f:
            return f.read(), True

    k = get_model()
    audio, sr = k.create(text, voice=voice, speed=float(speed), lang="en-us")
    if audio is None or len(audio) == 0:
        raise RuntimeError("empty audio")

    # float32 [-1,1] -> s16le wav -> ffmpeg mp3（64kbps 单声道足够清晰，体积小）
    import numpy as np
    pcm = (np.clip(audio, -1.0, 1.0) * 32767).astype(np.int16).tobytes()
    wav = (b"RIFF" + (36 + len(pcm)).to_bytes(4, "little") + b"WAVEfmt " +
           (16).to_bytes(4, "little") + (1).to_bytes(2, "little") +
           (1).to_bytes(2, "little") + sr.to_bytes(4, "little") +
           (sr * 2).to_bytes(4, "little") + (2).to_bytes(2, "little") +
           (16).to_bytes(2, "little") + b"data" + len(pcm).to_bytes(4, "little") + pcm)

    proc = subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "wav", "-i", "pipe:0",
         "-codec:a", "libmp3lame", "-b:a", "64k", "-ac", "1", "-f", "mp3", "pipe:1"],
        input=wav, capture_output=True)
    if proc.returncode != 0 or len(proc.stdout) < 200:
        raise RuntimeError("ffmpeg failed: " + proc.stderr.decode("utf-8", "ignore")[:200])
    mp3 = proc.stdout

    try:
        os.makedirs(CACHE_DIR, exist_ok=True)
        tmp = path + ".tmp"
        with open(tmp, "wb") as f:
            f.write(mp3)
        os.replace(tmp, path)
    except Exception as e:
        log("cache write failed:", e)
    return mp3, False


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        pass

    def _send(self, code, ctype, body):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "public, max-age=2592000")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        try:
            self.wfile.write(body)
        except BrokenPipeError:
            pass

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/health":
            body = json.dumps({"ok": True, "ready": _model is not None}).encode()
            return self._send(200, "application/json", body)

        if u.path == "/tts":
            qs = parse_qs(u.query)
            text = (qs.get("text") or [""])[0].strip()
            voice = (qs.get("voice") or [DEFAULT_VOICE])[0]
            try:
                speed = float((qs.get("speed") or ["1.0"])[0])
            except ValueError:
                speed = 1.0
            speed = min(2.0, max(0.5, speed))
            if not text:
                return self._send(400, "application/json", b'{"error":"missing text"}')
            if len(text) > MAX_TEXT:
                text = text[:MAX_TEXT]
            t0 = time.time()
            try:
                mp3, hit = synth_mp3(text, voice, speed)
            except Exception as e:
                log("synth failed:", e)
                return self._send(500, "application/json",
                                  json.dumps({"error": str(e)[:200]}).encode())
            log("tts %.1fs %s %s" % (time.time() - t0, "HIT" if hit else "gen", text[:48]))
            return self._send(200, "audio/mpeg", mp3)

        self._send(404, "application/json", b'{"error":"not found"}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8099)
    ap.add_argument("--host", default="127.0.0.1")
    args = ap.parse_args()
    log("starting kokoro tts on %s:%d  cache=%s" % (args.host, args.port, CACHE_DIR))
    try:
        get_model()  # 预热，避免第一个请求等模型加载
    except Exception as e:
        log("warmup failed (will retry on demand):", e)
    srv = ThreadingHTTPServer((args.host, args.port), Handler)
    srv.daemon_threads = True
    srv.serve_forever()


if __name__ == "__main__":
    main()
