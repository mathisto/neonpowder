"""Measure a music track for audio/tracks.js: tempo, first beat, downbeat, key, loudness.

    python tools/beats.py public/music/*.ogg      (needs numpy, and ffmpeg on the path)

Tempo: onset strength (the rise in log magnitude, summed over frequency, every 2.9 ms), then the
tempo whose beat and half-beat pulses line up best with it over the whole track, searched to
0.002 BPM. A steady sequenced track gives a sharp peak; `lock` is the share of beats with an onset
within 25 ms of the grid. Offset: where on the beat grid the low band (under 160 Hz) rises.
Downbeat: which beat of four carries the most low-band onset and harmonic change, with the margin
over the next best (under 0.1 is a guess). Key: folded spectrum against the Krumhansl profiles.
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

    grid = np.arange(80, 180, max(0.02, 1.5 / dur))
    s = np.array([pulse(b) for b in grid])
    top = grid[np.argsort(s)[::-1]]
    peaks = []
    for b in top:
        if all(abs(b - p) > 2 for p in peaks):
            peaks.append(b)
        if len(peaks) == 4:
            break
    fine = np.arange(peaks[0] - 0.4, peaks[0] + 0.4, 0.002)
    bpm = fine[np.argmax([pulse(b) for b in fine])]
    beat = 60 / bpm

    # Offset: fold the low band onto one beat, then the rise nearest to where the fold peaks.
    bins = 240
    fold = np.bincount(((t / beat) % 1 * bins).astype(int) % bins, low, bins)
    fold = np.convolve(np.tile(fold, 3), np.hanning(9), "same")[bins:2 * bins]
    off = (np.argmax(fold) + 0.5) / bins * beat

    beats = np.arange(off, dur - 0.05, beat)
    hits = [low[np.abs(t - b) < 0.05].max() if (np.abs(t - b) < 0.05).any() else 0 for b in beats]
    near = 0
    for b in beats:
        k = np.where(np.abs(t - b) < 0.12)[0]
        near += abs(t[k[np.argmax(both[k])]] - b) < 0.025

    # Harmony per beat, for the downbeat and the key.
    big = spectra(x, 8192, 2048)
    fb = np.fft.rfftfreq(8192, 1 / SR)
    tb = np.arange(len(big)) * 2048 / SR
    ok = (fb > 55) & (fb < 2000)
    pc = (np.round(12 * np.log2(fb[ok] / 440)).astype(int) + 9) % 12
    ch = np.stack([np.sqrt(big[:, ok])[:, pc == k].sum(1) for k in range(12)], 1)
    per = np.stack([ch[(tb >= b) & (tb < b + beat)].sum(0) for b in beats])
    per /= per.sum(1, keepdims=True) + 1e-9
    change = np.concatenate([[0], np.abs(np.diff(per, axis=0)).sum(1)])
    hits = np.array(hits)
    score = np.array([hits[k::4].mean() / hits.mean() + change[k::4].mean() / change.mean() for k in range(4)])
    order = np.argsort(score)[::-1]
    c = (ch / (ch.sum(1, keepdims=True) + 1e-9)).mean(0)
    keys = [(np.corrcoef(np.roll(p, k), c)[0, 1], NAMES[k] + m) for k in range(12) for p, m in ((MAJ, ""), (MIN, "m"))]
    keys.sort(reverse=True)
    log = subprocess.run(["ffmpeg", "-hide_banner", "-i", path, "-af", "loudnorm=print_format=summary", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    lufs = float(re.search(r"Input Integrated:\s+(-?[\d.]+)", log)[1])
    return {
        "seconds": round(dur, 4), "bpm": round(float(bpm), 3), "others": [round(float(p), 1) for p in peaks[1:]],
        "offset": round(float(off), 4), "lock": round(near / len(beats), 2),
        "downbeat": int(order[0]), "margin": round(float(score[order[0]] - score[order[1]]), 2),
        "scores": [round(float(v), 2) for v in score], "bars": round(dur / beat / 4, 3),
        "key": [f"{n} {r:.2f}" for r, n in keys[:3]], "lufs": lufs,
    }


for p in sys.argv[1:]:
    print(p)
    for k, v in analyze(p).items():
        print(f"   {k:9} {v}")
