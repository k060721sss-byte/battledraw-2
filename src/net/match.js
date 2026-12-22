// 온라인 매칭: 방 코드 / 아무나 매칭. 공개 MQTT 브로커를 우체국처럼 씀.
//  - 각자 자기 우편함 토픽(p/<내 id>)을 구독하고, 상대 우편함에 JSON을 보냄
//  - 방 코드: room/<코드> 에 방장 id를 남겨둠(retained) → 손님이 읽고 방장 우편함에 join
//    브로커가 retained를 보관해주지 않을 때도 있어서, 손님은 room에 ask를 보내 방장에게 직접 물어봄 → 방장이 id를 다시 보냄
//  - 아무나: lobby 에 기다리는 사람 id를 남겨둠(retained) → 다음 사람이 읽고 join, 응답 없으면 자기가 대기자가 됨
import { createRelay } from './mqtt.js';

const NS = 'wiw/v2';
const rid = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b & 31]).join('');

export async function createMatcher({ onCount } = {}) {
  const me = rid(10);
  // 브로커 여러 곳에 동시 연결 (끊기면 알아서 다시 붙음). 비정상 종료 시 남기는 유언(will)은 '나갔을 수도 있음' 신호로만 씀
  const client = await createRelay({ clientId: 'wiw-' + me, will: { topic: `${NS}/gone/${me}`, payload: '1' }, onCount });
  const inbox = `${NS}/p/${me}`;
  client.subscribe(inbox);

  let mode = null;           // 'random' | 'host' | 'join'
  let peer = null, matched = false;
  let onMatch = null, onFail = null, onPeerMsg = null, onPeerGone = null, onStatus = null;
  let lobbyNow = null;       // 로비에 지금 남아 있는 대기자 id
  const tried = new Set();
  const timers = new Set();
  const later = (ms, fn) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; };
  const clearTimers = () => { timers.forEach(clearTimeout); timers.clear(); };
  let putRoom = null;        // 방 표시 (다시) 남기기
  let joinT = 0, roomCode = null, refreshT = 0, pending = null;   // pending: join 보내고 답 기다리는 상대

  let seq = 0;
  const sendTo = (id, obj) => client.publish(`${NS}/p/${id}`, JSON.stringify({ ...obj, from: me, mid: me + (++seq) }));
  // 중요한 한 번짜리 메시지(join)는 답이 올 때까지 몇 번 더 보냄 (공개 브로커는 QoS0이라 드물게 유실)
  let resendT = 0;
  const sendRetry = (id, obj, times = 3, gap = 1100) => { clearInterval(resendT); let n = 0; sendTo(id, obj); resendT = setInterval(() => { if (matched || ++n >= times) clearInterval(resendT); else sendTo(id, obj); }, gap); };

  function matchWith(id, role, info) {
    matched = true; peer = id; clearTimers(); clearInterval(refreshT);
    if (mode === 'random') { if (lobbyNow === me) client.publish(`${NS}/lobby`, '', true); client.unsubscribe(`${NS}/lobby`); }
    if (roomCode) { client.publish(`${NS}/room/${roomCode}`, '', true); client.unsubscribe(`${NS}/room/${roomCode}`); }
    client.subscribe(`${NS}/gone/${id}`);
    onMatch && onMatch({ peer: id, role, info });
  }

  // 아무나 매칭: 로비 대기자에게 join 시도
  function tryJoin(id) {
    if (matched || tried.has(id) || id === me) return false;
    tried.add(id); pending = id;
    sendRetry(id, { t: 'join', info: api.info });
    clearTimeout(joinT);
    joinT = later(4500, () => { if (pending === id) pending = null; if (!matched) becomeWaiter(); });   // 응답 없음 → 이미 떠난 사람
    onStatus && onStatus('joining');
    return true;
  }
  function becomeWaiter() {
    if (matched || mode !== 'random' || pending) return;
    if (lobbyNow && lobbyNow !== me && !tried.has(lobbyNow)) { tryJoin(lobbyNow); return; }
    client.publish(`${NS}/lobby`, JSON.stringify({ id: me }), true);
    onStatus && onStatus('waiting');
  }

  client.onMessage((topic, msg) => {
    if (topic === `${NS}/lobby`) {
      let id = null; try { id = msg ? JSON.parse(msg).id : null; } catch {}
      lobbyNow = id;
      if (mode === 'random' && !matched && id && id !== me) tryJoin(id);   // 누가 기다리는 중 (내 대기 표시를 덮어쓴 사람 포함)
      return;
    }
    if (roomCode && topic === `${NS}/room/${roomCode}`) {
      if (mode === 'host' && putRoom && msg.startsWith('{"ask"')) { putRoom(); return; }
      let id = null; try { id = msg ? JSON.parse(msg).id : null; } catch {}
      if (mode === 'join' && !matched && id && id !== me && !tried.has(id)) {
        tried.add(id);
        sendRetry(id, { t: 'join', info: api.info, code: roomCode });
        clearTimeout(joinT);
        joinT = later(5000, () => { if (!matched) fail('방을 찾을 수 없어요'); });
      }
      if (mode === 'host' && !matched && id && id !== me) roomTaken = true;
      return;
    }
    if (peer && topic === `${NS}/gone/${peer}`) { if (msg) onPeerGone && onPeerGone('suspect'); return; }   // 브로커 하나만 끊겼을 수도 → 하트비트로 확인
    if (topic !== inbox) return;
    let m; try { m = JSON.parse(msg); } catch { return; }
    if (!m || !m.from) return;
    if (matched) {
      if (m.from !== peer) { if (m.t === 'join') sendTo(m.from, { t: 'busy' }); else if (m.t === 'welcome') sendTo(m.from, { t: 'bye' }); return; }
      if (m.t === 'join') { sendTo(peer, { t: 'welcome' }); return; }   // 내 welcome이 유실돼 다시 온 join
      if (m.t === 'welcome') return;
      if (m.t === 'bye') { onPeerGone && onPeerGone('bye'); return; }
      onPeerMsg && onPeerMsg(m);
      return;
    }
    if (m.t === 'join') {
      // 내가 다른 사람에게 join 보내놓고 답 기다리는 중이면 거절 (서로 동시에 보낸 경우엔 id 작은 쪽이 방장)
      if (mode === 'random' && pending && !(pending === m.from && me < m.from)) { if (pending !== m.from) sendTo(m.from, { t: 'busy' }); return; }
      const ok = (mode === 'random') || (mode === 'host' && m.code === roomCode);
      if (!ok) { sendTo(m.from, { t: 'busy' }); return; }
      sendTo(m.from, { t: 'welcome' });
      matchWith(m.from, 'host', m.info);
      setTimeout(() => { if (peer === m.from) sendTo(m.from, { t: 'welcome' }); }, 700);   // 한 번 더 (유실 대비, 받는 쪽은 중복 무시)
    } else if (m.t === 'welcome') {
      if (mode === 'random' || mode === 'join') matchWith(m.from, 'guest', null);
    } else if (m.t === 'busy') {
      if (mode === 'random') { clearTimeout(joinT); pending = null; becomeWaiter(); }
      else if (mode === 'join') fail('방이 이미 찼어요');
    }
  });

  let roomTaken = false;
  function fail(msg) { clearTimers(); const f = onFail; api.cancel(); f && f(msg); }

  const api = {
    me, info: null,
    get peer() { return peer; },
    get matched() { return matched; },
    on(ev, fn) { ({ match: () => (onMatch = fn), fail: () => (onFail = fn), msg: () => (onPeerMsg = fn), gone: () => (onPeerGone = fn), status: () => (onStatus = fn) })[ev](); },
    random() {
      mode = 'random'; tried.clear(); lobbyNow = null;
      client.subscribe(`${NS}/lobby`);
      onStatus && onStatus('searching');
      later(1500, () => becomeWaiter());   // 남아 있던 대기자가 없으면 내가 대기
      // 오래 기다리면 대기 표시를 다시 남김 (누가 지웠을 수도 있음)
      refreshT = setInterval(() => { if (lobbyNow !== me) becomeWaiter(); }, 12000);
    },
    async host() {
      mode = 'host';
      for (let i = 0; i < 6; i++) {
        roomCode = String(1000 + Math.floor(Math.random() * 9000)); roomTaken = false;
        client.subscribe(`${NS}/room/${roomCode}`);
        await new Promise((r) => later(900, r));
        if (mode !== 'host') return null;
        if (!roomTaken) break;
        client.unsubscribe(`${NS}/room/${roomCode}`);
      }
      const topic = `${NS}/room/${roomCode}`;
      putRoom = () => { if (!matched) client.publish(topic, JSON.stringify({ id: me }), true); };
      putRoom();
      refreshT = setInterval(putRoom, 20000);
      return roomCode;
    },
    join(code) {
      mode = 'join'; roomCode = code; tried.clear();
      client.subscribe(`${NS}/room/${code}`);
      const ask = () => { if (!matched && !tried.size) client.publish(`${NS}/room/${code}`, JSON.stringify({ ask: me })); };
      ask();
      refreshT = setInterval(ask, 1000);
      later(7000, () => { if (!matched && !tried.size) fail('방을 찾을 수 없어요'); });
    },
    send(obj) { if (peer) sendTo(peer, obj); },
    cancel() {
      clearTimers(); clearInterval(refreshT); clearInterval(resendT);
      if (!matched) {
        if (mode === 'random') { if (lobbyNow === me) client.publish(`${NS}/lobby`, '', true); client.unsubscribe(`${NS}/lobby`); }
        if (mode === 'host' && roomCode) client.publish(`${NS}/room/${roomCode}`, '', true);
        if (roomCode) client.unsubscribe(`${NS}/room/${roomCode}`);
      }
      mode = null; roomCode = null; pending = null; putRoom = null;
      onMatch = onFail = onStatus = null;
    },
    close() {
      if (matched && peer) sendTo(peer, { t: 'bye' });
      api.cancel();
      onPeerMsg = onPeerGone = null;
      setTimeout(() => client.end(), 150);
    },
  };
  return api;
}
