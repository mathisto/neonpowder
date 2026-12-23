"""Measure the two local renders from compare-snow.mjs without playing them.

Usage: python tools/measure-snow.py PATH_TO_MIX_OUT
Requires NumPy. The optional --sources section uses FFmpeg for MP3 decoding.
"""
import argparse
import json
import subprocess
import wave
from pathlib import Path

import numpy as np


WINDOWS = {
    "glide": (1.25, 2),
    "hardpack": (2.2, 4.5),
    "skid": (4.6, 5.55),
    "scour": (6.4, 7.9),
    "drift": (8.45, 9.99),
    "powder release": (10, 10.22),
    "air": (10.35, 11),
    "powder landing": (11, 11.26),
    "firm release": (13, 13.22),
    "air2": (13.35, 14),
    "firm landing": (14, 14.26),
    "skid2": (15.6, 16.5),
    "crosswind": (17.3, 18.5),
}


def db(power):
    return round(float(10 * np.log10(max(1e-15, power))), 2)


def stats(samples, rate, upper=12000):
    """Mean channel power for the time window, referenced to full scale."""
    count = len(samples)
    freqs = np.fft.rfftfreq(count, 1 / rate)
    energy = np.mean(abs(np.fft.rfft(samples, axis=0)) ** 2, axis=1) * 2 / count**2
    band = energy[(freqs >= 2700) & (freqs < upper)]
    out = {"rms_dBFS": db(np.mean(samples**2)), f"2700_{upper}_dBFS": db(np.sum(band))}
    if samples.shape[1] == 2:
        out["first_100ms_peak_dBFS"] = db(float(np.max(abs(samples[:rate // 10]))) ** 2)
        channels = np.mean(samples**2, axis=0)
        out["left_minus_right_dB"] = round(db(channels[0]) - db(channels[1]), 2)
    return out


def measure(folder):
    results = {}
    for label in ("before", "after"):
        with wave.open(str(folder / f"{label}.wav"), "rb") as w:
            rate = w.getframerate()
            if w.getnchannels() != 2 or w.getsampwidth() != 2 or w.getnframes() != 20 * rate:
                raise ValueError("Expected a 20 s stereo PCM16 export")
            pcm = np.frombuffer(w.readframes(w.getnframes()), "<i2").reshape(-1, 2)
            samples = pcm.astype(float) / 32768
        results[label] = {
            segment: {
                "from": start, "to": end,
                **stats(samples[round(rate * start):round(rate * end)], rate),
            }
            for segment, (start, end) in WINDOWS.items()
        }
    return results


def sources():
    folder = Path(__file__).resolve().parent.parent / "public/sounds/field"
    result = {}
    for name in ("alpine", "base", "edge", "slide", "soft", "firm"):
        raw = subprocess.check_output([
            "ffmpeg", "-loglevel", "error", "-i", str(folder / f"{name}.mp3"),
            "-f", "f32le", "-ar", "32000", "-ac", "1", "-",
        ])
        result[name] = stats(np.frombuffer(raw, "<f4")[:, None], 32000, 6000)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--sources", action="store_true")
    args = parser.parse_args()
    data = measure(args.folder)
    if args.sources:
        data["sources"] = sources()
    output = json.dumps(data, indent=2)
    (args.folder / "segments.json").write_text(output + "\n", encoding="utf8")
    print(output)
