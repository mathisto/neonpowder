"""Measure a music track for audio/tracks.js: tempo, first beat, downbeat, key, loudness.

    python tools/beats.py public/music/*.ogg      (needs numpy, and ffmpeg on the path)

bpm       onset strength (the rise in log magnitude, summed over frequency, every 2.9 ms), then the tempo
          whose beat and half-beat pulses line up best with it over the whole track, to 0.002 BPM.
beat_ms   where the average beat's highs have half risen, against a grid that starts at the file's
          first sample. Within a few ms of 0 the file starts on a beat.
sections  the beats where the sound changes most. Multiples of 16 mean beat 0 is a bar's first.
key       the folded spectrum against the Krumhansl key profiles, best three.
"""
import re
import subprocess
import sys

import numpy as np

SR, N, HOP = 44100, 2048, 128
NAMES = "C C# D D# E F F# G G# A A# B".split()
MAJ = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MIN = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def decode(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32)


def spectra(x, n, hop):
    x = np.concatenate([np.zeros(n // 2, np.float32), x, np.zeros(n, np.float32)])
    win = np.hanning(n).astype(np.float32)
    count = (len(x) - n) // hop
    out = np.empty((count, n // 2 + 1), np.float32)
    for i in range(0, count, 512):
        k = np.arange(i, min(i + 512, count))
        out[k] = np.abs(np.fft.rfft(x[k[:, None] * hop + np.arange(n)] * win, axis=1))
    return out


def flux(mag):
    lm = np.log1p(200 * mag / mag.max())
    d = np.maximum(0, lm[4:] - lm[:-4]).sum(1)
    return np.concatenate([np.zeros(4), d])


def analyze(path):
    x = decode(path)
    dur = len(x) / SR
    mag = spectra(x, N, HOP)
    f = np.fft.rfftfreq(N, 1 / SR)
    t = np.arange(len(mag)) * HOP / SR
    on = flux(mag)
    on = np.maximum(0, on - np.convolve(on, np.ones(345) / 345, "same"))
    low = flux(mag[:, (f > 25) & (f < 160)])
    low = np.maximum(0, low - np.convolve(low, np.ones(345) / 345, "same"))
    both = on / on.sum() + low / low.sum()

    def pulse(bpm):
        w = 2j * np.pi * t * bpm / 60
        return abs(both @ np.exp(-w)) + 0.7 * abs(both @ np.exp(-2 * w)) + 0.4 * abs(both @ np.exp(-4 * w))

    tempi = np.arange(80, 180, max(0.02, 1.5 / dur))
    s = np.array([pulse(b) for b in tempi])
    top = tempi[np.argsort(s)[::-1]]
    peaks = []
    for b in top:
        if all(abs(b - p) > 2 for p in peaks):
            peaks.append(b)
        if len(peaks) == 4:
            break
    fine = np.arange(peaks[0] - 0.4, peaks[0] + 0.4, 0.002)
    bpm = fine[np.argmax([pulse(b) for b in fine])]
    beat = 60 / bpm

    # The grid from the first sample: when the average beat's highs (2 to 12 kHz) have half risen.
    spec, fx = np.fft.rfft(x), np.fft.rfftfreq(len(x), 1 / SR)

    def level(lo, hi):
        y = np.fft.irfft(spec * ((fx > lo) & (fx < hi)), len(x))
        return np.sqrt(np.convolve(y * y, np.ones(132) / 132, "same"))

    per_beat = beat * SR
    grid = (np.arange(int(len(x) / per_beat) - 1) * per_beat).astype(int)
    win = np.arange(int(-0.03 * SR), int(0.05 * SR))
    rise = level(2000, 12000)[np.clip(grid[:, None] + win, 0, len(x) - 1)].mean(0)
    base = rise[:300].min()
    off = win[np.argmax(rise > (base + rise.max()) / 2)] / SR

    # Sections: where the spectrum of eight beats differs most from the eight after.
    ff = np.stack([np.log1p(np.abs(np.fft.rfft(x[k:k + 8192] * np.hanning(8192), 8192))[:400])
                   for k in grid if k + 8192 < len(x)])
    new = np.array([np.linalg.norm(ff[k - 8:k].mean(0) - ff[k:k + 8].mean(0)) if 8 <= k < len(ff) - 8 else 0
                    for k in range(len(ff))])
    sections = sorted(int(k) for k in np.argsort(new)[::-1][:8]) if len(ff) > 32 else []

    # The key, from the whole track.
    big = spectra(x, 8192, 2048)
    fb = np.fft.rfftfreq(8192, 1 / SR)
    ok = (fb > 55) & (fb < 2000)
    pc = (np.round(12 * np.log2(fb[ok] / 440)).astype(int) + 9) % 12
    ch = np.stack([np.sqrt(big[:, ok])[:, pc == k].sum(1) for k in range(12)], 1)
    c = (ch / (ch.sum(1, keepdims=True) + 1e-9)).mean(0)
    keys = [(np.corrcoef(np.roll(p, k), c)[0, 1], NAMES[k] + m) for k in range(12) for p, m in ((MAJ, ""), (MIN, "m"))]
    keys.sort(reverse=True)
    log = subprocess.run(["ffmpeg", "-hide_banner", "-i", path, "-af", "loudnorm=print_format=summary", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    lufs = float(re.search(r"Input Integrated:\s+(-?[\d.]+)", log)[1])
    return {
        "seconds": round(dur, 4), "bpm": round(float(bpm), 3), "others": [round(float(p), 1) for p in peaks[1:]],
        "beat_ms": round(float(off) * 1000, 1), "sections": sections, "bars": round(dur / beat / 4, 3),
        "key": [f"{n} {r:.2f}" for r, n in keys[:3]], "lufs": lufs,
    }


for p in sys.argv[1:] if __name__ == "__main__" else []:
    print(p)
    for k, v in analyze(p).items():
        print(f"   {k:9} {v}")
