"""Assemble the SourceMark video from the voice takes and the scene clips.

    ~/iehl-video/build/assemble.sh                       # -> ~/iehl-video/final/sourcemark.mp4
    ~/iehl-video/build/assemble.sh --out build/test.mp4  # any other output path

Reads build/scenes.json (which clip(s) each block shows, and how they fit) and the nine lines of
docs/submission/video_script_final.md (the subtitles). Each block lasts lead + voice + gap, where
voice is voice/NN_final.wav; a missing take becomes silence of the block's target length, and the
output then carries a DRAFT mark. Footage fits its block by "stretch" (animations), "trim_hold"
(trim, or hold the last frame) or "share" (several clips, each given its share of the block).
Blocks marked "real" show the D-037 line at the top. Subtitles are burned in, white on a
translucent Ink bar. 1080p, H.264 and AAC; no music.
"""
import argparse
import difflib
import json
import os
import re
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

VID = Path.home() / "iehl-video"
REPO = Path.home() / "IBM-night"
FF = os.environ.get("FFMPEG", str(VID / "build/bin/ffmpeg"))
SCRIPT = REPO / "docs/submission/video_script_final.md"
D037 = "Automated comparison with one source — not a verdict on the post or its author."
W, H, FPS = 1920, 1080, 30


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"ffmpeg failed:\n{' '.join(map(str, cmd))}\n{r.stderr[-3000:]}")
    return r


def media_seconds(path):
    err = subprocess.run([FF, "-hide_banner", "-i", str(path)], capture_output=True, text=True).stderr
    m = re.search(r"Duration: (\d+):(\d+):(\d+\.\d+)", err)
    if not m:
        sys.exit(f"Cannot read the length of {path}")
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))


def wav_seconds(path):
    with wave.open(str(path)) as w:
        return w.getnframes() / w.getframerate()


def script_lines():
    out = {}
    for line in SCRIPT.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^\s*(\d+)\.\s*\[(\d+):(\d{2})\]\s*(.+?)\s*$", line)
        if m:
            out[int(m.group(1))] = {"target": int(m.group(2)) * 60 + int(m.group(3)), "text": m.group(4)}
    return out


def ts(t):
    t = max(0.0, t)
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h)}:{int(m):02d}:{s:05.2f}"


def wrap(text, width=44):
    words, lines, cur = text.split(), [], ""
    for w in words:
        if len(cur) + len(w) + 1 > width and cur:
            lines.append(cur)
            cur = w
        else:
            cur = f"{cur} {w}".strip()
    return lines + ([cur] if cur else [])


def cues(text, max_chars=84):
    """Split a block into subtitle cues of at most two lines, at sentence or comma breaks."""
    sentences = re.split(r"(?<=[.?!…])\s+(?=[\"“A-Z])", text)
    out = []
    for s in sentences:
        if len(s) <= max_chars:
            out.append(s)
            continue
        parts, cur = re.split(r"(?<=[,:;])\s+", s), ""
        for p in parts:
            if len(cur) + len(p) + 1 > max_chars and cur:
                out.append(cur)
                cur = p
            else:
                cur = f"{cur} {p}".strip()
        if cur:
            out.append(cur)
    merged = []
    for c in out:   # join very short cues to the previous one when they fit
        if merged and len(c) < 22 and len(merged[-1]) + len(c) + 1 <= max_chars:
            merged[-1] = f"{merged[-1]} {c}"
        else:
            merged.append(c)
    return merged


def ass_escape(s):
    return s.replace("\\", "\\\\").replace("{", "(").replace("}", ")")


def norm(w):
    return re.sub(r"[^a-z0-9']", "", w.lower().replace("’", "'"))


def timed_cues(n, dur):
    """Cues from voice/NN_text.txt (what Le Tuan said, cleaned), timed by voice/NN_words.json (Whisper word
    timings on NN_final.wav). Returns [(text, start, end)] in seconds from the start of the take, or None."""
    tp, wp = VID / "voice" / f"{n:02d}_text.txt", VID / "voice" / f"{n:02d}_words.json"
    if not (tp.exists() and wp.exists()):
        return None
    words = json.loads(wp.read_text())
    cs = cues(tp.read_text(encoding="utf-8").strip())
    clean = [(ci, norm(w)) for ci, c in enumerate(cs) for w in c.split()]
    heard = [norm(w["w"]) for w in words]
    m = {}
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, [c for _, c in clean], heard, autojunk=False).get_opcodes():
        if tag in ("equal", "replace"):
            for k in range(i1, i2):
                m[k] = min(j2 - 1, j1 + (k - i1) * max(1, j2 - j1) // max(1, i2 - i1))
        elif tag == "insert":
            pass
        else:  # delete: words in the text that Whisper did not hear
            for k in range(i1, i2):
                m[k] = min(len(heard) - 1, j1)
    out, k = [], 0
    for ci, c in enumerate(cs):
        idx = [m[j] for j in range(k, k + len(c.split())) if j in m]
        k += len(c.split())
        a = words[min(idx)]["s"] if idx else (out[-1][2] if out else 0.0)
        b = words[max(idx)]["e"] if idx else a + 1.5
        out.append([c, a, max(b, a + 0.8)])
    for i in range(len(out) - 1):          # no gaps that flicker, no overlaps
        nxt = out[i + 1][1]
        out[i][2] = nxt - 0.05 if nxt - out[i][2] < 0.7 else min(out[i][2] + 0.3, nxt - 0.05)
    out[-1][2] = min(dur, out[-1][2] + 0.4)
    return [tuple(x) for x in out]


def click_sound(sr=48000):
    """A soft mouse click, made here (press, then release): a short noise tick over a quick tone."""
    rng = np.random.default_rng(7)

    def tick(freq, n=int(0.014 * sr)):
        t = np.arange(n) / sr
        return 0.6 * rng.standard_normal(n) * np.exp(-t / 0.0011) + 0.5 * np.sin(2 * np.pi * freq * t) * np.exp(-t / 0.0035)
    out = np.zeros(int(0.1 * sr))
    a, b = tick(2300), tick(2900)
    out[:len(a)] += a
    r = int(0.065 * sr)
    out[r:r + len(b)] += 0.6 * b
    return 0.28 * out / np.abs(out).max()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(VID / "final/sourcemark.mp4"))
    ap.add_argument("--scenes", default=str(VID / "build/scenes.json"))
    args = ap.parse_args()
    out = Path(args.out)
    if not out.is_absolute():
        out = VID / out
    spec = json.loads(Path(args.scenes).read_text())
    lines = script_lines()
    lead, gap, tail = spec["lead"], spec["gap"], spec["tail"]
    work = VID / "build/seg"
    work.mkdir(parents=True, exist_ok=True)
    draft, plan, start = [], [], 0.0

    # 1. the voice of each block, and so the block's length
    for b in spec["blocks"]:
        n = b["n"]
        take = VID / "voice" / f"{n:02d}_final.wav"
        if take.exists():
            a = wav_seconds(take)
        else:
            a = float(lines[n]["target"])
            take = work / f"silence_{n:02d}.wav"
            run([FF, "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
                 "anullsrc=r=48000:cl=mono", "-t", f"{a:.3f}", "-c:a", "pcm_s16le", str(take)])
            draft.append(f"block {n}: no voice/{n:02d}_final.wav, silent {a:.0f} s used")
        d = lead + a + gap + (tail if b is spec["blocks"][-1] else 0.0)
        d = max(d, b.get("min", 0.0))      # e.g. the title and end frames stay up long enough
        plan.append({**b, "voice": take, "a": a, "d": d, "start": start})
        start += d

    # 2. the picture of each block, fitted to its length
    segs = []
    for p in plan:
        parts = [VID / x["src"] for x in p["parts"]]
        for x in p["parts"]:
            if x.get("placeholder"):
                draft.append(f"block {p['n']}: placeholder footage {x['src']}")
        lens = [media_seconds(x) for x in parts]
        d = p["d"]
        if p["fit"] == "share":
            shares = [d * L / sum(lens) for L in lens]
        else:
            shares = [d]
        chains, ins = [], []
        for i, (src, L) in enumerate(zip(parts, lens)):
            ins += ["-i", str(src)]
            want = shares[i] if p["fit"] == "share" else d
            if p["fit"] == "stretch":
                f = f"setpts=PTS*{want / L:.6f}"
            else:
                f = "setpts=PTS-STARTPTS"
            chains.append(f"[{i}:v]{f},fps={FPS},scale={W}:{H}:force_original_aspect_ratio=decrease,"
                          f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=0x1B2559,format=yuv420p,"
                          f"tpad=stop_mode=clone:stop_duration={want + 1:.3f},trim=duration={want:.3f},"
                          f"setpts=PTS-STARTPTS[v{i}]")
        fc = ";".join(chains) + ";" + "".join(f"[v{i}]" for i in range(len(parts))) + \
            f"concat=n={len(parts)}:v=1:a=0[v]"
        seg = work / f"seg_{p['n']:02d}.mp4"
        run([FF, "-hide_banner", "-loglevel", "error", "-y", *ins, "-filter_complex", fc, "-map", "[v]",
             "-t", f"{d:.3f}", "-r", str(FPS), "-c:v", "libx264", "-preset", "medium", "-crf", "16",
             "-pix_fmt", "yuv420p", str(seg)])
        segs.append(seg)
    lst = work / "segments.txt"
    lst.write_text("".join(f"file '{s}'\n" for s in segs))
    video_all = work / "video_all.mp4"
    run([FF, "-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst),
         "-c", "copy", str(video_all)])

    # 3. the voice track: each take delayed by `lead` and padded to its block
    ins, chains = [], []
    for i, p in enumerate(plan):
        ins += ["-i", str(p["voice"])]
        ms = round(lead * 1000)
        chains.append(f"[{i}:a]aformat=sample_rates=48000:channel_layouts=mono,adelay={ms},"
                      f"apad=whole_dur={p['d']:.3f},atrim=duration={p['d']:.3f}[a{i}]")
    fc = ";".join(chains) + ";" + "".join(f"[a{i}]" for i in range(len(plan))) + \
        f"concat=n={len(plan)}:v=0:a=1[a]"
    audio_all = work / "audio_all.wav"
    run([FF, "-hide_banner", "-loglevel", "error", "-y", *ins, "-filter_complex", fc, "-map", "[a]",
         "-c:a", "pcm_s16le", str(audio_all)])

    # 3b. mouse clicks: clips/<name>.clicks.json holds click times in clip seconds (trim_hold blocks only)
    sr = 48000
    track = np.zeros(int((start + 1) * sr))
    snd = click_sound(sr)
    nclicks = 0
    for p in plan:
        cj = (VID / p["parts"][0]["src"]).with_suffix(".clicks.json")
        if p["fit"] == "trim_hold" and cj.exists():
            for t in json.loads(cj.read_text()):
                if 0 <= t < p["d"]:
                    i = int((p["start"] + t) * sr)
                    track[i:i + len(snd)] += snd[:len(track) - i]
                    nclicks += 1
    if nclicks:
        clicks_wav = work / "clicks.wav"
        with wave.open(str(clicks_wav), "wb") as wv:
            wv.setnchannels(1)
            wv.setsampwidth(2)
            wv.setframerate(sr)
            wv.writeframes((np.clip(track, -1, 1) * 32767).astype("<i2").tobytes())
        mixed = work / "audio_mix.wav"
        run([FF, "-hide_banner", "-loglevel", "error", "-y", "-i", str(audio_all), "-i", str(clicks_wav),
             "-filter_complex", "[0:a][1:a]amix=inputs=2:normalize=0:duration=first[a]", "-map", "[a]",
             "-c:a", "pcm_s16le", str(mixed)])
        audio_all = mixed

    # 4. subtitles (and the D-037 line, and a DRAFT mark when anything is a placeholder)
    ass = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "WrapStyle: 2", "",
           "[V4+ Styles]",
           "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, "
           "Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
           "Alignment, MarginL, MarginR, MarginV, Encoding",
           "Style: Sub,Noto Sans,46,&H00FFFFFF,&H000000FF,&H3059251B,&H3059251B,0,0,0,0,100,100,0,0,3,14,0,2,120,120,40,1",
           "Style: D037,Noto Sans,26,&H00EBE8E6,&H000000FF,&H5059251B,&H5059251B,0,0,0,0,100,100,0,0,3,9,0,8,80,80,22,1",
           "Style: Draft,Noto Sans,24,&H00FFFFFF,&H000000FF,&H602020B4,&H602020B4,1,0,0,0,100,100,0,0,3,8,0,9,30,30,22,1",
           "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
    for p in plan:
        timed = timed_cues(p["n"], p["a"]) if p["voice"].name.endswith("_final.wav") else None
        if timed:
            for c, a, b in timed:
                body = "\\N".join(ass_escape(x) for x in wrap(c))
                ass.append(f"Dialogue: 0,{ts(p['start'] + lead + a)},{ts(p['start'] + lead + b)},Sub,,0,0,0,,{body}")
        else:
            text = lines[p["n"]]["text"]
            cs = cues(text)
            total = sum(len(c) for c in cs)
            t0 = p["start"] + lead
            for c in cs:
                dt = p["a"] * len(c) / total
                body = "\\N".join(ass_escape(x) for x in wrap(c))
                ass.append(f"Dialogue: 0,{ts(t0)},{ts(t0 + dt - 0.05)},Sub,,0,0,0,,{body}")
                t0 += dt
        if p.get("real"):
            ass.append(f"Dialogue: 0,{ts(p['start'])},{ts(p['start'] + p['d'])},D037,,0,0,0,,{ass_escape(D037)}")
    if draft:
        ass.append(f"Dialogue: 1,{ts(0)},{ts(start)},Draft,,0,0,0,,DRAFT: placeholders inside")
    subs = work / "subs.ass"
    subs.write_text("\n".join(ass) + "\n", encoding="utf-8")

    # 5. the final file
    out.parent.mkdir(parents=True, exist_ok=True)
    run([FF, "-hide_banner", "-loglevel", "error", "-y", "-i", str(video_all), "-i", str(audio_all),
         "-vf", f"ass={subs}:fontsdir=/usr/share/fonts/truetype/noto", "-map", "0:v", "-map", "1:a",
         "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", str(FPS),
         "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", "-shortest", str(out)])
    length = media_seconds(out)
    rows = [f"{p['n']}  {ts(p['start'])[2:]}–{ts(p['start'] + p['d'])[2:]}  ({p['d']:.1f} s; voice {p['a']:.1f} s)"
            f"  {', '.join(x['src'] for x in p['parts'])}" for p in plan]
    report = [f"{out}: {length:.2f} s ({int(length // 60)}:{length % 60:05.2f}); {nclicks} click sounds"]
    if length > 180:
        report.append(f"OVER 3:00 by {length - 180:.1f} s: cut a line (the plan's order: 'A team of four…', then 'Often not on purpose').")
    elif length < 160:
        report.append("Under 2:40.")
    report += ["Scenes:"] + rows
    if draft:
        report += ["DRAFT, because:"] + [f"  {x}" for x in draft]
    text = "\n".join(report)
    (work / "report.txt").write_text(text + "\n")
    print(text)


if __name__ == "__main__":
    main()
