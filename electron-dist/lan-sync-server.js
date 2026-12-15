"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LanSyncHost = void 0;
exports.getPhysicalLanIps = getPhysicalLanIps;
/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Zero-dependency RFC 6455 LAN WebSocket Host for webify-sync v2.
 * Only relays opaque E2EE JSON envelopes between paired mobile clients and the Electron renderer.
 */
const http = require("http");
const os = require("os");
const crypto = require("crypto");
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const VIRTUAL_ADAPTER_RE = /wsl|hyper-v|vethernet|docker|virtualbox|vmware|tailscale|zerotier|loopback/i;
function getPhysicalLanIps() {
    const ifaces = os.networkInterfaces();
    const physical = [];
    const fallback = [];
    for (const [name, addrs] of Object.entries(ifaces)) {
        if (!addrs)
            continue;
        const isVirtual = VIRTUAL_ADAPTER_RE.test(name);
        for (const addr of addrs) {
            if (addr.family !== "IPv4" || addr.internal)
                continue;
            if (addr.address.startsWith("169.254."))
                continue;
            if (isVirtual)
                fallback.push(addr.address);
            else
                physical.push(addr.address);
        }
    }
    return physical.length > 0 ? physical : fallback;
}
function encodeWsTextFrame(text) {
    const payload = Buffer.from(text, "utf8");
    const len = payload.length;
    let header;
    if (len < 126) {
        header = Buffer.alloc(2);
        header[0] = 0x81;
        header[1] = len;
    }
    else if (len < 65536) {
        header = Buffer.alloc(4);
        header[0] = 0x81;
        header[1] = 126;
        header.writeUInt16BE(len, 2);
    }
    else {
        header = Buffer.alloc(10);
        header[0] = 0x81;
        header[1] = 127;
        header.writeBigUInt64BE(BigInt(len), 2);
    }
    return Buffer.concat([header, payload]);
}
function decodeWsFrames(buffer) {
    const messages = [];
    let offset = 0;
    while (offset + 2 <= buffer.length) {
        const firstByte = buffer[offset];
        const secondByte = buffer[offset + 1];
        const opcode = firstByte & 0x0f;
        const isMasked = (secondByte & 0x80) !== 0;
        let payloadLen = secondByte & 0x7f;
        let cursor = offset + 2;
        if (payloadLen === 126) {
            if (cursor + 2 > buffer.length)
                break;
            payloadLen = buffer.readUInt16BE(cursor);
            cursor += 2;
        }
        else if (payloadLen === 127) {
            if (cursor + 8 > buffer.length)
                break;
            payloadLen = Number(buffer.readBigUInt64BE(cursor));
            cursor += 8;
        }
        const maskLen = isMasked ? 4 : 0;
        if (cursor + maskLen + payloadLen > buffer.length)
            break;
        let maskKey = null;
        if (isMasked) {
            maskKey = buffer.subarray(cursor, cursor + 4);
            cursor += 4;
        }
        const payload = Buffer.from(buffer.subarray(cursor, cursor + payloadLen));
        if (maskKey) {
            for (let i = 0; i < payload.length; i++) {
                payload[i] ^= maskKey[i % 4];
            }
        }
        if (opcode === 0x01) {
            messages.push(payload.toString("utf8"));
        }
        offset = cursor + payloadLen;
    }
    return { messages, remainder: buffer.subarray(offset) };
}
class LanSyncHost {
    constructor(onFrame, onClientChange) {
        this.server = null;
        this.port = 0;
        this.clients = new Map();
        this.onFrame = onFrame;
        this.onClientChange = onClientChange;
    }
    async start(startPort = 8452) {
        if (this.server && this.port > 0) {
            return {
                port: this.port,
                lanEndpoints: getPhysicalLanIps().map((ip) => `${ip}:${this.port}`),
            };
        }
        for (let p = startPort; p < startPort + 10; p++) {
            try {
                await this.listenOnPort(p);
                this.port = p;
                return {
                    port: p,
                    lanEndpoints: getPhysicalLanIps().map((ip) => `${ip}:${p}`),
                };
            }
            catch {
                // try next port
            }
        }
        throw new Error("Unable to bind LAN sync port (8452-8461)");
    }
    listenOnPort(port) {
        return new Promise((resolve, reject) => {
            const srv = http.createServer((_req, res) => {
                res.writeHead(200, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ app: "pacific-budget", syncVersion: 2 }));
            });
            srv.on("upgrade", (req, socket) => {
                const key = req.headers["sec-websocket-key"];
                if (!key) {
                    socket.destroy();
                    return;
                }
                const accept = crypto
                    .createHash("sha1")
                    .update(key + WS_GUID)
                    .digest("base64");
                socket.write("HTTP/1.1 101 Switching Protocols\r\n" +
                    "Upgrade: websocket\r\n" +
                    "Connection: Upgrade\r\n" +
                    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
                const clientId = crypto.randomBytes(8).toString("hex");
                this.clients.set(clientId, socket);
                this.onClientChange(this.clients.size);
                let rxBuf = Buffer.alloc(0);
                socket.on("data", (chunk) => {
                    rxBuf = Buffer.concat([rxBuf, chunk]);
                    const { messages, remainder } = decodeWsFrames(rxBuf);
                    rxBuf = remainder;
                    for (const msg of messages) {
                        this.onFrame(clientId, msg);
                    }
                });
                const cleanup = () => {
                    if (this.clients.delete(clientId)) {
                        this.onClientChange(this.clients.size);
                    }
                };
                socket.on("close", cleanup);
                socket.on("error", cleanup);
            });
            srv.once("error", reject);
            srv.listen(port, "0.0.0.0", () => {
                this.server = srv;
                resolve();
            });
        });
    }
    sendToClient(clientId, rawJson) {
        const socket = this.clients.get(clientId);
        if (socket && !socket.destroyed) {
            socket.write(encodeWsTextFrame(rawJson));
        }
    }
    broadcast(rawJson) {
        const frame = encodeWsTextFrame(rawJson);
        for (const socket of this.clients.values()) {
            if (!socket.destroyed)
                socket.write(frame);
        }
    }
    stop() {
        for (const socket of this.clients.values()) {
            try {
                socket.destroy();
            }
            catch { /* ignore */ }
        }
        this.clients.clear();
        if (this.server) {
            try {
                this.server.close();
            }
            catch { /* ignore */ }
            this.server = null;
            this.port = 0;
        }
    }
}
exports.LanSyncHost = LanSyncHost;
