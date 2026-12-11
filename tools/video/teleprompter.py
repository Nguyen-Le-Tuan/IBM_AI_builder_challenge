#!/usr/bin/env python3
"""A terminal teleprompter that records a voice-over one line at a time.

Run:
    python3 tools/video/teleprompter.py --script docs/submission/video_script_final.md --out ~/iehl-video/voice
    python3 tools/video/teleprompter.py --script ... --out ... --no-record   # dry run of the screen and keys
    python3 tools/video/teleprompter.py --script ... --out ... --finish      # trim and level the takes

Keys: Space records, Space again stops and saves; n or Enter goes to the next line; b goes back;
r records this line again (the old take is kept as NN_takeK.wav); p plays the last take; q quits.

The script file holds one block per line, written "N. [M:SS] words". Takes are saved as NN.wav,
mono, 48 kHz. --finish trims the silence at both ends of each NN.wav, normalizes the loudness
(ffmpeg silenceremove, then loudnorm I=-16) and writes NN_final.wav. Set FFMPEG to an ffmpeg
binary when it is not on PATH.

Standard library only, plus a recorder that Ubuntu has: pw-record, or else arecord (and pw-play
or aplay to play a take back).
"""
import argparse
import array
import math
import os
import re
import select
import shutil
import signal
import subprocess
import sys
import tempfile
import termios
import textwrap
import time
import tty
import wave
from pathlib import Path

LINE_RE = re.compile(r"^\s*(\d+)\.\s*\[(\d+):(\d{2})\]\s*(.+?)\s*$")
WRAP = 60

BOLD, DIM, RED, GREEN, RESET = "\x1b[1m", "\x1b[2m", "\x1b[31m", "\x1b[32m", "\x1b[0m"
CLEAR, HIDE, SHOW = "\x1b[2J\x1b[H", "\x1b[?25l", "\x1b[?25h"


def parse_script(path):
    lines = []
    for raw in Path(path).read_text(encoding="utf-8").splitlines():
        m = LINE_RE.match(raw)
        if m:
            n, mins, secs, words = m.groups()
            lines.append({"n": int(n), "target": int(mins) * 60 + int(secs), "text": words})
    if not lines:
        sys.exit(f"No lines like '1. [0:15] words' in {path}")
    return lines


def fmt(seconds):
    seconds = max(0, int(round(seconds)))
    return f"{seconds // 60}:{seconds % 60:02d}"


def rec_clock(seconds):
    seconds = max(0, int(seconds))
    return f"{seconds // 60:02d}:{seconds % 60:02d}"


def wav_seconds(path):
    try:
        with wave.open(str(path)) as w:
            return w.getnframes() / float(w.getframerate())
    except (wave.Error, EOFError, OSError):
        return 0.0


def wav_levels(path, skip=0.3, window=0.05):
    """Levels of a 16-bit WAV in dBFS, skipping the first `skip` seconds (a device that wakes up
    can click). Returns (peak, noise floor, loud level): the noise floor is the 20th percentile
    of the 50 ms RMS windows and the loud level the 95th. None when the file cannot be read."""
    try:
        with wave.open(str(path)) as w:
            if w.getsampwidth() != 2 or w.getnchannels() != 1:
                return None
            rate = w.getframerate()
            frames = w.readframes(w.getnframes())
    except (wave.Error, EOFError, OSError):
        return None
    samples = array.array("h")
    samples.frombytes(frames[: len(frames) // 2 * 2])
    if sys.byteorder == "big":
        samples.byteswap()
    samples = samples[int(skip * rate):]
    if not samples:
        return None

    def db(v):
        return 20 * math.log10(v / 32768.0) if v > 0 else -120.0

    step = max(1, int(window * rate))
    rms = sorted(math.sqrt(sum(x * x for x in samples[i:i + step]) / len(samples[i:i + step]))
                 for i in range(0, len(samples), step))
    peak = max(abs(x) for x in samples)
    return db(peak), db(rms[int(0.2 * (len(rms) - 1))]), db(rms[int(0.95 * (len(rms) - 1))])


def find_tool(*names):
    for name in names:
        if shutil.which(name):
            return name
    return None


def record_cmd(recorder, rate, path):
    if recorder == "pw-record":
        return ["pw-record", "--rate", str(rate), "--channels", "1", "--format", "s16", str(path)]
    return ["arecord", "-q", "-f", "S16_LE", "-r", str(rate), "-c", "1", "-t", "wav", str(path)]


def start_keepalive(recorder, rate):
    """Keep the microphone stream open for the whole session. On this kind of laptop a microphone
    that wakes from suspend writes a loud DC thump for about a second and a half, which would land
    at the start of every take. A second capture stream that throws its audio away keeps it awake."""
    if recorder != "pw-record":
        return None
    return subprocess.Popen(["pw-record", "--rate", str(rate), "--channels", "1", "--format", "s16", "-"],
                            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def play_cmd(player, path):
    return [player, str(path)] if player == "pw-play" else ["aplay", "-q", str(path)]


def stop_process(proc):
    if proc and proc.poll() is None:
        proc.send_signal(signal.SIGINT)
        try:
            proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            proc.terminate()
            proc.wait(timeout=2)


class Prompter:
    def __init__(self, lines, out, rate, dry):
        self.lines, self.out, self.rate, self.dry = lines, Path(out), rate, dry
        self.i = 0
        self.status = "READY"
        self.rec = None          # recording subprocess
        self.rec_start = None
        self.rec_path = None
        self.rec_take = None     # the number of the take being recorded
        self.recorder = None if dry else find_tool("pw-record", "arecord")
        self.player = find_tool("pw-play", "aplay")

    # ---- files ----
    def stem(self, i=None):
        return f"{self.lines[self.i if i is None else i]['n']:02d}"

    def take_path(self, i=None):
        return self.out / f"{self.stem(i)}.wav"

    def old_takes(self, i=None):
        return sorted(self.out.glob(f"{self.stem(i)}_take*.wav"))

    def take_count(self, i=None):
        return len(self.old_takes(i)) + (1 if self.take_path(i).exists() else 0)

    def keep_old_take(self):
        """Move NN.wav aside as NN_takeK.wav, K the next free number."""
        cur = self.take_path()
        if not cur.exists():
            return
        k = 1
        while (self.out / f"{self.stem()}_take{k}.wav").exists():
            k += 1
        cur.rename(self.out / f"{self.stem()}_take{k}.wav")

    # ---- screen ----
    def draw(self):
        cols = shutil.get_terminal_size((80, 24)).columns
        width = max(20, min(WRAP, cols - 4))
        line = self.lines[self.i]
        if self.rec_start is not None:
            take = self.rec_take
        else:
            take = self.take_count() or "–"
        out = [CLEAR]
        mode = "  (dry run: nothing is recorded)" if self.dry else ""
        out.append(f"Line {self.i + 1} / {len(self.lines)} · target {fmt(line['target'])} · take {take}{mode}\n")
        out.append("─" * min(cols, 72) + "\n\n\n")
        for row in textwrap.wrap(line["text"], width):
            out.append(f"  {BOLD}{row}{RESET}\n\n")
        out.append("\n")
        if self.i + 1 < len(self.lines):
            nxt = self.lines[self.i + 1]["text"]
            preview = textwrap.wrap(nxt, width)
            shown = preview[:2]
            if len(preview) > 2:
                shown[-1] += " …"
            out.append(f"{DIM}  Next: " + f"\n        ".join(shown) + f"{RESET}\n")
        else:
            out.append(f"{DIM}  (last line){RESET}\n")
        out.append("\n")
        if self.rec_start is not None:
            out.append(f"  {RED}{BOLD}● REC {rec_clock(time.monotonic() - self.rec_start)}{RESET}"
                       f"   {DIM}(Space stops and saves){RESET}\n")
        else:
            colour = GREEN if self.status.startswith("saved") else ""
            out.append(f"  {colour}{self.status}{RESET}\n")
        out.append("\n" + "─" * min(cols, 72) + "\n")
        out.append(f"{DIM}  Space record/stop · n/Enter next · b back · r record again · p play · q quit{RESET}\n")
        sys.stdout.write("".join(out))
        sys.stdout.flush()

    # ---- actions ----
    def start_recording(self, again=False):
        self.rec_take = self.take_count() + 1
        if self.dry:
            self.rec_start = time.monotonic()
            return
        if not self.recorder:
            self.status = "No recorder found (pw-record or arecord)."
            return
        self.keep_old_take()       # never overwrite a take, whether by r or by Space
        self.rec_path = self.take_path()
        self.rec = subprocess.Popen(record_cmd(self.recorder, self.rate, self.rec_path),
                                    stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.rec_start = time.monotonic()

    def stop_recording(self):
        if self.dry:
            secs = time.monotonic() - self.rec_start
            self.rec_start = None
            self.status = f"dry run: would have saved {self.stem()}.wav ({fmt(secs)})"
            return
        stop_process(self.rec)
        self.rec, self.rec_start = None, None
        secs = wav_seconds(self.rec_path)
        if secs <= 0:
            self.status = f"{RED}The take {self.rec_path.name} is empty: check the microphone.{RESET}"
        else:
            self.status = f"saved {self.rec_path.name} ({fmt(secs)})"

    def play(self):
        path = self.take_path()
        if self.dry or not path.exists():
            self.status = "No take to play for this line yet." if not self.dry else "dry run: nothing to play"
            return
        if not self.player:
            self.status = "No player found (pw-play or aplay)."
            return
        self.status = f"playing {path.name}… (any key stops)"
        self.draw()
        proc = subprocess.Popen(play_cmd(self.player, path), stdin=subprocess.DEVNULL,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        while proc.poll() is None:
            ready, _, _ = select.select([sys.stdin], [], [], 0.1)
            if ready:
                os.read(sys.stdin.fileno(), 16)
                proc.terminate()
                break
        proc.wait()
        self.status = f"played {path.name} ({fmt(wav_seconds(path))})"

    def run(self):
        fd = sys.stdin.fileno()
        old = termios.tcgetattr(fd)
        try:
            tty.setcbreak(fd)
            sys.stdout.write(HIDE)
            while True:
                self.draw()
                ready, _, _ = select.select([sys.stdin], [], [], 0.2 if self.rec_start is not None else 1.0)
                if not ready:
                    continue
                key = os.read(fd, 16).decode(errors="ignore")
                if not key:
                    break
                key = key[0]
                if self.rec_start is not None:
                    if key == " ":
                        self.stop_recording()
                    elif key in "qQ":
                        self.stop_recording()
                        break
                    continue
                if key == " ":
                    self.status = ""
                    self.start_recording()
                elif key in "nN\r\n":
                    if self.i + 1 < len(self.lines):
                        self.i += 1
                        self.status = "READY"
                    else:
                        self.status = "This is the last line. Press q to quit."
                elif key in "bB":
                    if self.i > 0:
                        self.i -= 1
                    self.status = "READY"
                elif key in "rR":
                    self.status = ""
                    self.start_recording(again=True)
                elif key in "pP":
                    self.play()
                elif key in "qQ":
                    break
        finally:
            if self.rec is not None:
                stop_process(self.rec)
            termios.tcsetattr(fd, termios.TCSADRAIN, old)
            sys.stdout.write(SHOW + CLEAR)
            sys.stdout.flush()
        self.summary()

    def summary(self):
        if self.dry:
            print("Dry run finished: nothing was recorded.")
            return
        have, missing = [], []
        for i, line in enumerate(self.lines):
            path = self.take_path(i)
            if path.exists():
                old = len(self.old_takes(i))
                extra = f", {old} older take(s) kept" if old else ""
                have.append(f"  {path.name}  {fmt(wav_seconds(path))} (target {fmt(line['target'])}){extra}")
            else:
                missing.append(str(line["n"]))
        print(f"Takes in {self.out}:")
        print("\n".join(have) if have else "  none")
        print("Lines without a take: " + (", ".join(missing) if missing else "none"))


def mic_test(recorder, rate):
    """Record two seconds and report the levels; warn when it is near silence or clipping."""
    print("Microphone test: say a few words for two seconds…", flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "mic-test.wav"
        proc = subprocess.Popen(record_cmd(recorder, rate, path), stdin=subprocess.DEVNULL,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        time.sleep(2.3)
        stop_process(proc)
        levels = wav_levels(path)
    if not levels:
        print(f"{RED}The recorder wrote nothing. Check that a microphone is connected.{RESET}")
        return False
    peak, floor, loud = levels
    print(f"Peak {peak:.1f} dBFS · room noise {floor:.1f} dBFS · voice {loud:.1f} dBFS")
    if peak > -1:
        print(f"{RED}That is close to clipping. Lower the input volume a little or sit further back.{RESET}")
    elif loud - floor < 12 or peak < -30:
        print(f"{RED}That is near silence: did you speak? If you did, raise the input volume "
              f"(Settings → Sound → Input) and try again.{RESET}")
    else:
        print(f"{GREEN}The level looks fine.{RESET}")
    return True


def finish(lines, out):
    """Trim each take's silence at both ends, then level it: NN.wav -> NN_final.wav.

    The silence threshold follows each take's own room noise (10 dB above its noise floor, between
    -50 and -30 dBFS), because a fixed threshold below the room noise would trim nothing. The first
    0.2 s is dropped first: a microphone that wakes up can click."""
    ffmpeg = os.environ.get("FFMPEG") or shutil.which("ffmpeg")
    if not ffmpeg:
        sys.exit("ffmpeg was not found. Put it on PATH or set FFMPEG=/path/to/ffmpeg.")
    total = 0.0
    for line in lines:
        src = Path(out) / f"{line['n']:02d}.wav"
        dst = Path(out) / f"{line['n']:02d}_final.wav"
        if not src.exists():
            print(f"  {src.name}: no take")
            continue
        levels = wav_levels(src, skip=0.2)
        floor = levels[1] if levels else -60.0
        thr = min(-30.0, max(-50.0, floor + 10.0))
        trim = f"silenceremove=start_periods=1:start_threshold={thr:.0f}dB:start_silence=0.2:detection=rms"
        chain = (f"atrim=start=0.2,asetpts=PTS-STARTPTS,highpass=f=80,{trim},areverse,{trim},areverse,"
                 f"loudnorm=I=-16:TP=-1.5:LRA=11")
        subprocess.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-af", chain,
                        "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", str(dst)], check=True)
        secs = wav_seconds(dst)
        total += secs
        print(f"  {dst.name}: {secs:.1f} s (target {fmt(line['target'])}; raw {wav_seconds(src):.1f} s; "
              f"room noise {floor:.0f} dBFS, cut below {thr:.0f} dBFS)")
    print(f"Total voice: {total:.1f} s ({fmt(total)})")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--script", required=True, help="the script file: one '1. [0:15] words' block per line")
    ap.add_argument("--out", required=True, help="the folder for the takes (NN.wav)")
    ap.add_argument("--no-record", action="store_true", help="dry run of the screen and keys; records nothing")
    ap.add_argument("--finish", action="store_true", help="trim and level each NN.wav into NN_final.wav, then exit")
    ap.add_argument("--rate", type=int, default=48000)
    ap.add_argument("--start", type=int, default=1, help="the line number to start on")
    args = ap.parse_args()

    lines = parse_script(args.script)
    out = Path(os.path.expanduser(args.out))
    if args.finish:
        finish(lines, out)
        return
    if not sys.stdin.isatty():
        sys.exit("Run this in a terminal.")
    p = Prompter(lines, out, args.rate, args.no_record)
    p.i = max(0, min(len(lines) - 1, args.start - 1))
    keepalive = None
    try:
        if not args.no_record:
            out.mkdir(parents=True, exist_ok=True)
            if not p.recorder:
                sys.exit("No recorder found: install pipewire's pw-record or alsa-utils' arecord.")
            print(f"Recorder: {p.recorder} · player: {p.player or 'none'} · takes go to {out}")
            keepalive = start_keepalive(p.recorder, args.rate)
            if keepalive:
                print("Waking the microphone…", flush=True)
                time.sleep(2.5)
            mic_test(p.recorder, args.rate)
            print("\nPress any key to start (q to quit)…", flush=True)
            fd = sys.stdin.fileno()
            old = termios.tcgetattr(fd)
            try:
                tty.setcbreak(fd)
                key = os.read(fd, 16).decode(errors="ignore")
            finally:
                termios.tcsetattr(fd, termios.TCSADRAIN, old)
            if key[:1] in ("q", "Q"):
                return
        p.run()
    finally:
        stop_process(keepalive)


if __name__ == "__main__":
    main()
