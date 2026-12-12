/* Snake Room v1.0 — static, host-authoritative multiplayer. No AI / bot code. */
(function (root) {
  'use strict';
  const C = Object.freeze({ version: 'sr5-1', size: 2200, capacity: 5, foodCount: 650, maxFood: 1100,
    startLength: 180, minLength: 100, maxLength: 1800, speed: 155, boostSpeed: 275,
    turnRate: 3.8, radius: 12, spawnShield: 2.5, tick: 1 / 60 });
  const COLORS = ['#b5fa82', '#b69aff', '#ffc780', '#79d8ff', '#ff91b6'];
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const round = x => Math.round(x * 10) / 10;
  function distSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  }
  class Engine {
    constructor(humans) {
      if (!Array.isArray(humans) || humans.length !== C.capacity || new Set(humans.map(h => h.id)).size !== C.capacity)
        throw new Error('A round requires exactly five distinct human seats.');
      this.time = 0; this.foodSerial = 0; this.snakes = new Map(); this.food = new Map();
      this.foodAdd = []; this.foodRemove = []; this.events = [];
      humans.forEach((h, i) => {
        const a = i * Math.PI * 2 / C.capacity;
        this.snakes.set(h.id, this.makeSnake(h, C.size / 2 + Math.cos(a) * 590,
          C.size / 2 + Math.sin(a) * 590, a + Math.PI / 2));
      });
      for (let i = 0; i < C.foodCount; i++) this.addFood(rnd(28, C.size - 28), rnd(28, C.size - 28));
    }
    makeSnake(h, x, y, a, stats) {
      const path = [];
      for (let d = 0; d <= C.startLength; d += 2.6) path.push([x - Math.cos(a) * d, y - Math.sin(a) * d]);
      return { id: h.id, name: h.name, color: h.color, x, y, a, input: { a, boost: false }, alive: true,
        len: C.startLength, best: stats?.best || C.startLength, kills: stats?.kills || 0,
        shield: this.time + C.spawnShield, path, death: '', diedAt: -100, boost: false, boostDrop: 0 };
    }
    addFood(x, y, value = 3, color = Math.floor(rnd(0, COLORS.length))) {
      if (this.food.size >= C.maxFood) return;
      const f = [++this.foodSerial, round(clamp(x, 15, C.size - 15)), round(clamp(y, 15, C.size - 15)), value, color];
      this.food.set(f[0], f); this.foodAdd.push(f); return f;
    }
    setInput(id, a, boost) {
      const s = this.snakes.get(id);
      if (s && Number.isFinite(a) && Math.abs(a) < 100) s.input = { a: wrap(a), boost: boost === true };
    }
    respawn(id) {
      const old = this.snakes.get(id);
      if (!old || old.alive || this.time - old.diedAt < 1.5) return false;
      let x = C.size / 2, y = C.size / 2;
      for (let i = 0; i < 80; i++) {
        x = rnd(260, C.size - 260); y = rnd(260, C.size - 260);
        let clear = true;
        for (const s of this.snakes.values()) if (s.alive) {
          for (let j = 0; j < s.path.length; j += 8) if (Math.hypot(x - s.path[j][0], y - s.path[j][1]) < 160) clear = false;
        }
        if (clear) break;
      }
      this.snakes.set(id, this.makeSnake(old, x, y, rnd(-Math.PI, Math.PI), old)); return true;
    }
    kill(id, reason, killerId) {
      const s = this.snakes.get(id); if (!s || !s.alive) return;
      s.alive = false; s.death = reason; s.diedAt = this.time; s.boost = false;
      if (killerId && killerId !== id) { const k = this.snakes.get(killerId); if (k) k.kills++; }
      const stride = Math.max(1, Math.ceil(s.path.length / 90));
      for (let i = 0; i < s.path.length; i += stride) this.addFood(s.path[i][0] + rnd(-5, 5), s.path[i][1] + rnd(-5, 5), 5, s.color);
      this.events.push({ id, reason, killerId });
    }
    tick(dt = C.tick) {
      this.time += dt;
      const live = [...this.snakes.values()].filter(s => s.alive);
      const deaths = new Map();
      for (const s of live) {
        s.px = s.x; s.py = s.y;
        s.a += clamp(wrap(s.input.a - s.a), -C.turnRate * dt, C.turnRate * dt); s.a = wrap(s.a);
        s.boost = s.input.boost && s.len > C.minLength + 1;
        const speed = s.boost ? C.boostSpeed : C.speed;
        s.x += Math.cos(s.a) * speed * dt; s.y += Math.sin(s.a) * speed * dt;
        if (s.boost) {
          s.len = Math.max(C.minLength, s.len - 12 * dt); s.boostDrop += dt;
          if (s.boostDrop >= .25) { s.boostDrop = 0; const tail = s.path[s.path.length - 1]; this.addFood(tail[0], tail[1], 2, s.color); }
        }
        s.path.unshift([s.x, s.y]);
        let length = 0, keep = s.path.length;
        for (let j = 1; j < s.path.length; j++) {
          length += Math.hypot(s.path[j][0] - s.path[j - 1][0], s.path[j][1] - s.path[j - 1][1]);
          if (length >= s.len) { keep = j + 1; break; }
        }
        s.path.length = keep;
        if (s.x < C.radius || s.y < C.radius || s.x > C.size - C.radius || s.y > C.size - C.radius)
          deaths.set(s.id, ['به مرز میدان برخورد کردی.', null]);
      }
      // Simultaneous head-on contact: both are eliminated, regardless of size.
      for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
        const a = live[i], b = live[j];
        if (a.shield > this.time || b.shield > this.time) continue;
        const rx = a.px - b.px, ry = a.py - b.py;
        const vx = a.x - a.px - (b.x - b.px), vy = a.y - a.py - (b.y - b.py);
        const t = clamp(-(rx * vx + ry * vy) / (vx * vx + vy * vy || 1), 0, 1);
        if (Math.hypot(rx + vx * t, ry + vy * t) < C.radius * 1.75) {
          deaths.set(a.id, ['سر به سر با یک مار برخورد کردی.', null]);
          deaths.set(b.id, ['سر به سر با یک مار برخورد کردی.', null]);
        }
      }
      for (const s of live) {
        if (s.shield > this.time || deaths.has(s.id)) continue;
        for (const o of live) {
          if (o.id === s.id || o.shield > this.time) continue; // Own body is safe. Never test it as an enemy.
          for (let j = 12; j < o.path.length - 1; j += 3) {
            const p = o.path[j], q = o.path[Math.min(j + 3, o.path.length - 1)];
            if (distSegment(s.x, s.y, p[0], p[1], q[0], q[1]) < C.radius * 1.6) {
              deaths.set(s.id, ['سرت به بدن «' + o.name + '» برخورد کرد.', o.id]); break;
            }
          }
          if (deaths.has(s.id)) break;
        }
      }
      for (const [id, [reason, killer]] of deaths) this.kill(id, reason, killer);
      for (const s of live) if (s.alive) {
        for (const [id, f] of this.food) if (distSegment(f[1], f[2], s.px, s.py, s.x, s.y) < C.radius + 7) {
          s.len = Math.min(C.maxLength, s.len + f[3]); s.best = Math.max(s.best, s.len);
          this.food.delete(id); this.foodRemove.push(id);
        }
      }
      while (this.food.size < C.foodCount) this.addFood(rnd(28, C.size - 28), rnd(28, C.size - 28));
    }
    snapshot() {
      return { time: round(this.time), snakes: [...this.snakes.values()].map(s => {
        const p = s.path.filter((_, i) => i % 4 === 0).map(a => [round(a[0]), round(a[1])]);
        const tail = s.path[s.path.length - 1]; if (tail) p.push([round(tail[0]), round(tail[1])]);
        return { id: s.id, name: s.name, color: s.color, x: round(s.x), y: round(s.y), a: round(s.a),
          len: Math.floor(s.len), best: Math.floor(s.best), kills: s.kills, alive: s.alive, boost: s.boost,
          shield: Math.max(0, round(s.shield - this.time)), path: p, death: s.death };
      }) };
    }
    flushFood() {
      const out = { add: this.foodAdd, remove: this.foodRemove };
      this.foodAdd = []; this.foodRemove = []; this.events = []; return out;
    }
  }
  const exports = { Engine, C, COLORS, distSegment, wrap };
  if (typeof module !== 'undefined' && module.exports) module.exports = exports;
  root.SnakeRoomEngine = exports;
  if (typeof document === 'undefined') return;

  const $ = id => document.getElementById(id);
  const fa = n => Math.floor(n).toLocaleString('fa-IR');
  const cleanName = n => String(n || '').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 20);
  const digits = s => String(s).replace(/[۰-۹]/g, ch => String(ch.charCodeAt(0) - 1776)).replace(/[٠-٩]/g, ch => String(ch.charCodeAt(0) - 1632)).replace(/[^0-9]/g, '');
  const randomCode = () => String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
  const peerRoom = code => 'snakeroom-sr5-1-' + code;
  const PEER_OPTIONS = { debug: 0, config: { iceServers: [
    { urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }
  ] } }; // Public PeerJS Cloud signaling. No private keys and no bundled TURN credentials.
  let color = COLORS[0], peer = null, upstream = null, role = null, myId = null, code = '', phase = 'menu';
  let members = new Map(), pending = new Set(), engine = null, seq = 0, lastSeq = -1, roundId = 0;
  let view = null, viewTime = 0, foods = new Map(), renderTracks = new Map();
  let paused = false, busy = false, generation = 0, connectionTimer = null, heartbeatTimer = null;
  let lastHostSeen = 0, lastBroadcast = 0, lastFullFood = 0, accumulator = 0, lastFrame = performance.now();
  let toastTimer, inputSeq = 0, lastInput = 0, angle = 0, mouseActive = false, mouse = { x: 0, y: 0 };
  let spaceBoost = false, pointerBoost = false, touchBoost = false, joystickAngle = null, joystickPointer = null;
  const keys = new Set(), camera = { x: C.size / 2, y: C.size / 2, scale: 1 };
  const canvas = $('arena'), ctx = canvas.getContext('2d', { alpha: false }), mapCtx = $('minimap').getContext('2d');
  let W = innerWidth, H = innerHeight, DPR = 1;
  const safelySend = (c, msg) => { if (!c?.open) return false; try { c.send(msg); return true; } catch (_) { return false; } };
  const buffered = c => c?.dataChannel?.bufferedAmount || 0;
  function toast(text) {
    $('toast').textContent = text; $('toast').classList.remove('hidden'); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toast').classList.add('hidden'), 4800);
  }
  function menuStatus(text, error = false) { $('menuStatus').textContent = text; $('menuStatus').classList.toggle('error', error); }
  function setBusy(value) { busy = value; $('hostBtn').disabled = value; $('joinBtn').disabled = value; }
  function name() {
    const n = cleanName($('playerName').value);
    if (!n) { menuStatus('اول اسم خودت را بنویس.', true); $('playerName').focus(); return null; }
    try { localStorage.setItem('snakeroom-name', n); } catch (_) {} return n;
  }
  function show(next) {
    phase = next; $('menu').classList.toggle('hidden', next !== 'menu');
    $('lobby').classList.toggle('hidden', next !== 'lobby'); $('hud').classList.toggle('hidden', next !== 'playing');
    if (next !== 'playing') {
      $('deathOverlay').classList.add('hidden'); $('pauseOverlay').classList.add('hidden');
      spaceBoost = pointerBoost = touchBoost = false; keys.clear(); joystickAngle = null;
    }
    $('resetBtn').classList.toggle('hidden', role !== 'host');
  }
  function shutdown(message, error = false) {
    generation++; clearTimeout(connectionTimer); clearInterval(heartbeatTimer);
    const oldPeer = peer; peer = null; const links = [...members.values()].map(m => m.conn).filter(Boolean);
    if (role === 'host') for (const c of links) safelySend(c, { t: 'closed', reason: message || 'هاست اتاق را بست.' });
    if (role === 'guest') safelySend(upstream, { t: 'leave' });
    role = null; upstream = null; myId = null; code = ''; members = new Map();
    engine = null; view = null; foods.clear(); renderTracks.clear(); lastSeq = -1; paused = false;
    for (const c of pending) c.close(); pending.clear();
    if (oldPeer) setTimeout(() => oldPeer.destroy(), 100);
    show('menu'); setBusy(false); menuStatus(message || 'از اتاق خارج شدی.', error);
  }
  function roster() { return [...members.values()].map(({ id, name, color, host }) => ({ id, name, color, host })); }
  function updateLobby(players) {
    $('roomCode').textContent = code; $('hudCode').textContent = code;
    $('seatCount').textContent = fa(players.length) + ' از ۵'; $('seatList').replaceChildren();
    for (let i = 0; i < C.capacity; i++) {
      const p = players[i], row = document.createElement('div'); row.className = 'seat' + (!p ? ' empty' : '');
      const avatar = document.createElement('span'); avatar.className = 'seat-avatar';
      avatar.textContent = p ? cleanName(p.name).slice(0, 1) : '+'; if (p) avatar.style.background = p.color;
      const label = document.createElement('span'); label.textContent = p ? p.name + (p.id === myId ? ' (شما)' : '') : 'منتظر دوست بعدی…';
      const tag = document.createElement('span'); tag.className = 'seat-tag'; tag.textContent = p ? (p.host ? 'هاست' : 'متصل') : 'جای خالی';
      row.append(avatar, label, tag); $('seatList').append(row);
    }
    const full = players.length === C.capacity;
    $('startBtn').disabled = role !== 'host' || !full;
    $('startBtn').textContent = role !== 'host' ? 'منتظر شروع توسط هاست…' : full ? 'شروع بازی · هر ۵ نفر آماده‌اند' : 'منتظر تکمیل ۵ نفر…';
    $('lobbyStatus').textContent = full ? 'همه رسیدند. فقط هاست می‌تواند بازی را شروع کند.' : 'برای شروع، ' + fa(C.capacity - players.length) + ' دوست دیگر باید وارد شود.';
  }
  function broadcastLobby(note = '') {
    const msg = { t: 'lobby', version: C.version, players: roster(), code, note };
    for (const m of members.values()) if (m.conn) safelySend(m.conn, msg);
    updateLobby(msg.players); if (note) toast(note);
  }
  function dropMember(id, reason = 'ارتباط یک بازیکن قطع شد.') {
    const m = members.get(id); if (!m || m.host) return;
    members.delete(id); if (m.conn) m.conn.close();
    if (phase === 'playing') { engine = null; view = null; foods.clear(); renderTracks.clear(); paused = false; show('lobby'); }
    broadcastLobby(reason + ' برای بازی باید دوباره پنج نفر باشید.');
  }
  function errorText(err) {
    const t = err?.type;
    if (t === 'peer-unavailable') return 'اتاقی با این کد پیدا نشد؛ کد را بررسی کن و مطمئن شو هاست صفحه را باز نگه داشته.';
    if (t === 'browser-incompatible') return 'مرورگرت WebRTC را پشتیبانی نمی‌کند؛ Chrome، Edge یا Safari جدید را امتحان کن.';
    if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return 'ارتباط با سرویس اتصال برقرار نشد. اینترنت یا فیلتر شبکه را بررسی کن و دوباره تلاش کن.';
    return 'اتصال برقرار نشد. اینترنت دیگری یا هاست دیگری را امتحان کن.';
  }
  function setupPeerEvents(p, token) {
    p.on('error', err => {
      if (token !== generation || p !== peer) return;
      if (role === 'host' && err.type === 'unavailable-id' && busy) { createHost(true); return; }
      if (phase === 'menu') shutdown(errorText(err), true);
      else if (err.type === 'peer-unavailable' && role === 'guest') shutdown(errorText(err), true);
      else toast(errorText(err));
    });
    p.on('disconnected', () => {
      if (token !== generation || p !== peer) return;
      if (phase !== 'menu') toast('سرویس پیدا کردن اتاق قطع شد؛ اتصال موجود ادامه دارد. در حال تلاش مجدد…');
      setTimeout(() => { if (p === peer && !p.destroyed && p.disconnected) { try { p.reconnect(); } catch (_) {} } }, 2000);
    });
  }
  function heartbeat() {
    clearInterval(heartbeatTimer);
    heartbeatTimer = setInterval(() => {
      const now = performance.now();
      if (role === 'guest') {
        safelySend(upstream, { t: 'ping', ts: now });
        if (now - lastHostSeen > 12000) shutdown('هاست پاسخ نمی‌دهد. اتاق بسته شد؛ دوباره با کد وارد شو.', true);
      } else if (role === 'host') {
        for (const m of [...members.values()]) if (m.conn && now - m.lastSeen > 12000) dropMember(m.id, 'ارتباط «' + m.name + '» قطع شد.');
      }
    }, 2000);
  }
  function createHost(retry = false) {
    if (busy && !retry) return;
    const n = name(); if (!n) return;
    if (!root.Peer) { menuStatus('کتابخانه اتصال بارگذاری نشد؛ مطمئن شو peerjs.min.js کنار فایل‌ها هست.', true); return; }
    const token = ++generation;
    if (peer) peer.destroy(); clearTimeout(connectionTimer); members = new Map(); pending.clear();
    role = 'host'; code = randomCode(); myId = 'host'; engine = null; lastSeq = -1;
    setBusy(true); menuStatus('در حال ساخت اتاق و دریافت کد…');
    try { peer = new Peer(peerRoom(code), PEER_OPTIONS); } catch (e) { shutdown(errorText(e), true); return; }
    const p = peer; setupPeerEvents(p, token);
    connectionTimer = setTimeout(() => { if (token === generation && busy) shutdown('ساخت اتاق طول کشید. سرویس اتصال یا اینترنت در دسترس نیست؛ دوباره تلاش کن.', true); }, 18000);
    p.on('open', () => {
      if (token !== generation) return; clearTimeout(connectionTimer); setBusy(false);
      members.set(myId, { id: myId, name: n, color, host: true, inputSeq: -1 });
      show('lobby'); broadcastLobby(); heartbeat();
    });
    p.on('connection', conn => {
      if (token !== generation || role !== 'host') { conn.close(); return; }
      if (pending.size >= 8) { conn.close(); return; }
      pending.add(conn); let id = null, violations = 0, windowStart = performance.now(), count = 0;
      const helloTimer = setTimeout(() => { pending.delete(conn); if (!id) conn.close(); }, 6000);
      const reject = reason => { safelySend(conn, { t: 'reject', reason }); setTimeout(() => conn.close(), 150); };
      conn.on('data', data => {
        if (token !== generation || role !== 'host') return;
        const now = performance.now(); if (now - windowStart > 1000) { windowStart = now; count = 0; }
        if (++count > 80) { if (++violations > 3) { if (id) dropMember(id, 'یک اتصال غیرمجاز بسته شد.'); else conn.close(); } return; }
        if (!data || typeof data !== 'object' || Array.isArray(data)) return;
        let size; try { size = JSON.stringify(data).length; } catch (_) { return; } if (size > 2048) { conn.close(); return; }
        if (!id) {
          if (data.t !== 'hello') return;
          clearTimeout(helloTimer); pending.delete(conn);
          if (data.version !== C.version) { reject('نسخه بازی شما با هاست یکسان نیست. صفحه را تازه کن.'); return; }
          if (phase !== 'lobby') { reject('بازی شروع شده است؛ هاست باید اول همه را به لابی برگرداند.'); return; }
          if (members.size >= C.capacity) { reject('اتاق پر است. فقط ۵ بازیکن، شامل هاست، می‌توانند وارد شوند.'); return; }
          const playerName = cleanName(data.name);
          if (!playerName) { reject('اسم بازیکن معتبر نیست.'); return; }
          id = crypto.randomUUID();
          members.set(id, { id, name: playerName, color: COLORS.includes(data.color) ? data.color : COLORS[members.size],
            host: false, conn, lastSeen: now, inputSeq: -1, needsFood: true });
          safelySend(conn, { t: 'welcome', version: C.version, id, code }); broadcastLobby(); return;
        }
        const m = members.get(id); if (!m || m.conn !== conn) return;
        if (data.t === 'ping' && Number.isFinite(data.ts)) { m.lastSeen = now; safelySend(conn, { t: 'pong', ts: data.ts }); }
        else if (data.t === 'input' && Number.isSafeInteger(data.seq) && data.seq > m.inputSeq && Number.isFinite(data.a) && Math.abs(data.a) < 100 && typeof data.boost === 'boolean') {
          m.inputSeq = data.seq; m.lastSeen = now; if (phase === 'playing' && !paused) engine?.setInput(id, data.a, data.boost);
        } else if (data.t === 'respawn' && phase === 'playing' && !paused) engine?.respawn(id);
        else if (data.t === 'leave') dropMember(id, '«' + m.name + '» از اتاق خارج شد.');
      });
      conn.on('close', () => { clearTimeout(helloTimer); pending.delete(conn); if (token === generation && id) dropMember(id, 'ارتباط «' + (members.get(id)?.name || 'دوستت') + '» قطع شد.'); });
      conn.on('error', () => { conn.close(); });
    });
  }
  function joinRoom() {
    if (busy) return; const n = name(); if (!n) return;
    const room = digits($('roomInput').value);
    if (!/^\d{6}$/.test(room)) { menuStatus('کد اتاق باید دقیقاً ۶ رقم باشد.', true); $('roomInput').focus(); return; }
    if (!root.Peer) { menuStatus('peerjs.min.js بارگذاری نشده است؛ فایل‌ها را بررسی کن.', true); return; }
    const token = ++generation; role = 'guest'; code = room; lastSeq = -1; inputSeq = 0; setBusy(true);
    menuStatus('در حال پیدا کردن اتاق ' + room + '…');
    try { peer = new Peer(undefined, PEER_OPTIONS); } catch (e) { shutdown(errorText(e), true); return; }
    const p = peer; setupPeerEvents(p, token);
    connectionTimer = setTimeout(() => { if (token === generation && busy) shutdown('اتصال مستقیم برقرار نشد. مطمئن شو کد درست است؛ اینترنت یا هاست دیگری را امتحان کن.', true); }, 23000);
    p.on('connection', c => c.close());
    p.on('open', () => {
      if (token !== generation) return;
      upstream = p.connect(peerRoom(code), { reliable: true, serialization: 'binary', label: C.version });
      const c = upstream;
      c.on('open', () => { if (token === generation) safelySend(c, { t: 'hello', version: C.version, name: n, color }); });
      c.on('data', msg => {
        if (token !== generation || !msg || typeof msg !== 'object') return; lastHostSeen = performance.now();
        if (msg.t === 'welcome') {
          if (msg.version !== C.version || typeof msg.id !== 'string') { shutdown('نسخه بازی با هاست سازگار نیست.', true); return; }
          myId = msg.id; clearTimeout(connectionTimer); setBusy(false); show('lobby'); heartbeat();
        } else if (msg.t === 'lobby' && myId && Array.isArray(msg.players) && msg.players.length <= 5) {
          engine = null; view = null; renderTracks.clear(); foods.clear(); paused = false;
          show('lobby'); updateLobby(msg.players); if (msg.note) toast(msg.note);
        } else if (msg.t === 'state' && myId) receiveState(msg);
        else if (msg.t === 'pong' && Number.isFinite(msg.ts)) $('netInfo').textContent = fa(Math.max(0, performance.now() - msg.ts)) + ' ms';
        else if (msg.t === 'reject' || msg.t === 'closed') shutdown(String(msg.reason || 'اتاق بسته شد.').slice(0, 220), true);
      });
      c.on('close', () => { if (token === generation) shutdown('ارتباط با هاست قطع شد. با همان کد دوباره وارد شو، یا یک اتاق تازه بساز.', true); });
      c.on('error', () => { if (token === generation) shutdown('اتصال WebRTC برقرار نشد. اینترنت یا هاست دیگری را امتحان کن.', true); });
    });
  }
  function startGame() {
    if (role !== 'host' || phase !== 'lobby' || members.size !== C.capacity) return;
    engine = new Engine(roster()); roundId++; accumulator = 0; lastFrame = performance.now(); lastFullFood = 0;
    foods = engine.food; view = engine.snapshot(); renderTracks.clear(); paused = document.hidden;
    angle = engine.snakes.get(myId).a; mouseActive = false;
    for (const m of members.values()) m.needsFood = true;
    show('playing'); broadcastState(true);
  }
  function broadcastState(forceFull = false) {
    if (!engine || role !== 'host' || phase !== 'playing') return;
    const now = performance.now(), full = forceFull || now - lastFullFood >= 3000;
    if (full) lastFullFood = now;
    const diff = engine.flushFood(), snap = engine.snapshot();
    const packet = { t: 'state', version: C.version, seq: ++seq, round: roundId, paused, ...snap, ...diff };
    view = snap; viewTime = now; foods = engine.food;
    const simulation = engine;
    const fullPacket = { ...packet, add: [], remove: [], foods: [...engine.food.values()] };
    for (const m of [...members.values()]) if (m.conn) {
      if (engine !== simulation || phase !== 'playing') break;
      if (buffered(m.conn) > 180000) { m.needsFood = true; continue; }
      if (full || m.needsFood) {
        const sent = safelySend(m.conn, fullPacket); m.needsFood = !sent;
      } else if (!safelySend(m.conn, packet)) m.needsFood = true;
    }
    updateHud(); lastBroadcast = now;
  }
  function receiveState(msg) {
    if (msg.version !== C.version || !Number.isSafeInteger(msg.seq) || msg.seq <= lastSeq || !Array.isArray(msg.snakes) || msg.snakes.length > 5) return;
    lastSeq = msg.seq;
    const previousMe = view?.snakes.find(s => s.id === myId);
    const nextMe = msg.snakes.find(s => s.id === myId);
    if (msg.round !== roundId || (nextMe?.alive && !previousMe?.alive)) {
      angle = nextMe?.a || 0; mouseActive = false;
    }
    if (msg.round !== roundId) { roundId = msg.round; foods.clear(); renderTracks.clear(); }
    if (Array.isArray(msg.foods)) foods = new Map(msg.foods.slice(0, C.maxFood).map(f => [f[0], f]));
    else {
      if (Array.isArray(msg.add)) for (const f of msg.add) foods.set(f[0], f);
      if (Array.isArray(msg.remove)) for (const id of msg.remove) foods.delete(id);
    }
    view = { time: msg.time, snakes: msg.snakes }; viewTime = performance.now(); paused = !!msg.paused;
    if (phase !== 'playing') show('playing'); updateHud();
  }
  function updateHud() {
    if (!view) return; const me = view.snakes.find(s => s.id === myId);
    $('score').textContent = fa(me?.len || 0); $('hudCode').textContent = code;
    $('liveCount').textContent = fa(view.snakes.filter(s => s.alive).length); $('rankList').replaceChildren();
    const ranks = [...view.snakes].sort((a, b) => Number(b.alive) - Number(a.alive) || b.len - a.len);
    ranks.forEach((s, i) => {
      const row = document.createElement('div'); row.className = 'rank' + (s.id === myId ? ' me' : '');
      const rank = document.createElement('span'); rank.className = 'rank-num'; rank.textContent = i === 0 && s.alive ? '♛' : fa(i + 1);
      const dot = document.createElement('span'); dot.className = 'rank-dot'; dot.style.background = s.color;
      const n = document.createElement('span'); n.className = 'rank-name'; n.textContent = s.name;
      const score = document.createElement('span'); score.className = 'rank-score'; score.textContent = s.alive ? fa(s.len) : 'حذف';
      row.append(rank, dot, n, score); $('rankList').append(row);
    });
    $('pauseOverlay').classList.toggle('hidden', !paused);
    $('deathOverlay').classList.toggle('hidden', !me || me.alive || paused);
    if (me && !me.alive) {
      $('deathReason').textContent = me.death || 'از میدان حذف شدی.';
      $('deathStats').textContent = 'بیشترین طول: ' + fa(me.best) + ' · حذف حریف‌ها: ' + fa(me.kills);
    }
    if (role === 'host') $('netInfo').textContent = 'هاست · ' + fa(members.size) + ' بازیکن';
  }
  function resize() {
    W = innerWidth; H = innerHeight; DPR = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR); canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  }
  function currentInput() {
    let a = angle;
    if (joystickAngle !== null) a = joystickAngle;
    else {
      const dx = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'));
      const dy = Number(keys.has('s') || keys.has('arrowdown')) - Number(keys.has('w') || keys.has('arrowup'));
      if (dx || dy) a = Math.atan2(dy, dx);
      else if (mouseActive && Math.hypot(mouse.x - W / 2, mouse.y - H / 2) > 20) a = Math.atan2(mouse.y - H / 2, mouse.x - W / 2);
    }
    angle = a; return { a, boost: spaceBoost || pointerBoost || touchBoost };
  }
  function sendInput(now) {
    if (phase !== 'playing' || paused) return;
    const input = currentInput();
    if (role === 'host') engine?.setInput(myId, input.a, input.boost);
    else if (now - lastInput >= 33 && buffered(upstream) < 24000) {
      safelySend(upstream, { t: 'input', seq: ++inputSeq, ...input }); lastInput = now;
    }
    $('boostBtn').classList.toggle('active', input.boost);
  }
  function projectSnake(s, dt, now) {
    const old = renderTracks.get(s.id);
    if (!old || Math.hypot(old.x - s.x, old.y - s.y) > 130 || !s.alive || old.alive !== s.alive) {
      const t = { x: s.x, y: s.y, a: s.a, alive: s.alive }; renderTracks.set(s.id, t); return t;
    }
    const age = role === 'host' || paused ? 0 : Math.min(.12, Math.max(0, (now - viewTime) / 1000));
    const speed = s.boost ? C.boostSpeed : C.speed;
    let a = s.a;
    if (s.id === myId && !paused) a = wrap(s.a + clamp(wrap(angle - s.a), -C.turnRate * age, C.turnRate * age));
    const x = s.x + Math.cos(a) * speed * age, y = s.y + Math.sin(a) * speed * age;
    const k = 1 - Math.exp(-dt / .045);
    old.x += (x - old.x) * k; old.y += (y - old.y) * k; old.a += wrap(a - old.a) * k; old.alive = s.alive;
    return old;
  }
  function draw(now, dt) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (phase !== 'playing' || !view) { ctx.fillStyle = '#081c22'; ctx.fillRect(0, 0, W, H); return; }
    // Host and guests render the same referee state; guest head movement is predicted up to 120 ms.
    if (role === 'host' && engine) view = engine.snapshot();
    const me = view.snakes.find(s => s.id === myId);
    const focus = me?.alive ? me : view.snakes.find(s => s.alive) || me;
    const tracks = new Map(); for (const s of view.snakes) if (s.alive) tracks.set(s.id, projectSnake(s, dt, now));
    const target = focus ? tracks.get(focus.id) || focus : { x: C.size / 2, y: C.size / 2 };
    const k = 1 - Math.exp(-dt / .14); camera.x += (target.x - camera.x) * k; camera.y += (target.y - camera.y) * k;
    const scaleTarget = clamp(Math.min(W, H) / 760, .56, 1.16) * (1 - Math.min(.18, (me?.len || 0) / 10000));
    camera.scale += (scaleTarget - camera.scale) * (1 - Math.exp(-dt / .35));
    ctx.fillStyle = '#589ca1'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(camera.scale, camera.scale); ctx.translate(-camera.x, -camera.y);
    const x0 = camera.x - W / 2 / camera.scale - 60, y0 = camera.y - H / 2 / camera.scale - 60;
    const x1 = camera.x + W / 2 / camera.scale + 60, y1 = camera.y + H / 2 / camera.scale + 60;
    ctx.fillStyle = '#74b7ba'; ctx.fillRect(0, 0, C.size, C.size);
    ctx.strokeStyle = '#c8f5ed19'; ctx.lineWidth = 1;
    for (let y = Math.floor(y0 / 62) * 62; y < y1; y += 62) for (let x = Math.floor(x0 / 72) * 72; x < x1; x += 72) {
      const xx = x + (Math.abs(Math.round(y / 62)) % 2) * 36;
      ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i; const px = xx + Math.cos(a) * 36, py = y + Math.sin(a) * 36; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.closePath(); ctx.stroke();
    }
    const grid = ctx.createRadialGradient(C.size / 2, C.size / 2, 100, C.size / 2, C.size / 2, C.size / 1.2);
    grid.addColorStop(0, '#c0e9d915'); grid.addColorStop(1, '#2b5d7d30'); ctx.fillStyle = grid; ctx.fillRect(0, 0, C.size, C.size);
    ctx.strokeStyle = '#fdbc87'; ctx.lineWidth = 14; ctx.strokeRect(0, 0, C.size, C.size);
    ctx.strokeStyle = '#f8e5bd66'; ctx.lineWidth = 2; ctx.setLineDash([18, 12]); ctx.strokeRect(13, 13, C.size - 26, C.size - 26); ctx.setLineDash([]);
    for (const f of foods.values()) {
      const x = f[1], y = f[2]; if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const col = typeof f[4] === 'string' ? f[4] : COLORS[f[4] % COLORS.length];
      const r = f[3] > 3 ? 5.2 : 3.6;
      ctx.fillStyle = col + '24'; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff99'; ctx.beginPath(); ctx.arc(x - 1, y - 1, r * .3, 0, Math.PI * 2); ctx.fill();
    }
    const living = [...view.snakes].filter(s => s.alive).sort((a, b) => a.len - b.len);
    const king = [...living].sort((a, b) => b.len - a.len)[0]?.id;
    for (const s of living) {
      const t = tracks.get(s.id), p = s.path;
      if (!t || !p?.length) continue;
      ctx.save(); if (s.shield > 0) ctx.globalAlpha = .62 + Math.sin(now / 80) * .17;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const makePath = () => { ctx.beginPath(); ctx.moveTo(t.x, t.y); for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]); };
      ctx.shadowColor = '#0b495849'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 5;
      makePath(); ctx.strokeStyle = '#164d5880'; ctx.lineWidth = C.radius * 2 + 5; ctx.stroke();
      ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      if (s.boost) { makePath(); ctx.strokeStyle = s.color + '44'; ctx.lineWidth = C.radius * 2 + 15; ctx.stroke(); }
      makePath(); ctx.strokeStyle = s.color; ctx.lineWidth = C.radius * 2; ctx.stroke();
      makePath(); ctx.strokeStyle = '#ffffff24'; ctx.lineWidth = C.radius * 1.65; ctx.setLineDash([1, 12]); ctx.stroke(); ctx.setLineDash([]);
      makePath(); ctx.strokeStyle = '#ffffff25'; ctx.lineWidth = 4; ctx.stroke();
      ctx.translate(t.x, t.y); ctx.rotate(t.a);
      ctx.fillStyle = s.color; ctx.beginPath(); ctx.ellipse(0, 0, 16, 14, 0, 0, Math.PI * 2); ctx.fill();
      for (const y of [-8, 8]) { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(5, y, 6.3, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#13363f'; ctx.beginPath(); ctx.arc(7, y, 3, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
      ctx.font = (s.id === myId ? 'bold ' : '') + '13px Tahoma'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.strokeStyle = '#326775b0'; ctx.lineWidth = 4; ctx.strokeText(s.name + (s.id === myId ? ' · شما' : ''), t.x, t.y - 28);
      ctx.fillStyle = '#faffef'; ctx.fillText(s.name + (s.id === myId ? ' · شما' : ''), t.x, t.y - 28);
      if (s.id === king) { ctx.font = '23px serif'; ctx.fillStyle = '#fff0a0'; ctx.fillText('♛', t.x, t.y - 47); }
    }
    ctx.restore(); drawMap();
  }
  function drawMap() {
    const z = 146 / C.size; mapCtx.clearRect(0, 0, 146, 146);
    mapCtx.fillStyle = '#103b4388'; mapCtx.fillRect(0, 0, 146, 146);
    mapCtx.strokeStyle = '#d7f1d655'; mapCtx.lineWidth = 1; mapCtx.strokeRect(6, 6, 134, 134);
    for (const s of view?.snakes || []) if (s.alive) {
      mapCtx.strokeStyle = s.color + '99'; mapCtx.lineWidth = 2; mapCtx.beginPath();
      s.path.forEach((p, i) => i ? mapCtx.lineTo(p[0] * z, p[1] * z) : mapCtx.moveTo(p[0] * z, p[1] * z)); mapCtx.stroke();
      mapCtx.fillStyle = s.color; mapCtx.beginPath(); mapCtx.arc(s.x * z, s.y * z, s.id === myId ? 4 : 2.5, 0, Math.PI * 2); mapCtx.fill();
      if (s.id === myId) { mapCtx.strokeStyle = '#fff'; mapCtx.lineWidth = 1; mapCtx.stroke(); }
    }
  }
  function frame(now) {
    const dt = Math.min(.08, Math.max(0, (now - lastFrame) / 1000)); lastFrame = now;
    if (phase === 'playing') {
      sendInput(now);
      if (role === 'host' && engine && !paused) {
        accumulator += dt; let steps = 0;
        while (accumulator >= C.tick && steps < 5) { engine.tick(); accumulator -= C.tick; steps++; }
        if (steps >= 5) accumulator = 0;
      }
      if (role === 'host' && now - lastBroadcast > 66) broadcastState();
    }
    draw(now, dt); requestAnimationFrame(frame);
  }
  COLORS.forEach(c => {
    const b = document.createElement('button'); b.className = 'swatch' + (c === color ? ' selected' : '');
    b.style.background = c; b.setAttribute('aria-label', 'رنگ ' + ({ '#b5fa82': 'سبز', '#b69aff': 'بنفش', '#ffc780': 'نارنجی', '#79d8ff': 'آبی', '#ff91b6': 'صورتی' }[c]));
    b.setAttribute('aria-pressed', String(c === color));
    b.onclick = () => { color = c; for (const other of $('colorPicker').children) { const selected = other === b; other.classList.toggle('selected', selected); other.setAttribute('aria-pressed', String(selected)); } };
    $('colorPicker').append(b);
  });
  try { $('playerName').value = localStorage.getItem('snakeroom-name') || ''; } catch (_) {}
  $('roomInput').oninput = e => { e.target.value = digits(e.target.value).slice(0, 6); };
  $('roomInput').onkeydown = e => { if (e.key === 'Enter') joinRoom(); };
  $('hostBtn').onclick = () => createHost(); $('joinBtn').onclick = joinRoom; $('startBtn').onclick = startGame;
  $('leaveLobby').onclick = () => shutdown('از اتاق خارج شدی.');
  $('leaveGame').onclick = () => { if (confirm(role === 'host' ? 'با خروج هاست، اتاق برای همه بسته می‌شود. خارج می‌شوی؟' : 'از بازی و اتاق خارج می‌شوی؟')) shutdown('از اتاق خارج شدی.'); };
  $('resetBtn').onclick = () => {
    if (role !== 'host' || !confirm('بازی فعلی برای همه تمام شود و به لابی برگردید؟')) return;
    engine = null; view = null; renderTracks.clear(); foods.clear(); show('lobby'); broadcastLobby('همه به لابی برگشتند.');
  };
  $('respawnBtn').onclick = () => {
    if (paused) return;
    if (role === 'host') {
      if (!engine?.respawn(myId)) toast('کمی صبر کن و دوباره وارد میدان شو.');
      else { angle = engine.snakes.get(myId).a; mouseActive = false; }
    }
    else safelySend(upstream, { t: 'respawn' });
  };
  $('copyCode').onclick = async () => {
    try { await navigator.clipboard.writeText(code); toast('کد اتاق کپی شد: ' + code); }
    catch (_) { const sel = getSelection(); const range = document.createRange(); range.selectNodeContents($('roomCode')); sel.removeAllRanges(); sel.addRange(range); toast('کد انتخاب شد؛ آن را دستی کپی کن.'); }
  };
  addEventListener('resize', resize);
  addEventListener('keydown', e => {
    if (phase !== 'playing' || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const key = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', ' '].includes(key)) {
      e.preventDefault(); keys.add(key); if (key === ' ') spaceBoost = true;
    }
  });
  addEventListener('keyup', e => { keys.delete(e.key.toLowerCase()); if (e.key === ' ') spaceBoost = false; });
  canvas.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') { mouseActive = true; mouse.x = e.clientX; mouse.y = e.clientY; } });
  canvas.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch' && e.button === 0) { pointerBoost = true; mouseActive = true; mouse.x = e.clientX; mouse.y = e.clientY; } });
  addEventListener('pointerup', () => { pointerBoost = false; });
  addEventListener('blur', () => { keys.clear(); spaceBoost = pointerBoost = touchBoost = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  const stick = $('joystick'), knob = $('joystickKnob');
  function moveStick(e) {
    if (joystickPointer !== e.pointerId) return;
    const r = stick.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
    const d = Math.hypot(dx, dy), limit = r.width * .3, factor = d ? Math.min(d, limit) / d : 0;
    knob.style.transform = `translate(${dx * factor}px, ${dy * factor}px)`;
    if (d > 7) joystickAngle = Math.atan2(dy, dx);
  }
  stick.addEventListener('pointerdown', e => { e.preventDefault(); joystickPointer = e.pointerId; stick.setPointerCapture(e.pointerId); moveStick(e); });
  stick.addEventListener('pointermove', moveStick);
  const releaseStick = e => { if (e.pointerId === joystickPointer) { joystickPointer = null; joystickAngle = null; knob.style.transform = ''; } };
  stick.addEventListener('pointerup', releaseStick); stick.addEventListener('pointercancel', releaseStick);
  $('boostBtn').addEventListener('pointerdown', e => { e.preventDefault(); touchBoost = true; $('boostBtn').setPointerCapture(e.pointerId); });
  $('boostBtn').addEventListener('pointerup', () => touchBoost = false); $('boostBtn').addEventListener('pointercancel', () => touchBoost = false);
  document.addEventListener('visibilitychange', () => {
    keys.clear(); spaceBoost = pointerBoost = touchBoost = false;
    if (role === 'host' && phase === 'playing') { paused = document.hidden; accumulator = 0; lastFrame = performance.now(); broadcastState(); }
  });
  addEventListener('pagehide', () => { if (role === 'guest') safelySend(upstream, { t: 'leave' }); if (role === 'host') for (const m of members.values()) if (m.conn) safelySend(m.conn, { t: 'closed', reason: 'هاست صفحه را بست.' }); peer?.destroy(); });
  // Read-only status for diagnostics and real-browser tests. No artificial seat injection.
  root.SnakeRoom = { status: () => ({ role, phase, code, myId, seats: role === 'host' ? members.size : null,
    paused, snapshot: view, foodCount: foods.size, version: C.version }) };
  resize(); requestAnimationFrame(frame);
})(typeof globalThis !== 'undefined' ? globalThis : this);
