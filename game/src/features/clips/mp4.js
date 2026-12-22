/**
 * A small MP4 writer: one video track (H.264 or VP9) and an optional sound
 * track (AAC or Opus), from WebCodecs chunks. The index goes ahead of the
 * media, so a player can start before it has the whole file.
 */

const cat = (parts) => {
    const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
};
const u8 = (...v) => Uint8Array.from(v);
const u16 = (v) => u8((v >> 8) & 255, v & 255);
const u32 = (v) => u8((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
const str = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const zeros = (n) => new Uint8Array(n);
const box = (type, ...parts) => {
    const body = cat(parts);
    return cat([u32(body.length + 8), str(type), body]);
};
const full = (type, version, flags, ...parts) => box(type, u32(((version << 24) | flags) >>> 0), ...parts);
const MATRIX = cat([u32(0x10000), zeros(12), u32(0x10000), zeros(12), u32(0x40000000)]);

/** Runs of equal values as (count, value) pairs. */
function runs(values) {
    const out = [];
    for (const v of values) {
        const last = out[out.length - 1];
        if (last && last[1] === v) last[0]++;
        else out.push([1, v]);
    }
    return out;
}

/** An MPEG-4 descriptor with its length. */
const desc = (tag, ...parts) => {
    const b = cat(parts);
    return cat([u8(tag, 0x80, 0x80, 0x80, b.length), b]);
};

function videoEntry(v) {
    let kind, config;
    if (v.codec.startsWith("avc1")) {
        kind = "avc1";
        config = box("avcC", v.description);
    } else {
        // vp09.PP.LL.DD
        const [, profile, level, depth] = v.codec.split(".").map(Number);
        kind = "vp09";
        config = full("vpcC", 1, 0, u8(profile, level, (depth << 4) | (1 << 1) | (v.fullRange ? 1 : 0), 1, 1, 1), u16(0));
    }
    return box(kind, zeros(6), u16(1), zeros(16), u16(v.width), u16(v.height), u32(0x480000), u32(0x480000), u32(0),
        u16(1), zeros(32), u16(24), u16(0xffff), config,
        box("colr", str("nclx"), u16(1), u16(1), u16(1), u8(v.fullRange ? 0x80 : 0)));
}

function audioEntry(a) {
    const head = [zeros(6), u16(1), zeros(8), u16(a.channels), u16(16), zeros(4), u16(a.rate), u16(0)];
    if (a.codec.startsWith("mp4a")) {
        const es = desc(3, u16(0), u8(0),
            desc(4, u8(0x40, 0x15, 0, 0, 0), u32(a.bitrate), u32(a.bitrate), desc(5, a.description)),
            desc(6, u8(2)));
        return box("mp4a", ...head, full("esds", 0, 0, es));
    }
    return box("Opus", ...head, box("dOps", u8(0, a.channels), u16(312), u32(a.rate), u16(0), u8(0)));
}

/**
 * @param {{ codec: string, description?: Uint8Array, fullRange?: boolean, width: number, height: number, fps: number,
 *   samples: { data: Uint8Array, key: boolean, frame: number }[] }} v
 * @param {{ codec: string, description?: Uint8Array, channels: number, rate: number, bitrate: number,
 *   samples: { data: Uint8Array, duration: number }[] }|null} a
 * @returns {Uint8Array}
 */
export function writeMp4(v, a) {
    const MS = 1000;
    const vScale = v.fps * 1000;
    const tracks = [{
        id: 1, scale: vScale, samples: v.samples, handler: "vide", name: "Video",
        durations: v.samples.map((s, i) => ((v.samples[i + 1]?.frame ?? s.frame + 1) - s.frame) * 1000),
        header: full("vmhd", 0, 1, zeros(8)), entry: videoEntry(v), width: v.width, height: v.height, volume: 0,
    }];
    if (a?.samples.length) {
        tracks.push({
            id: 2, scale: a.rate, samples: a.samples, handler: "soun", name: "Sound",
            durations: a.samples.map((s) => s.duration),
            header: full("smhd", 0, 0, zeros(4)), entry: audioEntry(a), width: 0, height: 0, volume: 0x100,
        });
    }
    for (const t of tracks) {
        t.total = t.durations.reduce((x, d) => x + d, 0);
        // Half a second of each track at a time, so a player never seeks far.
        t.chunks = [];
        let time = 0, open = null;
        t.samples.forEach((s, i) => {
            if (!open || time - open.time >= t.scale / 2) t.chunks.push((open = { track: t, time, at: time / t.scale, first: i, n: 0, size: 0 }));
            open.n++;
            open.size += s.data.length;
            time += t.durations[i];
        });
    }
    const order = tracks.flatMap((t) => t.chunks).sort((x, y) => x.at - y.at || x.track.id - y.track.id);
    const length = Math.max(...tracks.map((t) => Math.round((t.total / t.scale) * MS)));

    const moov = () => box("moov",
        full("mvhd", 0, 0, zeros(8), u32(MS), u32(length), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(tracks.length + 1)),
        ...tracks.map((t) => box("trak",
            full("tkhd", 0, 3, zeros(8), u32(t.id), u32(0), u32(Math.round((t.total / t.scale) * MS)), zeros(8), u16(0), u16(0),
                u16(t.volume), u16(0), MATRIX, u32(t.width * 65536), u32(t.height * 65536)),
            box("mdia",
                full("mdhd", 0, 0, zeros(8), u32(t.scale), u32(t.total), u16(0x55c4), u16(0)),
                full("hdlr", 0, 0, u32(0), str(t.handler), zeros(12), str(t.name + "\0")),
                box("minf", t.header, box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))),
                    box("stbl",
                        full("stsd", 0, 0, u32(1), t.entry),
                        full("stts", 0, 0, ...((r) => [u32(r.length), ...r.map(([n, d]) => cat([u32(n), u32(d)]))])(runs(t.durations))),
                        ...(t.id === 1 ? [((k) => full("stss", 0, 0, u32(k.length), ...k.map(u32)))(
                            t.samples.flatMap((s, i) => (s.key ? [i + 1] : [])))] : []),
                        full("stsc", 0, 0, u32(t.chunks.length), ...t.chunks.map((c, i) => cat([u32(i + 1), u32(c.n), u32(1)]))),
                        full("stsz", 0, 0, u32(0), u32(t.samples.length), ...t.samples.map((s) => u32(s.data.length))),
                        full("stco", 0, 0, u32(t.chunks.length), ...t.chunks.map((c) => u32(c.offset || 0)))))))));

    const ftyp = box("ftyp", str("isom"), u32(512), str("isom"), str("iso6"), str("mp41"));
    // The index has the same size whatever the offsets in it: measure, then fill.
    let at = ftyp.length + moov().length + 8;
    for (const c of order) { c.offset = at; at += c.size; }
    const media = order.flatMap((c) => c.track.samples.slice(c.first, c.first + c.n).map((s) => s.data));
    return cat([ftyp, moov(), box("mdat", ...media)]);
}
