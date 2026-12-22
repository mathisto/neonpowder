/**
 * YouTube music through YouTube's own embedded player (IFrame Player API).
 *
 * The player stays visible in the bottom-right corner at 356 x 200, because
 * YouTube's terms require an embedded player to be visible and at least
 * 200 x 200 px. A "Now playing" line sits above it. The privacy-enhanced host
 * (youtube-nocookie.com) is used.
 *
 * While it plays, the built-in tracks are paused.
 */

const STORE = "neonpowder.youtube.v1";
const API = "https://www.youtube.com/iframe_api";
/**
 * The owner's own mix, prefilled and started on a local dev server only
 * (localhost); a hosted copy starts with an empty link and the built-in tracks.
 */
const DEV_MIX = "https://www.youtube.com/watch?v=XuEKNAYREPo&list=RDXuEKNAYREPo&start_radio=1";
export const LOCAL_DEV = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

/**
 * Read a video and/or playlist out of a link or a bare ID.
 * Accepts watch, youtu.be, shorts, embed, live and playlist links, an
 * 11-character video ID, or a playlist ID.
 * @returns {{video: string|null, list: string|null} | null}
 */
export function parseYouTube(text) {
    const s = (text || "").trim();
    if (!s) return null;
    const ID = /^[\w-]{11}$/;
    if (/youtu\.?be|youtube\./i.test(s)) {
        let u;
        try {
            u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
        } catch {
            return null;
        }
        let video = u.searchParams.get("v");
        const list = u.searchParams.get("list");
        const parts = u.pathname.split("/").filter(Boolean);
        if (/youtu\.be$/i.test(u.hostname) && parts[0]) video = parts[0];
        else if (["shorts", "embed", "live", "v"].includes(parts[0]) && parts[1]) video = parts[1];
        if (video && !ID.test(video)) video = null;
        if (!video && !list) return null;
        return { video, list: list || null };
    }
    if (ID.test(s)) return { video: s, list: null };
    if (/^[\w-]{12,64}$/.test(s)) return { video: null, list: s };
    return null;
}

export class YouTubeMusic {
    /** @param {import("./music.js").Music} music */
    constructor(music) {
        this.music = music;
        music.other = this;
        this.player = null;
        this.source = null;
        this.playing = false;
        this.volume = 1;
        /** The ride's share of the volume, 0..1 (audio/music.js), and when it was last sent. */
        this.ride = 1;
        this._sent = { v: -1, at: 0 };
        this.title = "";
        this.status = "";
        /** Called when the status or the title changes (the menu listens). */
        this.onChange = null;
        try { this.saved = localStorage.getItem(STORE) || ""; } catch { this.saved = ""; }
        if (!this.saved && LOCAL_DEV) this.saved = DEV_MIX;
        /** Start the saved link at the first key press or click (localhost only; see DEV_MIX). */
        this.autoStart = LOCAL_DEV && !!this.saved;

        this.box = document.createElement("div");
        this.box.className = "yt-box";
        this.box.innerHTML =
            '<div class="yt-now"><span class="yt-label">Now playing</span><span class="yt-title"></span></div>' +
            '<div class="yt-frame"><div id="yt-player"></div></div>';
        this.titleEl = this.box.querySelector(".yt-title");
        document.body.appendChild(this.box);
    }

    _api() {
        if (window.YT?.Player) return Promise.resolve();
        if (!this._loading) {
            this._loading = new Promise((resolve, reject) => {
                const prev = window.onYouTubeIframeAPIReady;
                window.onYouTubeIframeAPIReady = () => {
                    prev?.();
                    resolve();
                };
                const tag = document.createElement("script");
                tag.src = API;
                tag.onerror = () => reject(new Error("load"));
                document.head.appendChild(tag);
            });
        }
        return this._loading;
    }

    _set(status) {
        this.status = status;
        this.onChange?.();
    }

    /** Start playing a link or ID. Returns false if it could not be read. */
    async play(text) {
        const src = parseYouTube(text);
        if (!src) {
            this._set("That doesn't look like a YouTube link, video ID or playlist ID.");
            return false;
        }
        this.source = src;
        this.saved = text.trim();
        try { localStorage.setItem(STORE, this.saved); } catch { /* storage blocked */ }
        this._set("Loading…");
        try {
            await this._api();
        } catch {
            this._set("YouTube didn't load. Check the connection and try again.");
            return false;
        }
        this.stop(true);
        const vars = { autoplay: 1, playsinline: 1, rel: 0, origin: location.origin };
        if (src.list) {
            vars.listType = "playlist";
            vars.list = src.list;
        }
        document.body.classList.add("yt-on");
        // The API replaces the target element, so a fresh one each time.
        const frame = this.box.querySelector(".yt-frame");
        frame.innerHTML = '<div id="yt-player"></div>';
        this.player = new window.YT.Player("yt-player", {
            host: "https://www.youtube-nocookie.com",
            width: 356,
            height: 200,
            videoId: src.video || undefined,
            playerVars: vars,
            events: {
                onReady: (e) => {
                    this._sent.v = -1;
                    this._send();
                    e.target.playVideo();
                },
                onStateChange: (e) => this._state(e.data),
                onError: (e) => this._error(e.data),
            },
        });
        this.music.setEnabled(false);
        return true;
    }

    _state(s) {
        const YTS = window.YT.PlayerState;
        this.playing = s === YTS.PLAYING || s === YTS.BUFFERING;
        const d = this.player?.getVideoData?.();
        if (d?.title) {
            this.title = d.author ? `${d.title}, ${d.author}` : d.title;
            this.titleEl.textContent = this.title;
        }
        this._set(this.playing ? "" : s === YTS.PAUSED ? "Paused" : s === YTS.ENDED ? "Finished" : this.status);
    }

    _error(code) {
        const why = code === 101 || code === 150
            ? "The owner of this video doesn't allow it to play in other sites."
            : code === 100 ? "That video was not found, or it's private."
            : "YouTube couldn't play this.";
        // In a playlist, skip what cannot play.
        if (this.source?.list && (code === 101 || code === 150 || code === 100)) {
            this.player?.nextVideo?.();
            this._set(why + " Skipped it.");
            return;
        }
        this._set(why);
    }

    pause() { this.player?.pauseVideo?.(); }
    resume() { this.player?.playVideo?.(); }
    next() { this.player?.nextVideo?.(); }
    previous() { this.player?.previousVideo?.(); }

    /** Stop and hide the player; the built-in tracks come back. */
    stop(keepHidden = false) {
        if (this.player) {
            try { this.player.destroy(); } catch { /* already gone */ }
            this.player = null;
        }
        this.playing = false;
        this.title = "";
        this.titleEl.textContent = "";
        document.body.classList.remove("yt-on");
        if (!keepHidden) {
            this.music.setEnabled(true);
            this._set("");
        }
    }

    /** Volume, 0..1 (music slider times master). */
    setVolume(v) {
        this.volume = v;
        this._send();
    }

    /** The music's share of its volume while riding, 0..1. Each step is a message to the frame. */
    setRide(k) {
        this.ride = k;
        if (performance.now() - this._sent.at > 60) this._send();
    }

    _send() {
        const v = Math.round(this.volume * this.ride * 100);
        if (v === this._sent.v || !this.player?.setVolume) return;
        this._sent.v = v;
        this._sent.at = performance.now();
        this.player.setVolume(v);
    }
}
