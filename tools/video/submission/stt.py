"""Transcribe voice/NN_final.wav with word timings (offline, faster-whisper base.en) -> voice/NN_words.json."""
import json
from pathlib import Path
import subprocess
import numpy as np
from faster_whisper import WhisperModel

FF = str(Path.home() / "iehl-video/build/bin/ffmpeg")


def pcm16k(path):
    b = subprocess.run([FF, "-hide_banner", "-loglevel", "error", "-i", str(path), "-ac", "1", "-ar", "16000",
                        "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(b, dtype=np.float32).copy()

V = Path.home() / "iehl-video/voice"
m = WhisperModel("base.en", device="cpu", compute_type="int8")
for n in range(1, 10):
    segs, _ = m.transcribe(pcm16k(V / f"{n:02d}_final.wav"), word_timestamps=True, beam_size=5, vad_filter=False,
                           initial_prompt="SourceMark, IBM Bob, the Guardian, mosquito post.")
    words = [{"w": w.word.strip(), "s": round(w.start, 2), "e": round(w.end, 2)} for s in segs for w in s.words]
    (V / f"{n:02d}_words.json").write_text(json.dumps(words, indent=0))
    print(n, " ".join(w["w"] for w in words))
