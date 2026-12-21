// 아주 작은 MQTT 3.1.1 클라이언트 (WebSocket, QoS 0만). 온라인 대전 중계용.
// 공개 브로커를 쓰므로 계정·서버 없이 동작. 주고받는 내용은 공개 채널이라 비밀 정보는 넣지 말 것.
const enc = new TextEncoder(), dec = new TextDecoder();

function str(s) { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; }
function varLen(n) { const out = []; do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; out.push(d); } while (n > 0); return out; }
function packet(type, body) { return new Uint8Array([type, ...varLen(body.length), ...body]); }
function bytes(s) { return s instanceof Uint8Array ? [...s] : [...enc.encode(s)]; }

export function connectMqtt(url, { clientId, will, keepAlive = 30, timeout = 6000 } = {}) {
  return new Promise((resolve, reject) => {
    let ws;
    try { ws = new WebSocket(url, 'mqtt'); } catch (e) { reject(e); return; }
    ws.binaryType = 'arraybuffer';
    const handlers = new Set(), closeHandlers = new Set();
    let buf = new Uint8Array(0), pid = 1, ping = 0, open = false, done = false;
    const fail = (e) => { if (done) return; done = true; clearTimeout(tm); try { ws.close(); } catch {} reject(e); };
    const tm = setTimeout(() => fail(new Error('timeout')), timeout);
    const send = (p) => { if (ws.readyState === 1) ws.send(p); };

    const client = {
      url,
      get connected() { return open && ws.readyState === 1; },
      publish(topic, payload, retain = false) {
        send(packet(0x30 | (retain ? 1 : 0), [...str(topic), ...bytes(payload)]));
      },
      subscribe(topic) {
        const id = pid++ & 0xffff || 1;
        send(packet(0x82, [id >> 8, id & 255, ...str(topic), 0]));
      },
      unsubscribe(topic) {
        const id = pid++ & 0xffff || 1;
        send(packet(0xa2, [id >> 8, id & 255, ...str(topic)]));
      },
      onMessage(fn) { handlers.add(fn); return () => handlers.delete(fn); },
      onClose(fn) { closeHandlers.add(fn); },
      end() { clearInterval(ping); if (ws.readyState === 1) ws.send(new Uint8Array([0xe0, 0])); try { ws.close(); } catch {} },
    };

    ws.onopen = () => {
      let flags = 0x02;   // clean session
      const payload = [...str(clientId)];
      if (will) { flags |= 0x04 | (will.retain ? 0x20 : 0); payload.push(...str(will.topic), ...str(will.payload)); }
      send(packet(0x10, [...str('MQTT'), 4, flags, keepAlive >> 8, keepAlive & 255, ...payload]));
    };
    ws.onerror = () => fail(new Error('ws error'));
    ws.onclose = () => { clearInterval(ping); if (!done) fail(new Error('closed')); else if (open) { open = false; closeHandlers.forEach((f) => f()); } };
    ws.onmessage = (ev) => {
      const chunk = new Uint8Array(ev.data);
      const nb = new Uint8Array(buf.length + chunk.length); nb.set(buf); nb.set(chunk, buf.length); buf = nb;
      for (;;) {
        if (buf.length < 2) break;
        let len = 0, mul = 1, i = 1, b;
        do { if (i >= buf.length) return; b = buf[i++]; len += (b & 127) * mul; mul *= 128; } while (b & 128);
        if (buf.length < i + len) break;
        const type = buf[0], body = buf.subarray(i, i + len);
        buf = buf.slice(i + len);
        const kind = type >> 4;
        if (kind === 2) {   // CONNACK
          if (body[1] !== 0) { fail(new Error('refused ' + body[1])); return; }
          done = true; open = true; clearTimeout(tm);
          ping = setInterval(() => send(new Uint8Array([0xc0, 0])), keepAlive * 500);
          resolve(client);
        } else if (kind === 3) {   // PUBLISH
          const tl = (body[0] << 8) | body[1];
          const topic = dec.decode(body.subarray(2, 2 + tl));
          let off = 2 + tl;
          if ((type >> 1) & 3) off += 2;   // QoS>0면 packet id (우린 QoS0만 구독하지만 혹시)
          const msg = dec.decode(body.subarray(off));
          const retained = !!(type & 1);
          handlers.forEach((f) => { try { f(topic, msg, retained); } catch (e) { console.error(e); } });
        }
      }
    };
  });
}

// 브로커 목록: 앞에서부터 시도 (두 사람이 같은 브로커에 붙어야 만남)
export const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];
export async function connectAny(opts) {
  const o = new URLSearchParams(location.search).get('mqtt');   // 테스트용: ?mqtt=ws://localhost:9001
  const list = o ? [o] : BROKERS;
  let err;
  for (const url of list) {
    try { return await connectMqtt(url, opts); } catch (e) { err = e; }
  }
  throw err || new Error('no broker');
}
