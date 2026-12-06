"""Narration and background music for the walkthrough video.

Written by Claude (Anthropic). Demo tooling, not product code.

  synth:  python tools/demo/audio.py synth --out <out>
          Speaks every line of tools/demo/narration.json with Piper (a local text-to-speech model; the
          voice is en_US-ljspeech-high, trained on the public-domain LJ Speech dataset) and writes
          <out>/narration/<id>.wav (48 kHz mono) and durations.json. The recorder reads the durations
          and gives each line the time it needs.
  mix:    used by record_demo.py: places the spoken lines on the video's timeline, adds a music bed
          and writes the final file. The music is generated here from sine waves (no third-party asset)
          and is turned down while a line is spoken.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
RATE = 48000
VOICE = Path.home() / "iehl-demo" / "tts" / "en_US-ljspeech-high.onnx"


def ffmpeg_exe():
    import shutil
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def read_wav(path: Path) -> np.ndarray:
    with wave.open(str(path)) as w:
        assert w.getframerate() == RATE and w.getnchannels() == 1 and w.getsampwidth() == 2, path
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0


def write_wav(path: Path, stereo: np.ndarray):
    data = np.clip(stereo, -1.0, 1.0)
    with wave.open(str(path), "w") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((data * 32767.0).astype(np.int16).tobytes())


def synth(out: Path, voice: Path = VOICE, length_scale: float = 1.04):
    lines = json.loads((HERE / "narration.json").read_text())
    ndir = out / "narration"
    ndir.mkdir(parents=True, exist_ok=True)
    ff = ffmpeg_exe()
    durations = {}
    for key, text in lines.items():
        raw = ndir / f"{key}_raw.wav"
        subprocess.run([sys.executable, "-m", "piper", "-m", str(voice), "-f", str(raw),
                        "--length-scale", str(length_scale), "--sentence-silence", "0.28"],
                       input=text.encode(), check=True, capture_output=True)
        dst = ndir / f"{key}.wav"
        subprocess.run([ff, "-hide_banner", "-loglevel", "error", "-y", "-i", str(raw), "-ar", str(RATE), "-ac", "1",
                        "-af", "loudnorm=I=-18:TP=-2:LRA=7", str(dst)], check=True)
        raw.unlink()
        durations[key] = {"text": text, "dur": round(len(read_wav(dst)) / RATE, 2)}
    (ndir / "durations.json").write_text(json.dumps(durations, indent=1))
    total = sum(v["dur"] for v in durations.values())
    print(f"{len(durations)} lines spoken, {total:.1f} s in all -> {ndir}")
    return durations


# ---------------------------------------------------------------- music (generated, no third-party asset)

def note(n: float) -> float:
    """Frequency of MIDI note n."""
    return 440.0 * 2 ** ((n - 69) / 12)


def music_bed(seconds: float, seed: int = 7) -> np.ndarray:
    """A quiet ambient bed: slow pad chords with a soft plucked note on each beat. Stereo, float32."""
    n = int(seconds * RATE)
    t = np.arange(n) / RATE
    rng = np.random.default_rng(seed)
    chords = [(48, 55, 64, 71), (45, 52, 60, 67), (41, 48, 57, 64), (43, 50, 59, 66)]  # Cmaj7 Am7 Fmaj7 G6-ish
    bar = 6.0
    left = np.zeros(n, dtype=np.float32)
    right = np.zeros(n, dtype=np.float32)
    for k in range(int(seconds / bar) + 2):
        chord = chords[k % len(chords)]
        start = k * bar - 1.5
        env = np.clip((t - start) / 2.5, 0, 1) * np.clip((start + bar + 2.5 - t) / 2.5, 0, 1)
        env = env * env * (3 - 2 * env)
        if not env.any():
            continue
        for i, m in enumerate(chord):
            f = note(m)
            detune = 1 + 0.0015 * (i - 1.5)
            tone = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * 2 * f * t + 0.3)
                    + 0.5 * np.sin(2 * np.pi * f * detune * t + i))
            pan = 0.35 + 0.1 * i
            left += (env * tone * (1 - pan) * 0.05).astype(np.float32)
            right += (env * tone * pan * 0.05).astype(np.float32)
    beat = bar / 4
    for b in range(int(seconds / beat)):
        chord = chords[int(b * beat / bar) % len(chords)]
        m = chord[rng.integers(1, 4)] + 12
        s0 = int(b * beat * RATE)
        length = min(int(1.6 * RATE), n - s0)
        if length <= 0:
            break
        tt = np.arange(length) / RATE
        pluck = np.sin(2 * np.pi * note(m) * tt) * np.exp(-tt * 3.2) * np.clip(tt / 0.01, 0, 1) * 0.06
        pan = 0.3 + 0.4 * rng.random()
        left[s0:s0 + length] += (pluck * (1 - pan)).astype(np.float32)
        right[s0:s0 + length] += (pluck * pan).astype(np.float32)
    out = np.stack([left, right], axis=1)
    peak = float(np.abs(out).max()) or 1.0
    out *= 0.5 / peak
    fade = np.clip(t / 2.0, 0, 1) * np.clip((seconds - t) / 3.0, 0, 1)
    return out * fade[:, None].astype(np.float32)


def mix(video: Path, events: list[dict], ndir: Path, dst: Path, music_gain=0.42, duck=0.32):
    """events: [{"id", "t"}] on the video's timeline. Writes dst (video copied, AAC audio)."""
    ff = ffmpeg_exe()
    r = subprocess.run([ff, "-hide_banner", "-i", str(video)], capture_output=True, text=True)
    import re
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", r.stderr)
    total = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    n = int(total * RATE)
    voice = np.zeros(n, dtype=np.float32)
    placed = []
    for e in sorted(events, key=lambda e: e["t"]):
        wav = read_wav(ndir / f"{e['id']}.wav")
        s0 = int(e["t"] * RATE)
        if s0 >= n:
            continue
        wav = wav[: n - s0]
        voice[s0:s0 + len(wav)] += wav
        placed.append({"id": e["id"], "t": round(e["t"], 2), "end": round(e["t"] + len(wav) / RATE, 2)})
    # the music is turned down while a line is spoken (a smoothed envelope of the voice)
    speaking = (np.abs(voice) > 0.01).astype(np.float32)
    win = int(0.6 * RATE)
    kernel = np.ones(win, dtype=np.float32) / win
    env = np.clip(np.convolve(speaking, kernel, mode="same") * 6, 0, 1)
    env = np.convolve(env, kernel, mode="same")
    bed = music_bed(total) * (music_gain * (1 - (1 - duck) * env))[:, None]
    stereo = bed + voice[:, None] * 0.95
    wav_path = dst.with_suffix(".audio.wav")
    write_wav(wav_path, stereo)
    subprocess.run([ff, "-hide_banner", "-loglevel", "error", "-y", "-i", str(video), "-i", str(wav_path),
                    "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
                    "-movflags", "+faststart", "-shortest", str(dst)], check=True)
    overlaps = [(a["id"], b["id"]) for a, b in zip(placed, placed[1:]) if b["t"] < a["end"]]
    return {"placed": placed, "overlapping_lines": overlaps, "seconds": total,
            "voice_peak": round(float(np.abs(voice).max()), 3), "mix_peak": round(float(np.abs(stereo).max()), 3)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["synth", "bed"])
    ap.add_argument("--out", type=Path, default=Path.home() / "iehl-demo" / "out")
    a = ap.parse_args()
    if a.cmd == "synth":
        d = synth(a.out.expanduser())
        for k, v in d.items():
            print(f"  {v['dur']:5.2f} s  {k}")
    else:
        p = a.out.expanduser() / "narration" / "music_test.wav"
        write_wav(p, music_bed(20.0))
        print(p)


if __name__ == "__main__":
    main()
