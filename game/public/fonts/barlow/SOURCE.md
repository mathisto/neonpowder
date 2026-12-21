# Barlow

- Designer: Jeremy Tribby; project: https://github.com/jpt/barlow
- License: SIL Open Font License 1.1, in `OFL.txt` beside this file. No Reserved Font Name.
- Source: `ofl/barlow/Barlow-SemiBold.ttf`, `Barlow-Bold.ttf` and `Barlow-ExtraBold.ttf` (Version 1.408) from
  https://github.com/google/fonts at commit ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9, fetched 2026-12-21.
- Modified version: each weight subset to Latin with fontTools 4.69.1, all layout features kept (`tnum` included):

```sh
pyftsubset Barlow-SemiBold.ttf --unicodes="U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2010-2027,U+2030-203A,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" \
  --layout-features='*' --flavor=woff2 --name-IDs='*' --name-languages='*' --notdef-outline \
  --output-file=barlow-latin-600.woff2
```

The same command makes `barlow-latin-700.woff2` from Barlow-Bold and `barlow-latin-800.woff2` from
Barlow-ExtraBold.
