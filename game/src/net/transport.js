/**
 * Transports carry protocol messages for one room. They all have the same
 * small shape, so the session never knows which one it has:
 *
 *   kind                 "local" or "relay"
 *   open(room, id)       Promise that resolves once messages can flow
 *   send(msg)            one protocol object to everyone else in the room
 *   onMessage = (msg)    set by the session
 *   onClose = (reason)   set by the session; the transport dropped for good
 *   close()              leave
 *
 * BroadcastChannelTransport talks between tabs of one browser on one machine:
 * no server, nothing leaves the computer. RelayTransport talks to
 * server/relay.mjs over a WebSocket, which is what play across machines needs.
 */

export class BroadcastChannelTransport {
    constructor() {
        this.kind = "local";
        this.onMessage = null;
        this.onClose = null;
        this._ch = null;
    }

    static available() {
        return typeof BroadcastChannel === "function";
    }

    async open(room) {
        this._ch = new BroadcastChannel("neonpowder.room." + room);
        this._ch.onmessage = (e) => this.onMessage?.(e.data);
    }

    send(msg) {
        // Structured clone: plain objects go as they are, no JSON step.
        this._ch?.postMessage(msg);
    }

    close() {
        this._ch?.close();
        this._ch = null;
    }
}

/** Reconnect attempts after a dropped relay socket, and the wait before each, ms. */
const RETRY_WAIT = [500, 1500, 4000];

export class RelayTransport {
    /** @param {string} url ws:// or wss:// address of server/relay.mjs */
    constructor(url) {
        this.kind = "relay";
        this.url = url;
        this.onMessage = null;
        this.onClose = null;
        /** Set by the session, called with a short status string while reconnecting. */
        this.onStatus = null;
        /** Set by the session: back in the room after a drop, so say hello again. */
        this.onReopen = null;
        this._ws = null;
        this._closed = false;
        this._tries = 0;
    }

    static available() {
        return typeof WebSocket === "function";
    }

    open(room, id) {
        this._room = room;
        this._id = id;
        return this._connect(true);
    }

    _connect(first) {
        return new Promise((resolve, reject) => {
            let ws;
            try {
                ws = new WebSocket(this.url);
            } catch (err) {
                reject(new Error("That relay address is not a ws:// or wss:// URL."));
                return;
            }
            this._ws = ws;
            let welcomed = false;
            const timer = setTimeout(() => {
                if (!welcomed) ws.close();
            }, 5000);
            ws.onopen = () => ws.send(JSON.stringify({ t: "join", room: this._room, id: this._id }));
            ws.onmessage = (e) => {
                let m;
                try {
                    m = JSON.parse(e.data);
                } catch {
                    return;
                }
                if (!welcomed) {
                    if (m.t === "welcome") {
                        welcomed = true;
                        this._tries = 0;
                        clearTimeout(timer);
                        resolve();
                    } else if (m.t === "error") {
                        this._closed = true;
                        clearTimeout(timer);
                        reject(new Error(m.reason || "The relay refused the room."));
                        ws.close();
                    }
                    return;
                }
                this.onMessage?.(m);
            };
            ws.onclose = () => {
                clearTimeout(timer);
                if (this._ws !== ws) return;
                this._ws = null;
                if (!welcomed && first) {
                    if (!this._closed) reject(new Error(`No relay answered at ${this.url}.`));
                    return;
                }
                if (this._closed) return;
                // Dropped mid-session: try a few times, then give up.
                if (this._tries < RETRY_WAIT.length) {
                    const wait = RETRY_WAIT[this._tries++];
                    this.onStatus?.("Lost the relay, reconnecting");
                    setTimeout(() => {
                        if (this._closed) return;
                        this._connect(false).then(() => {
                            this.onStatus?.("");
                            this.onReopen?.();
                        }, () => {});
                    }, wait);
                } else {
                    this._closed = true;
                    this.onClose?.(`Lost the relay at ${this.url}. Join again once it is back.`);
                }
            };
            ws.onerror = () => {}; // onclose follows with the useful part
        });
    }

    send(msg) {
        const ws = this._ws;
        if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
    }

    close() {
        this._closed = true;
        this._ws?.close(1000);
        this._ws = null;
    }
}
