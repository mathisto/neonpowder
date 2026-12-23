"""Losslessly wrap existing .npm files in the deterministic NPMZ envelope.

    python game/tools/repack-models.py           # repack public/models
    python game/tools/repack-models.py --check   # byte/format verification only

No mesh is regenerated or requantized. Raw NPM1 remains readable by the game.
"""
import argparse
import gzip
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--directory", type=Path, default=Path(__file__).resolve().parents[1] / "public" / "models")
    args = parser.parse_args()
    before = after = count = 0
    for path in sorted(args.directory.glob("*.npm")):
        original = path.read_bytes()
        raw = gzip.decompress(original[4:]) if original[:4] == b"NPMZ" else original
        if raw[:4] != b"NPM1":
            raise ValueError(f"{path}: not an NPM1 model")
        packed = b"NPMZ" + gzip.compress(raw, compresslevel=9, mtime=0)
        if gzip.decompress(packed[4:]) != raw:
            raise ValueError(f"{path}: compression changed the source bytes")
        if not args.check and original != packed:
            path.write_bytes(packed)
        before += len(original)
        after += len(packed)
        count += 1
        print(f"{path.name}: {len(original):,} -> {len(packed):,} bytes; source bytes identical")
    print(f"{count} models: {before:,} -> {after:,} bytes ({before - after:,} saved)")


if __name__ == "__main__":
    main()
