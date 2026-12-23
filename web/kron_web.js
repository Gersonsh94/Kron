// =============================================================================
// kron_web.js -- the host of a Kron program compiled with --target=web.
//
// The program is the Linux program, lowered to WebAssembly: everything it
// asks of the system goes through one import, env.syscall, with the Linux
// x86-64 numbers. This file answers those calls -- files, time, memory,
// threads, output -- the way Linux would, and adds its own from 1000 up:
// the window std_window draws in, which here is a <canvas>.
//
// One file, four roles:
//   node          node kron_web.js prog.wasm: console programs, files
//                 on the real disk, threads as worker threads (the tests)
//   page          <script src="kron_web.js"> then KronWeb.start({...}); the
//                 page draws the pictures and sends the keyboard and mouse
//   worker        the program runs in a worker, so its loop may block and
//                 sleep; each of its threads is one more worker, with its own
//                 instance of the module over the one shared memory
//   service       a service worker that adds the two headers shared memory
//                 needs (COOP, COEP) when the server does not send them
//
// 3D (std_gpu.kr, calls from 1200): the page draws with WebGPU. The program
// sends it its shaders (WGSL, from std_shader.kr), meshes and pictures once,
// then each frame's draws in one message; the page draws them on a canvas
// laid over the window's.
//
// Files, in a browser, are folders and files in memory: they start empty and
// go away with the page. Each thread has its own descriptors: a file one
// thread opened is not open in the others.
// =============================================================================
'use strict';

(function () {

const IS_NODE = typeof process !== 'undefined' && process.versions && process.versions.node &&
                typeof window === 'undefined' && typeof importScripts === 'undefined';
const IS_SERVICE = typeof ServiceWorkerGlobalScope !== 'undefined' &&
                   typeof self !== 'undefined' && self instanceof ServiceWorkerGlobalScope;
const IS_WORKER = !IS_SERVICE && typeof importScripts === 'function' && typeof window === 'undefined';
const IS_PAGE = typeof window !== 'undefined' && typeof document !== 'undefined';

// errno values the library looks at
const ENOENT = 2, EBADF = 9, ECHILD = 10, EAGAIN = 11, ENOMEM = 12, EACCES = 13,
      EEXIST = 17, ENOTDIR = 20, EISDIR = 21, EINVAL = 22, ENOTTY = 25,
      ENOSYS = 38, ENOTEMPTY = 39;

// the events the page sends (shared ring, 8 ints each)
const EV_KEY_DOWN = 1, EV_KEY_UP = 2, EV_MOVE = 3, EV_DOWN = 4, EV_UP = 5,
      EV_WHEEL = 6, EV_CLOSE = 7, EV_CHAR = 8, EV_DELTA = 9, EV_TOUCH = 10;
const PAD_INTS = 4 * 32;            // four gamepads: 16 buttons, 6 axes (x 10000)
const RING_SLOTS = 1024;            // events
const RING_INTS = 8;
const CTL_INTS = 16;                // head, tail, wake, clip length ...
const CLIP_BYTES = 65536;
const SAB_BYTES = (CTL_INTS + RING_SLOTS * RING_INTS) * 4 + CLIP_BYTES + PAD_INTS * 4;

class KronExit {
  constructor(code, all) { this.code = code; this.all = all; }
}

// words of the shared memory the hosts of all threads use (below .data)
const BRK_WORD = 64;                // the heap's end, in 64 KB pages
const TID_WORD = 65;                // the last thread id given

// the memory the module imports: where its flags are, its least and most
function memoryImport(bytes) {
  let p = 8;
  const uleb = () => { let r = 0, s = 0, b; do { b = bytes[p++]; r += (b & 0x7F) * 2 ** s; s += 7; } while (b & 0x80); return r; };
  while (p < bytes.length) {
    const id = bytes[p++], size = uleb();
    const end = p + size;
    if (id === 2) {
      let n = uleb();
      while (n-- > 0) {
        for (let i = 0; i < 2; i++) { const len = uleb(); p += len; }   // module, name
        const kind = bytes[p++];
        if (kind === 0) uleb();
        else if (kind === 1) { p++; const f = bytes[p++]; uleb(); if (f & 1) uleb(); }
        else if (kind === 3) p += 2;
        else if (kind === 2) {
          const at = p, f = bytes[p++], min = uleb(), max = (f & 1) ? uleb() : 65536;
          return { at, shared: (f & 2) !== 0, min, max };
        }
      }
      return null;
    }
    p = end;
  }
  return null;
}

// a memory for the module: shared when the platform has it (threads need
// it), as large as the module allows and the platform grants
function makeMemory(bytes) {
  const mi = memoryImport(bytes);
  if (!mi) throw new Error('not a Kron module: it imports no memory');
  const canShare = typeof SharedArrayBuffer !== 'undefined';
  if (mi.shared && !canShare) bytes[mi.at] &= ~2;     // run without threads
  const shared = mi.shared && canShare;
  for (const max of [mi.max, 32768, 16384, 8192, 4096]) {
    if (max > mi.max || max < mi.min) continue;
    try { return { memory: new WebAssembly.Memory({ initial: mi.min, maximum: max, shared }), shared }; }
    catch (e) { /* ask for less */ }
  }
  throw new Error('no memory for the program: it needs ' + (mi.min * 64) + ' KB');
}

// ---------------------------------------------------------------------------
// FILES. On node, the real disk; in a browser, folders and files in memory
// (they start empty and go away with the page).
// ---------------------------------------------------------------------------
class MemFS {
  constructor() { this.files = new Map(); this.times = new Map(); this.dirs = new Set(['/']); this.cwd = '/'; }
  abs(p) {
    if (!p.startsWith('/')) p = (this.cwd.endsWith('/') ? this.cwd : this.cwd + '/') + p;
    const out = [];
    for (const part of p.split('/')) {
      if (part === '' || part === '.') continue;
      if (part === '..') out.pop(); else out.push(part);
    }
    return '/' + out.join('/');
  }
  parent(p) { const i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); }
  isDir(p) { return this.dirs.has(this.abs(p)); }
  isFile(p) { return this.files.has(this.abs(p)); }
  exists(p) { return this.isDir(p) || this.isFile(p); }
  read(p) { return this.files.get(this.abs(p)); }
  write(p, data) {
    const a = this.abs(p);
    if (!this.dirs.has(this.parent(a))) return -ENOENT;
    this.files.set(a, data);
    this.times.set(a, Date.now());
    return 0;
  }
  mtime(p) { return this.times.get(this.abs(p)) || 0; }
  mkdir(p) {
    const a = this.abs(p);
    if (this.exists(a)) return -EEXIST;
    if (!this.dirs.has(this.parent(a))) return -ENOENT;
    this.dirs.add(a);
    return 0;
  }
  rmdir(p) {
    const a = this.abs(p);
    if (!this.dirs.has(a)) return -ENOENT;
    for (const k of this.files.keys()) if (k.startsWith(a + '/')) return -ENOTEMPTY;
    for (const k of this.dirs) if (k.startsWith(a + '/')) return -ENOTEMPTY;
    this.dirs.delete(a);
    return 0;
  }
  unlink(p) { const a = this.abs(p); if (!this.files.has(a)) return -ENOENT; this.files.delete(a); this.times.delete(a); return 0; }
  rename(a, b) {
    a = this.abs(a); b = this.abs(b);
    if (this.files.has(a)) { this.files.set(b, this.files.get(a)); this.files.delete(a); this.times.set(b, this.times.get(a) || Date.now()); this.times.delete(a); return 0; }
    return -ENOENT;
  }
  list(p) {
    const a = this.abs(p), pre = a === '/' ? '/' : a + '/', names = new Set();
    for (const k of this.files.keys()) if (k.startsWith(pre) && !k.slice(pre.length).includes('/')) names.add([k.slice(pre.length), 8]);
    for (const k of this.dirs) if (k !== a && k.startsWith(pre) && !k.slice(pre.length).includes('/')) names.add([k.slice(pre.length), 4]);
    return [...names];
  }
}

// ---------------------------------------------------------------------------
// WEBSOCKETS (std_websocket.kr). The browser's own, held by whoever may wait
// for events -- the page, or on node a worker thread of its own -- while the
// program sleeps. What arrives goes into a ring in the program's shared
// memory. Words at ring: 0 state (1 open, 2 over), 4 written, 8 read, 12
// changed, 16 close code, 20 the reason's length, 24 the protocol's length,
// 28 it did open; the reason at 128, the protocol at 256, the bytes from 512.
// A piece: its length, its kind (1 text, 2 binary, | 256 the message's
// last), its bytes up to a multiple of 8. After state 2 nothing is written.
//
// A request whose answer is taken as it arrives (std_http.kr, http_stream) goes
// the same way: word 28 is its status, or why there is none, and its pieces
// are 3 its headers, 4 its address, 2 its body.
// ---------------------------------------------------------------------------
class KronSockets {
  constructor(memory) { this.memory = memory; this.all = new Map(); }
  handle(m) {
    if (m.kind === 'ws-open') this.open(m);
    const o = this.all.get(m.ring);
    if (!o) return;
    if (m.kind === 'ws-send') { try { o.ws.send(m.data); } catch (e) { /* closing already */ } }
    if (m.kind === 'ws-close') {
      // the program is done with it: its memory is let go at once
      this.over(o, 1000, '');
      try { o.ws.close(m.code, m.reason); } catch (e) { /* closing already */ }
    }
  }
  words() { return new Int32Array(this.memory.buffer); }
  changed(o) { const w = this.words(), at = (o.ring >>> 2) + 3; Atomics.add(w, at, 1); Atomics.notify(w, at); }
  put(o, at, text) {
    const b = new TextEncoder().encode(text).subarray(0, 128);
    new Uint8Array(this.memory.buffer).set(b, o.ring + at);
    return b.length;
  }
  over(o, code, reason) {
    if (this.all.get(o.ring) !== o) return;          // over already, or another's by now
    this.all.delete(o.ring);
    const w = this.words(), at = o.ring >>> 2;
    w[at + 5] = this.put(o, 128, reason);
    w[at + 4] = code;
    this.changed(o);
    Atomics.store(w, at, 2);
    this.changed(o);
  }
  open(m) {
    const o = { ring: m.ring, cap: m.cap, queue: [], ended: null, ws: null };
    this.all.set(m.ring, o);
    if (m.ask) { this.ask(o, m.ask); return; }
    try { o.ws = m.protocols.length ? new WebSocket(m.url, m.protocols) : new WebSocket(m.url); }
    catch (e) { this.over(o, 1006, ''); return; }
    o.ws.binaryType = 'arraybuffer';
    o.ws.onopen = () => {
      if (this.all.get(o.ring) !== o) return;
      const w = this.words(), at = o.ring >>> 2;
      w[at + 6] = this.put(o, 256, o.ws.protocol || '');
      w[at + 7] = 1;
      Atomics.store(w, at, 1);
      this.changed(o);
    };
    o.ws.onmessage = (e) => {
      const text = typeof e.data === 'string';
      const d = text ? new TextEncoder().encode(e.data) : new Uint8Array(e.data);
      let i = 0;
      do {
        const part = d.subarray(i, i + 65536);
        i += part.length;
        o.queue.push({ part, kind: (text ? 1 : 2) | (i >= d.length ? 256 : 0) });
      } while (i < d.length);
      this.pump(o);
    };
    o.ws.onclose = (e) => { o.ended = [e.code, e.reason]; this.pump(o); };
  }
  async ask(o, q) {
    const stop = new AbortController(), here = () => this.all.get(o.ring) === o;
    const w = this.words(), at = o.ring >>> 2, te = new TextEncoder();
    const timer = setTimeout(() => { o.slow = true; stop.abort(); }, q.ms);
    o.ws = { close() { stop.abort(); }, send() {} };
    const add = (d, kind) => { for (let i = 0; i < d.length; i += 65536) o.queue.push({ part: d.subarray(i, i + 65536), kind }); };
    try {
      const init = { method: q.method, headers: q.heads, body: q.body || undefined, signal: stop.signal };
      if (IS_NODE) init.redirect = 'manual';
      const r = await fetch(q.url, init);
      clearTimeout(timer);
      if (!here()) return;
      Atomics.store(w, at + 7, r.status);
      Atomics.store(w, at, 1);
      add(te.encode([...r.headers].map((x) => x.join(': ')).join('\n')), 3);
      if (!IS_NODE && r.url) add(te.encode(r.url), 4);
      this.pump(o);
      const from = r.body ? r.body.getReader() : null;
      while (from) {
        const { done, value } = await from.read();
        if (done || !here()) break;
        add(value, 2);
        this.pump(o);
        // no more than the program takes
        while (here() && o.queue.length) await new Promise((k) => setTimeout(k, 2));
      }
      o.ended = [1000, ''];
    } catch (e) {
      clearTimeout(timer);
      if (!here()) return;
      const c = String((e && e.cause && e.cause.code) || (e && e.name));
      if (Atomics.load(w, at + 7) === 0) {
        w[at + 7] = o.slow ? -2 : !IS_NODE ? -6 : /ENOTFOUND|EAI_AGAIN/.test(c) ? -3 :
          /ECONNREFUSED|EHOSTUNREACH|ENETUNREACH/.test(c) ? -4 : /CERT|SSL|TLS|SELF_SIGNED|VERIFY/.test(c) ? -5 : -1;
      }
      o.ended = [1006, ''];
    }
    this.pump(o);
  }
  // what is waiting, as far as there is room; the program reads, and then
  // there is more
  pump(o) {
    if (this.all.get(o.ring) !== o) return;
    const w = this.words(), u = new Uint8Array(this.memory.buffer), at = o.ring >>> 2, base = o.ring + 512;
    let n = 0;
    while (o.queue.length) {
      const { part, kind } = o.queue[0], size = 8 + ((part.length + 7) & ~7);
      const wr = Atomics.load(w, at + 1), used = (wr - Atomics.load(w, at + 2)) >>> 0;
      if (used + size > o.cap) break;
      const h = (base + ((wr >>> 0) & (o.cap - 1))) >>> 2;
      w[h] = part.length; w[h + 1] = kind;
      const from = ((wr >>> 0) + 8) & (o.cap - 1), first = Math.min(part.length, o.cap - from);
      u.set(part.subarray(0, first), base + from);
      u.set(part.subarray(first), base);
      Atomics.store(w, at + 1, (wr + size) | 0);
      o.queue.shift();
      n++;
    }
    if (n) this.changed(o);
    if (o.queue.length) { if (!o.timer) o.timer = setTimeout(() => { o.timer = 0; this.pump(o); }, 2); }
    else if (o.ended) this.over(o, o.ended[0], o.ended[1]);
  }
}

// ---------------------------------------------------------------------------
// THE MACHINE: one instance of the module and the system around it
// ---------------------------------------------------------------------------
class Kron {
  constructor(opts) {
    this.out = opts.out;                 // (fd, Uint8Array) -> void
    this.spawn = opts.spawn || null;     // starts a thread: { module, memory, stack, ctid, tid }
    this.freed = new Map();              // released mappings, by length
    this.debug = !!opts.debug;           // a call the host could not answer, to the console
    this.shared = opts.shared || null;   // { ctl: Int32Array, ring: Int32Array, clip: Uint8Array }
    this.hasWindow = !!opts.hasWindow;   // the page has a canvas for window_open
    this.post = opts.post || null;       // messages to the page: (message, transfer)
    this.wsPost = opts.wsPost || null;   // the same, from any thread, for WebSockets
    this.fs = IS_NODE ? null : new MemFS();
    this.fds = new Map();                // fd -> { path, pos, data, dir, nodefd }
    this.nextFd = 3;
    this.decoder = new TextDecoder();
    this.encoder = new TextEncoder();
    this.sleeper = (typeof SharedArrayBuffer !== 'undefined') ? new Int32Array(new SharedArrayBuffer(4)) : null;
    if (IS_NODE) this.nodefs = require('fs');
  }

  // the program: compile, make its memory, instantiate
  async load(bytes) {
    bytes = new Uint8Array(bytes);
    const { memory, shared } = makeMemory(bytes);
    this.module = await WebAssembly.compile(bytes);
    await this.attach(this.module, memory, shared);
    const heap = Number(this.inst.exports.kron_heap.value);
    Atomics.store(this.i32(), BRK_WORD, heap / 65536);
    Atomics.store(this.i32(), TID_WORD, 1);
  }

  // one more thread of a program: the same module, the same memory
  async attach(module, memory, shared) {
    this.module = module;
    this.mem = memory;
    this.sharedMem = shared;
    const env = { syscall: (n, a, b, c, d, e, f) => this.syscall(n, a, b, c, d, e, f), memory };
    this.inst = await WebAssembly.instantiate(module, { env });
  }

  // a thread's life: kron_thread runs the function; then, as Linux does for
  // CLONE_CHILD_CLEARTID, its id word goes to 0 and whoever waits is woken
  runThread(stack, ctid) {
    let code = 0, all = false;
    try {
      this.inst.exports.kron_thread(BigInt(stack));
    } catch (e) {
      if (e instanceof KronExit) { code = e.code; all = e.all; }
      else {
        this.out(2, this.encoder.encode('kron_web: thread: ' + (e && e.stack ? e.stack : e) + '\n'));
        code = 70; all = true;
      }
    }
    const i32 = this.i32();
    Atomics.store(i32, ctid >>> 2, 0);
    Atomics.notify(i32, ctid >>> 2);
    return { code, all };
  }

  run() {
    try {
      this.inst.exports.kron_start();
      return 0;
    } catch (e) {
      if (e instanceof KronExit) return e.code;
      throw e;
    }
  }

  // views on memory, fresh after any growth
  u8() { return new Uint8Array(this.mem.buffer); }
  dv() { return new DataView(this.mem.buffer); }
  i32() { return new Int32Array(this.mem.buffer); }
  // A request, waited for: p has the addresses of the method, the address,
  // the headers (a line each) and the body, its length and the timeout.
  // Returns the status, or why there is none: -1 broken, -2 too slow, -3 no
  // such name, -4 nobody there, -5 the certificate, -6 the browser does not
  // say (no answer, or a server that does not allow this page: CORS).
  httpAsk(p) {
    const dv = this.dv(), at = (i) => Number(dv.getBigInt64(p + i * 8, true));
    const method = this.cstr(at(0)), url = this.cstr(at(1));
    const heads = this.cstr(at(2)).split('\n').filter((l) => l.indexOf(':') > 0)
      .map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]);
    const body = at(4) > 0 ? this.u8().slice(at(3), at(3) + at(4)) : null;
    const ms = at(5);
    this.http = null;
    if (IS_NODE) return this.httpNode(method, url, heads, body, ms);
    if (typeof XMLHttpRequest === 'undefined') return -6;
    const x = new XMLHttpRequest();
    try {
      x.open(method, url, false);              // a worker may wait
      x.responseType = 'arraybuffer';
      x.timeout = ms;
      for (const [k, v] of heads) x.setRequestHeader(k, v);
      x.send(body);
    } catch (e) { return e && e.name === 'TimeoutError' ? -2 : -6; }
    if (!x.status) return -6;
    const te = new TextEncoder();
    this.http = [te.encode(x.getAllResponseHeaders()), new Uint8Array(x.response || 0), te.encode(x.responseURL || url)];
    this.httpAt = [0, 0, 0];
    return x.status;
  }
  // node: fetch in a process of its own, since this thread has to wait
  httpNode(method, url, heads, body, ms) {
    const code = `
      const b = require('fs').readFileSync(0), n = b.readUInt32LE(0);
      const q = JSON.parse(b.subarray(4, 4 + n)), body = b.subarray(4 + n);
      const out = (o, d) => { const h = Buffer.from(JSON.stringify(o)), l = Buffer.alloc(4);
        l.writeUInt32LE(h.length); process.stdout.write(Buffer.concat([l, h, d || Buffer.alloc(0)])); };
      fetch(q.url, { method: q.method, headers: q.heads, body: body.length ? body : undefined,
        redirect: 'manual', signal: AbortSignal.timeout(q.ms) })
        .then(async (r) => { const d = Buffer.from(await r.arrayBuffer());
          out({ s: r.status, h: [...r.headers].map((x) => x.join(': ')).join('\\n') }, d); })
        .catch((e) => { const c = String((e.cause && e.cause.code) || e.name);
          out({ s: /Timeout|TIMEDOUT/i.test(c) ? -2 : /ENOTFOUND|EAI_AGAIN/.test(c) ? -3 :
            /ECONNREFUSED|EHOSTUNREACH|ENETUNREACH/.test(c) ? -4 : /CERT|SSL|TLS|SELF_SIGNED|VERIFY/.test(c) ? -5 : -1 }); });`;
    const q = Buffer.from(JSON.stringify({ method, url, heads, ms })), l = Buffer.alloc(4);
    l.writeUInt32LE(q.length);
    const r = require('child_process').spawnSync(process.execPath, ['-e', code],
      { input: Buffer.concat([l, q, Buffer.from(body || [])]), maxBuffer: 2 ** 31, stdio: ['pipe', 'pipe', 'ignore'] });
    if (!r.stdout || r.stdout.length < 4) return -1;
    const n = r.stdout.readUInt32LE(0), o = JSON.parse(r.stdout.subarray(4, 4 + n));
    if (o.s < 0) return o.s;
    this.http = [new TextEncoder().encode(o.h), r.stdout.subarray(4 + n), new TextEncoder().encode(url)];
    this.httpAt = [0, 0, 0];
    return o.s;
  }
  // the next bytes of the last answer, at most n into p: which 0 its
  // headers, 1 its body, 2 its address; 0 when there are no more
  httpTake(which, p, n) {
    if (!this.http || !this.http[which]) return 0;
    const part = this.http[which].subarray(this.httpAt[which], this.httpAt[which] + n);
    this.u8().set(part, p);
    this.httpAt[which] += part.length;
    return part.length;
  }
  // a request whose answer comes in parts into the ring: p as in httpAsk
  httpOpen(p, ring, cap) {
    if (!this.sharedMem || !this.wsPost || typeof fetch === 'undefined') return -1;
    const dv = this.dv(), at = (i) => Number(dv.getBigInt64(p + i * 8, true));
    const heads = this.cstr(at(2)).split('\n').filter((l) => l.indexOf(':') > 0)
      .map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]);
    const ask = { method: this.cstr(at(0)), url: this.cstr(at(1)), heads, ms: at(5),
      body: at(4) > 0 ? this.u8().slice(at(3), at(3) + at(4)) : null };
    this.wsPost({ kind: 'ws-open', ring, cap, ask }, this.mem);
    return 1;
  }
  wsOpen(url, protocols, ring, cap) {
    if (!this.sharedMem || !this.wsPost) return -1;
    const names = this.cstr(protocols).split(',').map((x) => x.trim()).filter((x) => x);
    this.wsPost({ kind: 'ws-open', url: this.cstr(url), protocols: names, ring, cap }, this.mem);
    return 1;
  }
  cstr(p) {
    const m = this.u8(); let e = p;
    while (m[e] !== 0) e++;
    return this.decoder.decode(m.slice(p, e));      // a copy: shared memory cannot be decoded
  }
  put64(p, v) { this.dv().setBigInt64(p, BigInt(v), true); }
  put32(p, v) { this.dv().setInt32(p, v, true); }

  // anonymous memory past the stack, as mmap gives it
  // the end of the heap is a word of the memory, so all threads move it
  map(len) {
    len = Math.ceil(len / 65536) * 65536;
    const again = this.freed.get(len);
    if (again && again.length) {
      const p = again.pop();
      this.u8().fill(0, p, p + len);
      return p;
    }
    const i32 = this.i32(), pages = len / 65536;
    let old;
    for (;;) {
      old = Atomics.load(i32, BRK_WORD);
      if (Atomics.compareExchange(i32, BRK_WORD, old, old + pages) === old) break;
    }
    const p = old * 65536, need = p + len;
    while (this.mem.buffer.byteLength < need) {
      const have = this.mem.buffer.byteLength;
      try { this.mem.grow(Math.ceil((need - have) / 65536)); }
      catch (e) { if (this.mem.buffer.byteLength < need) return -ENOMEM; }
    }
    return p;
  }

  unmap(p, len) {
    len = Math.ceil(len / 65536) * 65536;
    if (!this.freed.has(len)) this.freed.set(len, []);
    this.freed.get(len).push(p);
    return 0;
  }

  sleep(ms) {
    if (ms <= 0) return;
    if (this.shared) { Atomics.wait(this.shared.ctl, 4, 0, ms); return; }
    if (this.sleeper) { Atomics.wait(this.sleeper, 0, 0, ms); return; }
    const end = Date.now() + ms; while (Date.now() < end) { /* no way to wait */ }
  }

  now() { return (typeof performance !== 'undefined' ? performance.timeOrigin + performance.now() : Date.now()); }

  // ---- the system calls -------------------------------------------------
  syscall(nb, a, b, c, d, e, f) {
    const n = Number(nb);
    const A = Number(a), B = Number(b), C = Number(c), D = Number(d);
    let r;
    try {
      r = this.call(n, A, B, C, D, Number(e), Number(f), a);
    } catch (err) {
      if (err instanceof KronExit) throw err;
      if (typeof console !== "undefined" && this.debug) console.error("syscall " + n + ": " + err);
      r = -EINVAL;
    }
    return BigInt(r);
  }

  call(n, a, b, c, d, e, f, abig) {
    switch (n) {
      case 0: return this.read(a, b, c, -1);                     // read
      case 1: return this.write(a, b, c, -1);                    // write
      case 2: return this.open(this.cstr(a), b);                 // open
      case 257: return this.open(this.cstr(b), c);               // openat
      case 3: return this.close(a);                              // close
      case 4: case 6: return this.stat(this.cstr(a), b);         // stat, lstat
      case 5: return this.fstat(a, b);                           // fstat
      case 8: return this.lseek(a, abig === undefined ? b : b, c); // lseek
      case 9: return this.map(b);                                // mmap
      case 11: return this.unmap(a, b);                          // munmap
      case 12: return -ENOMEM;                                   // brk
      case 13: case 14: return 0;                                // signals
      case 16: return -ENOTTY;                                   // ioctl
      case 17: return this.read(a, b, c, d);                     // pread64
      case 18: return this.write(a, b, c, d);                    // pwrite64
      case 21: return this.exists(this.cstr(a)) ? 0 : -ENOENT;   // access
      case 24: return 0;                                         // sched_yield
      case 35: {                                                 // nanosleep
        const dv = this.dv();
        const s = Number(dv.getBigInt64(a, true)), ns = Number(dv.getBigInt64(a + 8, true));
        this.sleep(s * 1000 + Math.floor(ns / 1e6));
        return 0;
      }
      case 39: return 1;                                         // getpid
      case 186: return this.tid || 1;                            // gettid
      case 56: return this.clone(a, b, c, d);                    // clone: a thread
      case 57: case 58: case 59: return -ENOSYS;                 // fork vfork execve
      case 60: throw new KronExit(a | 0, !this.tid);             // exit: this thread
      case 231: throw new KronExit(a | 0, true);                 // exit_group: all
      case 61: return -ECHILD;                                   // wait4
      case 72: return 0;                                         // fcntl
      case 79: {                                                 // getcwd
        const cwd = this.encoder.encode((IS_NODE ? process.cwd() : this.fs.cwd) + '\0');
        if (cwd.length > b) return -34;
        this.u8().set(cwd, a);
        return cwd.length;
      }
      case 80: return this.chdir(this.cstr(a));                  // chdir
      case 82: return this.rename(this.cstr(a), this.cstr(b));   // rename
      case 83: return this.mkdir(this.cstr(a));                  // mkdir
      case 84: return this.rmdir(this.cstr(a));                  // rmdir
      case 87: return this.unlink(this.cstr(a));                 // unlink
      case 89: return -EINVAL;                                   // readlink
      case 90: return 0;                                         // chmod
      case 96: {                                                 // gettimeofday
        const t = this.now();
        this.put64(a, Math.floor(t / 1000)); this.put64(a + 8, Math.floor((t % 1000) * 1000));
        return 0;
      }
      case 97: this.put64(b, 0x800000); this.put64(b + 8, 0x800000); return 0; // getrlimit
      case 202: return this.futex(a, b, c, d);                   // futex
      case 204: if (b > 0) { this.u8().fill(0, c, c + b); this.u8()[c] = 1; } return 8; // affinity
      case 217: return this.getdents(a, b, c);                   // getdents64
      case 228: {                                                // clock_gettime
        let t;
        if (a === 1 || a === 4) t = (typeof performance !== 'undefined') ? performance.now() : Date.now();
        else t = this.now();
        const sec = Math.floor(t / 1000), ns = Math.floor((t - sec * 1000) * 1e6);
        this.put64(b, sec); this.put64(b + 8, ns);
        return 0;
      }
      case 318: {                                                // getrandom
        const buf = new Uint8Array(b);
        if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
          for (let i = 0; i < b; i += 65536) crypto.getRandomValues(buf.subarray(i, Math.min(b, i + 65536)));
        } else for (let i = 0; i < b; i++) buf[i] = Math.random() * 256;
        this.u8().set(buf, a);
        return b;
      }
      // ---- the browser's own ----------------------------------------------
      case 1100: return 2;                                       // the system: the web
      case 1000: return this.hasWindow ? 1 : -ENOSYS;            // is there a window
      case 1001: return this.winOpen(a, b, c);                   // open: w, h, title
      case 1002: return this.winPresent(a, b, c);                // picture, w, h
      case 1003: return this.winEvent(a);                        // next event into a
      case 1005: return this.clipSet(a, b);                      // clipboard: set
      case 1006: return this.clipGet(a, b);                      // and get
      case 1007: return this.winClose();
      case 1008: if (this.post) this.post({ kind: 'pointer-lock', on: a }); return 1;
      case 1009: return this.padState(a, b);                     // a gamepad: index, into b
      // ---- 3D: WebGPU, drawn by the page (std_gpu.kr) -----------------------
      case 1200: return this.gpuOpen(a, b);
      case 1201: return this.gpuProgram(a, b, c, d, e, f);
      case 1202: return this.gpuMesh(a, b, c, d);
      case 1203: return this.gpuTexture(a, b, c);
      case 1204: return this.gpuBegin(a, b);
      case 1205: return this.gpuDraw(a, b, c, d, e, f);
      case 1206: return this.gpuEnd();
      case 1207: return this.gpuClose();
      case 1208: return this.gpuInstNew(a);
      case 1209: return this.gpuInstWrite(a, b, c, d);
      // (1210 to 1213 are the sound's, below)
      case 1220: return this.gpuInstFree(a);
      case 1221: return this.gpuTarget(a, b, c);
      case 1222: return this.gpuCompute(a, b, c);
      case 1223: return this.gpuRun(a, b, c, d, e);
      case 1224: this.gpuSend({ kind: 'gpu-mesh-free', id: a }); return 1;
      case 1225: return this.gpuMeshWrite(a, b, c);
      case 1226: this.gpuSend({ kind: 'gpu-tex-free', id: a }); return 1;
      case 1227: return this.gpuTexWrite(a, b, c, d);
      case 1228: this.gpuSend({ kind: 'gpu-batch', on: 1 }); return 1;
      case 1229: this.gpuSend({ kind: 'gpu-batch', on: 0 }); return 1;
      case 1230: this.gpuSend({ kind: 'gpu-copy', dst: a, doff: b, src: c, soff: d, n: e }); return 1;
      // ---- HTTP: asked by this worker (std_http.kr) --------------------------
      case 1240: return this.httpAsk(a);                         // a request: its status
      case 1242: return this.httpOpen(a, b, c);                  // the same, its answer in parts: a ring, its bytes
      case 1241: return this.httpTake(a, b, c);                  // a part of the answer
      // ---- WebSockets: held by the page (std_websocket.kr) -------------------
      case 1250: return this.wsOpen(a, b, c, d);                 // address, protocols, ring, its bytes
      case 1251: {                                               // ring, bytes, n, kind
        const data = this.u8().slice(b, b + c);
        this.wsPost({ kind: 'ws-send', ring: a, data: d === 1 ? new TextDecoder().decode(data) : data });
        return 1;
      }
      case 1252: this.wsPost({ kind: 'ws-close', ring: a, code: b, reason: new TextDecoder().decode(this.u8().slice(c, c + d)) }); return 1;
      // ---- sound: WebAudio, played by the page (std_audio.kr) ---------------
      case 1210: return this.audioOpen(a);
      case 1211: return this.audioWrite(a, b);
      case 1212: return this.audioQueued();
      case 1213: if (this.post) this.post({ kind: 'audio-close' }); return 0;
      default: return -ENOSYS;
    }
  }

  // ---- threads ------------------------------------------------------------
  clone(flags, stack, ptid, ctid) {
    if (!this.sharedMem || !this.spawn) return -EAGAIN;
    const i32 = this.i32();
    const tid = Atomics.add(i32, TID_WORD, 1) + 1;
    if (flags & 0x100000) Atomics.store(i32, ptid >>> 2, tid);     // CLONE_PARENT_SETTID
    try {
      this.spawn({ module: this.module, memory: this.mem, stack, ctid, tid });
    } catch (e) {
      if (flags & 0x100000) Atomics.store(i32, ptid >>> 2, 0);
      return -EAGAIN;
    }
    return tid;
  }

  futex(addr, op, val, timeout) {
    op &= 127;
    if (!this.sharedMem) return op === 0 ? -EAGAIN : 0;
    const i32 = this.i32();
    if (op === 0) {
      let ms = Infinity;
      if (timeout) {
        const dv = this.dv();
        ms = Number(dv.getBigInt64(timeout, true)) * 1000 + Number(dv.getBigInt64(timeout + 8, true)) / 1e6;
      }
      const r = Atomics.wait(i32, addr >>> 2, val | 0, ms);
      return r === 'not-equal' ? -EAGAIN : (r === 'timed-out' ? -110 : 0);
    }
    if (op === 1) return Atomics.notify(i32, addr >>> 2, val);
    return -ENOSYS;
  }

  // ---- files --------------------------------------------------------------
  exists(path) {
    if (IS_NODE) return this.nodefs.existsSync(path);
    return this.fs.exists(path);
  }

  open(path, flags) {
    const acc = flags & 3, creat = flags & 0x40, trunc = flags & 0x200,
          append = flags & 0x400, excl = flags & 0x80, wantDir = flags & 0x10000;
    const fd = this.nextFd++;
    if (IS_NODE) {
      const fs = this.nodefs;
      try {
        const st = fs.existsSync(path) ? fs.statSync(path) : null;
        if (st && st.isDirectory()) {
          if (acc !== 0) return -EISDIR;
          this.fds.set(fd, { dir: fs.readdirSync(path, { withFileTypes: true }).map(x => [x.name, x.isDirectory() ? 4 : 8]), dpos: 0 });
          return fd;
        }
        if (wantDir) return st ? -ENOTDIR : -ENOENT;
        if (!st && !creat) return -ENOENT;
        if (st && creat && excl) return -EEXIST;
        let fl = acc === 0 ? 'r' : (acc === 1 ? 'w' : 'r+');
        if (acc !== 0 && !st) fl = acc === 1 ? 'w' : 'w+';
        else if (acc !== 0 && trunc) fl = acc === 1 ? 'w' : 'w+';
        else if (acc === 1 && st) fl = 'r+';
        const nfd = fs.openSync(path, fl);
        this.fds.set(fd, { nodefd: nfd, pos: 0, append: !!append });
        return fd;
      } catch (e) {
        return e.code === 'ENOENT' ? -ENOENT : (e.code === 'EACCES' ? -EACCES : -EINVAL);
      }
    }
    const m = this.fs;
    if (m.isDir(path)) {
      if (acc !== 0) return -EISDIR;
      this.fds.set(fd, { dir: m.list(path), dpos: 0 });
      return fd;
    }
    if (wantDir) return m.isFile(path) ? -ENOTDIR : -ENOENT;
    let data = m.read(path);
    if (!data) {
      if (!creat) return -ENOENT;
      data = new Uint8Array(0);
      const r = m.write(path, data);
      if (r < 0) return r;
    } else if (creat && excl) return -EEXIST;
    if (trunc && acc !== 0) { data = new Uint8Array(0); m.write(path, data); }
    this.fds.set(fd, { path: m.abs(path), pos: 0, append: !!append });
    return fd;
  }

  close(fd) {
    if (fd <= 2) return 0;
    const f = this.fds.get(fd);
    if (!f) return -EBADF;
    if (IS_NODE && f.nodefd !== undefined) this.nodefs.closeSync(f.nodefd);
    this.fds.delete(fd);
    return 0;
  }

  size(f) {
    if (IS_NODE) return this.nodefs.fstatSync(f.nodefd).size;
    return this.fs.read(f.path).length;
  }

  read(fd, p, n, at) {
    if (fd === 0) {
      if (IS_NODE) {
        const buf = Buffer.alloc(n);
        let got = 0;
        try { got = this.nodefs.readSync(0, buf, 0, n, null); } catch (e) { got = 0; }
        this.u8().set(buf.subarray(0, got), p);
        return got;
      }
      return 0;
    }
    const f = this.fds.get(fd);
    if (!f || f.dir) return -EBADF;
    const pos = at >= 0 ? at : f.pos;
    let got;
    if (IS_NODE) {
      const buf = Buffer.alloc(n);
      got = this.nodefs.readSync(f.nodefd, buf, 0, n, pos);
      this.u8().set(buf.subarray(0, got), p);
    } else {
      const data = this.fs.read(f.path) || new Uint8Array(0);
      const part = data.subarray(Math.min(pos, data.length), Math.min(pos + n, data.length));
      this.u8().set(part, p);
      got = part.length;
    }
    if (at < 0) f.pos = pos + got;
    return got;
  }

  write(fd, p, n, at) {
    const bytes = this.u8().slice(p, p + n);
    if (fd === 1 || fd === 2) { this.out(fd, bytes); return n; }
    const f = this.fds.get(fd);
    if (!f || f.dir) return -EBADF;
    let pos = at >= 0 ? at : (f.append ? this.size(f) : f.pos);
    if (IS_NODE) {
      this.nodefs.writeSync(f.nodefd, bytes, 0, n, pos);
    } else {
      const old = this.fs.read(f.path) || new Uint8Array(0);
      const len = Math.max(old.length, pos + n);
      const data = new Uint8Array(len);
      data.set(old);
      data.set(bytes, pos);
      this.fs.files.set(f.path, data);
      this.fs.times.set(f.path, Date.now());
    }
    if (at < 0) f.pos = pos + n;
    return n;
  }

  lseek(fd, off, whence) {
    const f = this.fds.get(fd);
    if (!f || f.dir) return -EBADF;
    let base = 0;
    if (whence === 1) base = f.pos;
    else if (whence === 2) base = this.size(f);
    const pos = base + off;
    if (pos < 0) return -EINVAL;
    f.pos = pos;
    return pos;
  }

  fillStat(p, isDir, size, ms) {
    this.u8().fill(0, p, p + 144);
    const dv = this.dv();
    // st_mtime and its nanoseconds, where Linux x86-64 has them
    const t = Math.floor(ms || 0);
    dv.setBigInt64(p + 88, BigInt(Math.floor(t / 1000)), true);
    dv.setBigInt64(p + 96, BigInt((t % 1000) * 1000000), true);
    dv.setUint32(p + 24, isDir ? 0o40755 : 0o100644, true);
    dv.setBigInt64(p + 16, 1n, true);
    dv.setBigInt64(p + 48, BigInt(size), true);
    dv.setBigInt64(p + 56, 4096n, true);
    return 0;
  }
  stat(path, p) {
    if (IS_NODE) {
      try { const st = this.nodefs.statSync(path); return this.fillStat(p, st.isDirectory(), st.size, st.mtimeMs); }
      catch (e) { return -ENOENT; }
    }
    if (this.fs.isDir(path)) return this.fillStat(p, true, 0);
    const d = this.fs.read(path);
    if (!d) return -ENOENT;
    return this.fillStat(p, false, d.length, this.fs.mtime(path));
  }
  fstat(fd, p) {
    if (fd <= 2) return this.fillStat(p, false, 0);
    const f = this.fds.get(fd);
    if (!f) return -EBADF;
    if (f.dir) return this.fillStat(p, true, 0);
    return this.fillStat(p, false, this.size(f));
  }

  getdents(fd, p, cap) {
    const f = this.fds.get(fd);
    if (!f || !f.dir) return -EBADF;
    const m = this.u8(), dv = this.dv();
    let used = 0;
    const all = [['.', 4], ['..', 4], ...f.dir];
    while (f.dpos < all.length) {
      const [name, type] = all[f.dpos];
      const nb = this.encoder.encode(name);
      const reclen = (19 + nb.length + 1 + 7) & ~7;
      if (used + reclen > cap) break;
      const q = p + used;
      m.fill(0, q, q + reclen);
      dv.setBigUint64(q, BigInt(f.dpos + 1), true);
      dv.setBigInt64(q + 8, BigInt(f.dpos + 1), true);
      dv.setUint16(q + 16, reclen, true);
      m[q + 18] = type;
      m.set(nb, q + 19);
      used += reclen;
      f.dpos++;
    }
    return used;
  }

  chdir(path) {
    if (IS_NODE) { try { process.chdir(path); return 0; } catch (e) { return -ENOENT; } }
    if (!this.fs.isDir(path)) return -ENOENT;
    this.fs.cwd = this.fs.abs(path);
    return 0;
  }
  rename(a, b) {
    if (IS_NODE) { try { this.nodefs.renameSync(a, b); return 0; } catch (e) { return -ENOENT; } }
    return this.fs.rename(a, b);
  }
  mkdir(path) {
    if (IS_NODE) {
      try { this.nodefs.mkdirSync(path); return 0; }
      catch (e) { return e.code === 'EEXIST' ? -EEXIST : -ENOENT; }
    }
    return this.fs.mkdir(path);
  }
  rmdir(path) {
    if (IS_NODE) {
      try { this.nodefs.rmdirSync(path); return 0; }
      catch (e) { return e.code === 'ENOTEMPTY' ? -ENOTEMPTY : -ENOENT; }
    }
    return this.fs.rmdir(path);
  }
  unlink(path) {
    if (IS_NODE) { try { this.nodefs.unlinkSync(path); return 0; } catch (e) { return -ENOENT; } }
    return this.fs.unlink(path);
  }

  // ---- the window: the page's canvas ------------------------------------
  // The page draws: a worker that loops without returning to its event loop
  // never shows a canvas of its own, so each picture goes to the page as a
  // message, and while the page has not drawn the last one, the next waits.
  winOpen(w, h, title) {
    if (!this.hasWindow) return -ENOSYS;
    this.win = { w, h };
    if (this.shared) Atomics.store(this.shared.ctl, 5, 0);
    this.post({ kind: 'open', w, h, title: title ? this.cstr(title) : '' });
    return 1;
  }
  winPresent(fb, w, h) {
    if (!this.win) return 0;
    if (this.shared && Atomics.load(this.shared.ctl, 5) !== 0) return 1;   // a frame is waiting
    const src = new Uint32Array(this.mem.buffer, fb, w * h);
    const data = new Uint8ClampedArray(w * h * 4);
    const dst = new Uint32Array(data.buffer);
    // 0x00RRGGBB in memory; the canvas wants R, G, B, A bytes
    for (let i = 0; i < src.length; i++) {
      const v = src[i];
      dst[i] = 0xFF000000 | ((v & 0xFF) << 16) | (v & 0xFF00) | ((v >>> 16) & 0xFF);
    }
    if (this.shared) Atomics.store(this.shared.ctl, 5, 1);
    this.post({ kind: 'frame', w, h, data }, [data.buffer]);
    return 1;
  }
  winEvent(p) {
    if (!this.shared) return 0;
    const ctl = this.shared.ctl, ring = this.shared.ring;
    const head = Atomics.load(ctl, 0), tail = Atomics.load(ctl, 1);
    if (head === tail) return 0;
    const at = (head % RING_SLOTS) * RING_INTS;
    const dv = this.dv();
    for (let i = 0; i < 6; i++) dv.setBigInt64(p + i * 8, BigInt(ring[at + i]), true);
    Atomics.store(ctl, 0, head + 1);
    return 1;
  }
  clipSet(p, n) {
    const text = this.decoder.decode(this.u8().slice(p, p + n));
    if (this.post) this.post({ kind: 'clip', text });
    if (this.shared) {
      const bytes = this.encoder.encode(text).subarray(0, CLIP_BYTES);
      this.shared.clip.set(bytes);
      Atomics.store(this.shared.ctl, 3, bytes.length);
    }
    return n;
  }
  clipGet(p, cap) {
    if (!this.shared) return 0;
    const n = Math.min(Atomics.load(this.shared.ctl, 3), cap);
    this.u8().set(this.shared.clip.subarray(0, n), p);
    return n;
  }
  winClose() {
    if (this.post) this.post({ kind: 'close' });
    this.win = null;
    return 0;
  }

  // ---- 3D: messages to the page, which draws with WebGPU ------------------
  // Under node there is no page: with KRON_GPU_RECORD=file the messages go
  // to that file instead, one JSON line each, for a test to replay.
  gpuSend(m, transfer) {
    if (IS_NODE) {
      const enc = {};
      for (const k in m) enc[k] = (m[k] instanceof Uint8Array) ? { b64: Buffer.from(m[k]).toString('base64') } : m[k];
      this.nodefs.appendFileSync(process.env.KRON_GPU_RECORD, JSON.stringify(enc) + '\n');
      return;
    }
    this.post(m, transfer || []);
  }
  bytes(p, n) { return this.u8().slice(p, p + n); }
  gpuOpen(w, h) {
    this.gpuIds = 0;
    if (IS_NODE) {
      if (!process.env.KRON_GPU_RECORD) return -ENOSYS;
      this.nodefs.writeFileSync(process.env.KRON_GPU_RECORD, '');
      this.gpuSend({ kind: 'gpu-open', w, h });
      return 1;
    }
    if (!this.post || !this.hasWindow) return -ENOSYS;
    if (!this.shared) { this.gpuSend({ kind: 'gpu-open', w, h }); return 1; }
    const ctl = this.shared.ctl;
    Atomics.store(ctl, 6, 0);
    Atomics.store(ctl, 7, 0);
    this.gpuSend({ kind: 'gpu-open', w, h });
    Atomics.wait(ctl, 6, 0, 20000);                  // the page answers: 1 or -1
    return Atomics.load(ctl, 6) > 0 ? 1 : -ENOSYS;
  }
  gpuProgram(src, n, fmts, nin, usize, flags) {
    const wgsl = this.decoder.decode(this.bytes(src, n));
    const dv = this.dv(), comps = [];
    for (let i = 0; i < nin; i++) comps.push(Number(dv.getBigInt64(fmts + i * 8, true)));
    const id = ++this.gpuIds;
    this.gpuSend({ kind: 'gpu-prog', id, wgsl, comps, usize, flags });
    return id;
  }
  gpuMesh(vp, vn, ip, inn) {
    const id = ++this.gpuIds;
    const v = this.bytes(vp, vn), i = this.bytes(ip, inn);
    this.gpuSend({ kind: 'gpu-mesh', id, v, i }, IS_NODE ? [] : [v.buffer, i.buffer]);
    return id;
  }
  gpuTexture(p, w, h) {
    const id = ++this.gpuIds;
    const data = this.bytes(p, w * h * 4);
    this.gpuSend({ kind: 'gpu-tex', id, w, h, data }, IS_NODE ? [] : [data.buffer]);
    return id;
  }
  // new pixels for a texture, new corners for a mesh (from its first on)
  gpuTexWrite(id, p, w, h) {
    const data = this.bytes(p, w * h * 4);
    this.gpuSend({ kind: 'gpu-tex-write', id, w, h, data }, IS_NODE ? [] : [data.buffer]);
    return 1;
  }
  gpuMeshWrite(id, p, n) {
    const data = this.bytes(p, n);
    this.gpuSend({ kind: 'gpu-mesh-write', id, data }, IS_NODE ? [] : [data.buffer]);
    return 1;
  }
  // a frame, or with target a render target's pass (gpuTarget's number)
  gpuBegin(p, target) {
    const dv = this.dv();
    const clear = [0, 1, 2, 3].map(i => dv.getFloat32(p + i * 4, true));
    this.gpuFrame = { clear, draws: [], u: [], target: target || 0 };
    return 1;
  }
  // tp: the four textures, then the instance buffer (0 none) and how many,
  // then for an indirect draw the indices' buffer (0 the mesh's) and the
  // counts' (0 for a plain draw)
  gpuDraw(pipe, mesh, count, up, usize, tp) {
    if (!this.gpuFrame) return 0;
    const dv = this.dv();
    // textures 0 to 3, then (after the buffers) 4 to 7
    const tex = [0, 1, 2, 3, 8, 9, 10, 11].map(i => Number(dv.getBigInt64(tp + i * 8, true)));
    const inst = Number(dv.getBigInt64(tp + 32, true)), ninst = Number(dv.getBigInt64(tp + 40, true));
    const ind = Number(dv.getBigInt64(tp + 48, true)), args = Number(dv.getBigInt64(tp + 56, true));
    this.gpuFrame.draws.push({ pipe, mesh, count, tex, inst, ninst, ind, args, u: this.gpuFrame.u.length, usize });
    this.gpuFrame.u.push(usize > 0 ? this.bytes(up, usize) : new Uint8Array(0));
    return 1;
  }
  gpuEnd() {
    const f = this.gpuFrame;
    if (!f) return 0;
    this.gpuFrame = null;
    // one frame on its way at a time: wait for the page to draw the last
    // (a target's pass goes on ahead: the frame after it waits)
    if (this.shared && !IS_NODE && !f.target) {
      const ctl = this.shared.ctl;
      if (Atomics.load(ctl, 7) !== 0) Atomics.wait(ctl, 7, 1, 250);
      Atomics.store(ctl, 7, 1);
    }
    if (IS_NODE) {
      f.u = f.u.map(b => Buffer.from(b).toString('base64'));
      this.gpuSend({ kind: 'gpu-frame', frame: f });
      return 1;
    }
    this.gpuSend({ kind: 'gpu-frame', frame: f });
    return 1;
  }
  gpuClose() {
    this.gpuSend({ kind: 'gpu-close' });
    return 1;
  }
  // instance buffers: the program keeps the values, and sends them again
  // when it changed them, before the frame that draws them
  gpuInstNew(size) {
    const id = ++this.gpuIds;
    this.gpuSend({ kind: 'gpu-inst-new', id, size });
    return id;
  }
  gpuInstWrite(id, p, n, at) {
    const data = this.bytes(p, n);
    this.gpuSend({ kind: 'gpu-inst', id, data, at: at || 0 }, IS_NODE ? [] : [data.buffer]);
    return 1;
  }
  // compute shaders: made once, run between frames on instance buffers
  // nbuf: the buffers, and the textures above bit 8
  gpuCompute(src, n, nbuf) {
    const wgsl = this.decoder.decode(this.bytes(src, n));
    const id = ++this.gpuIds;
    this.gpuSend({ kind: 'gpu-cprog', id, wgsl, nbuf: nbuf & 255, ntex: (nbuf >> 8) & 255 });
    return id;
  }
  // bp: the 16 buffers, the four textures, then the workgroups x y z
  gpuRun(pipe, gx, up, usize, bp) {
    const dv = this.dv();
    const at = i => Number(dv.getBigInt64(bp + i * 8, true));
    const bufs = [], tex = [];
    for (let i = 0; i < 16; i++) bufs.push(at(i));
    for (let i = 16; i < 20; i++) tex.push(at(i));
    const groups = [at(20), at(21), at(22)];
    // each buffer's window: its first byte and its bytes (0: the whole)
    const offs = [], sizes = [];
    for (let i = 0; i < 16; i++) { offs.push(at(24 + i)); sizes.push(at(40 + i)); }
    const u = this.bytes(up, usize);
    this.gpuSend({ kind: 'gpu-run', pipe, groups, u, bufs, tex, offs, sizes }, IS_NODE ? [] : [u.buffer]);
    return 1;
  }
  gpuInstFree(id) {
    this.gpuSend({ kind: 'gpu-inst-free', id });
    return 1;
  }
  // a render target: its colours are textures id, id + 1 .., its depth the
  // one after them; kind: (hdr << 2) | (colours - 1)
  gpuTarget(w, h, kind) {
    const ncol = ((kind || 0) & 3) + 1;
    const id = this.gpuIds + 1;
    this.gpuIds += ncol + 1;
    this.gpuSend({ kind: 'gpu-target', id, w, h, tkind: kind || 0 });
    return id;
  }

  // ---- gamepads: what the page read last, 23 values from index b ---------
  padState(i, p) {
    if (!this.shared || !this.shared.pads || i < 0 || i > 3) return 0;
    const dv = this.dv(), src = this.shared.pads;
    for (let k = 0; k < 23; k++) dv.setBigInt64(p + k * 8, BigInt(Atomics.load(src, i * 32 + k)), true);
    return src[i * 32];
  }

  // ---- sound: stereo 16-bit frames to the page, which schedules them ------
  audioOpen(rate) {
    if (IS_NODE || !this.post || !this.hasWindow) return -ENOSYS;
    this.auRate = rate;
    this.auStart = this.now();
    this.auWritten = 0;
    this.post({ kind: 'audio-open', rate });
    return 1;
  }
  audioWrite(p, frames) {
    const data = new Int16Array(this.bytes(p, frames * 4).buffer);
    this.auWritten += frames;
    this.post({ kind: 'audio', data }, [data.buffer]);
    return frames;
  }
  audioQueued() {
    // what was sent and has not been played yet, by the clock
    const played = (this.now() - this.auStart) * this.auRate / 1000;
    if (played > this.auWritten) { this.auStart = this.now(); this.auWritten = 0; return 0; }
    return Math.floor(this.auWritten - played);
  }
}

// =============================================================================
// KronGPU: what the page does with those messages -- WebGPU itself. A test
// under node gives it a WebGPU of its own (the 'webgpu' package) and reads
// the frame back with readPixels.
// =============================================================================
class KronGPU {
  constructor(gpu) {
    this.gpu = gpu;
    this.pipes = new Map();
    this.meshes = new Map();
    this.texs = new Map();
    this.texObjs = new Map();
    this.insts = new Map();
    this.targets = new Map();
    this.ubuf = null;
    this.ubufSize = 0;
  }
  async open(w, h, canvas) {
    if (!this.gpu) return false;
    const adapter = await this.gpu.requestAdapter();
    if (!adapter) return false;
    // a target's depth is read as a texture of floats, filtered when the
    // card can (float32-filterable), else at half precision
    this.f32f = adapter.features.has('float32-filterable');
    // the limits compute shaders want, as high as the card goes: 16 buffers
    // a shader, buffers of gigabytes, 16 KB of workgroup memory or more
    const al = adapter.limits, requiredLimits = {};
    if (al.maxStorageBuffersPerShaderStage) requiredLimits.maxStorageBuffersPerShaderStage = Math.min(16, al.maxStorageBuffersPerShaderStage);
    if (al.maxStorageBufferBindingSize) requiredLimits.maxStorageBufferBindingSize = al.maxStorageBufferBindingSize;
    if (al.maxBufferSize) requiredLimits.maxBufferSize = al.maxBufferSize;
    if (al.maxComputeWorkgroupStorageSize) requiredLimits.maxComputeWorkgroupStorageSize = al.maxComputeWorkgroupStorageSize;
    if (al.maxComputeInvocationsPerWorkgroup) requiredLimits.maxComputeInvocationsPerWorkgroup = al.maxComputeInvocationsPerWorkgroup;
    if (al.maxComputeWorkgroupsPerDimension) requiredLimits.maxComputeWorkgroupsPerDimension = al.maxComputeWorkgroupsPerDimension;
    this.device = await adapter.requestDevice({ requiredFeatures: this.f32f ? ['float32-filterable'] : [], requiredLimits });
    this.w = w; this.h = h;
    if (canvas) {
      this.ctx = canvas.getContext('webgpu');
      this.format = this.gpu.getPreferredCanvasFormat();
      this.ctx.configure({ device: this.device, format: this.format, alphaMode: 'opaque' });
    } else {
      this.format = 'bgra8unorm';
      this.target = this.device.createTexture({ size: [w, h], format: this.format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    }
    this.depth = this.device.createTexture({ size: [w, h], format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT });
    this.sampler = this.device.createSampler({ magFilter: 'linear', minFilter: 'linear',
      addressModeU: 'repeat', addressModeV: 'repeat' });
    return true;
  }
  program(m) {
    const d = this.device;
    const module = d.createShaderModule({ code: m.wgsl });
    const ntex = (m.wgsl.match(/var t\d+: texture_2d/g) || []).length;
    const g0 = d.createBindGroupLayout({ entries: m.usize > 0 ? [{ binding: 0,
      visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
      buffer: { type: 'uniform', hasDynamicOffset: true } }] : [] });
    const e1 = [];
    const vf = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    for (let k = 0; k < ntex; k++) {
      e1.push({ binding: 2 * k, visibility: vf, texture: {} });
      e1.push({ binding: 2 * k + 1, visibility: vf, sampler: {} });
    }
    const g1 = d.createBindGroupLayout({ entries: e1 });
    const fmt = ['', 'float32', 'float32x2', 'float32x3', 'float32x4'];
    // the corners' inputs from buffer 0; the last ninst, the instances',
    // from buffer 1, once an instance
    const ninst = (m.flags >> 8) & 255, nv = m.comps.length - ninst;
    let off = 0, ioff = 0;
    const attributes = [], iattributes = [];
    m.comps.forEach((c, i) => {
      if (i < nv) { attributes.push({ shaderLocation: i, offset: off, format: fmt[c] }); off += c * 4; }
      else { iattributes.push({ shaderLocation: i, offset: ioff, format: fmt[c] }); ioff += c * 4; }
    });
    const buffers = attributes.length ? [{ arrayStride: off, attributes }] : [];
    if (iattributes.length) buffers.push({ arrayStride: ioff, stepMode: 'instance', attributes: iattributes });
    // flags bit 2: by alpha; bit 3: added (gpu_blend(2))
    const blend = (m.flags & 4) ? { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
                                     alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } :
                  (m.flags & 8) ? { color: { srcFactor: 'one', dstFactor: 'one' },
                                    alpha: { srcFactor: 'one', dstFactor: 'one' } } : undefined;
    // the colours it writes, of the format of its kind
    const kind = (m.flags >> 16) & 7, fmt8 = (kind & 4) ? 'rgba16float' : this.format;
    const targets = [];
    for (let c = 0; c <= (kind & 3); c++) targets.push({ format: fmt8, blend });
    const pipe = d.createRenderPipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [g0, g1] }),
      vertex: { module, entryPoint: 'vs_main', buffers },
      fragment: { module, entryPoint: 'fs_main', targets },
      // flags bit 4: lines (gpu_wire(1))
      primitive: { topology: (m.flags & 16) ? 'line-list' : 'triangle-list',
                   cullMode: (m.flags & 1) ? 'back' : 'none', frontFace: 'ccw' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: !!(m.flags & 2),
                      depthCompare: (m.flags & 2) ? 'less' : 'always' }
    });
    this.pipes.set(m.id, { pipe, g0, g1, ntex, usize: m.usize, groups: new Map() });
  }
  mesh(m) {
    const d = this.device;
    const mk = (bytes, usage) => {
      const b = d.createBuffer({ size: (bytes.length + 3) & ~3, usage: usage | GPUBufferUsage.COPY_DST });
      d.queue.writeBuffer(b, 0, bytes.buffer, bytes.byteOffset, (bytes.length + 3) & ~3);
      return b;
    };
    this.meshes.set(m.id, { v: mk(m.v, GPUBufferUsage.VERTEX), i: mk(m.i, GPUBufferUsage.INDEX) });
  }
  texture(m) {
    const t = this.device.createTexture({ size: [m.w, m.h], format: 'bgra8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.device.queue.writeTexture({ texture: t }, m.data, { bytesPerRow: m.w * 4 }, [m.w, m.h]);
    this.texs.set(m.id, t.createView());
    this.texObjs.set(m.id, t);
  }
  texWrite(m) {
    const t = this.texObjs.get(m.id);
    if (t) this.device.queue.writeTexture({ texture: t }, m.data, { bytesPerRow: m.w * 4 }, [m.w, m.h]);
  }
  // a texture given back: the bind groups that held its view are dropped
  texFree(m) {
    const t = this.texObjs.get(m.id);
    if (!t) return;
    for (const p of this.pipes.values()) if (p.groups) p.groups.clear();
    t.destroy();
    this.texObjs.delete(m.id);
    this.texs.delete(m.id);
  }
  meshWrite(m) {
    const mesh = this.meshes.get(m.id);
    if (mesh && m.data.length >= 4) this.device.queue.writeBuffer(mesh.v, 0, m.data.buffer, m.data.byteOffset, m.data.length & ~3);
  }
  meshFree(m) {
    const mesh = this.meshes.get(m.id);
    if (!mesh) return;
    mesh.v.destroy();
    mesh.i.destroy();
    this.meshes.delete(m.id);
  }
  instNew(m) {
    this.insts.set(m.id, { buf: this.device.createBuffer({ size: Math.max(16, (m.size + 3) & ~3),
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.STORAGE | GPUBufferUsage.INDEX |
             GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }) });
  }
  inst(m) {
    const b = this.insts.get(m.id);
    if (b && m.data.length >= 4) this.device.queue.writeBuffer(b.buf, m.at || 0, m.data.buffer, m.data.byteOffset, m.data.length & ~3);
  }
  computeProgram(m) {
    const d = this.device;
    const module = d.createShaderModule({ code: m.wgsl });
    const g0 = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE,
      buffer: { type: 'uniform' } }] });
    const e1 = [];
    for (let k = 0; k < m.nbuf; k++) e1.push({ binding: k, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } });
    const g1 = d.createBindGroupLayout({ entries: e1 });
    // the textures, in group 2: each with its sampler
    const ntex = m.ntex || 0, e2 = [];
    for (let k = 0; k < ntex; k++) {
      e2.push({ binding: 2 * k, visibility: GPUShaderStage.COMPUTE, texture: {} });
      e2.push({ binding: 2 * k + 1, visibility: GPUShaderStage.COMPUTE, sampler: {} });
    }
    const layouts = [g0, g1];
    let g2 = null;
    if (ntex > 0) { g2 = d.createBindGroupLayout({ entries: e2 }); layouts.push(g2); }
    const pipe = d.createComputePipeline({ layout: d.createPipelineLayout({ bindGroupLayouts: layouts }),
      compute: { module, entryPoint: 'cs_main' } });
    this.pipes.set(m.id, { cpipe: pipe, g0, g1, g2, ntex, nbuf: m.nbuf });
  }
  // a batch: the dispatches and copies after on one encoder, submitted
  // at its end (on 0)
  batch(m) {
    if (m.on) { this.benc = this.device.createCommandEncoder(); return; }
    if (this.benc) { this.device.queue.submit([this.benc.finish()]); this.benc = null; }
  }
  copy(m) {
    const d = this.insts.get(m.dst), s = this.insts.get(m.src);
    if (!d || !s) return;
    const enc = this.benc || this.device.createCommandEncoder();
    enc.copyBufferToBuffer(s.buf, m.soff, d.buf, m.doff, m.n);
    if (!this.benc) this.device.queue.submit([enc.finish()]);
  }
  // a dispatch: its uniforms in a buffer of their own, the workgroups the
  // program counted
  run(m) {
    const d = this.device, p = this.pipes.get(m.pipe);
    if (!p) return;
    const size = Math.max(16, (m.u.length + 15) & ~15);
    const ub = d.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const staging = new Uint8Array(size);
    staging.set(m.u);
    d.queue.writeBuffer(ub, 0, staging);
    const entries = [];
    for (let k = 0; k < p.nbuf; k++) {
      const b = this.insts.get(m.bufs[k]);
      if (!b) { ub.destroy(); return; }
      const res = { buffer: b.buf };
      if (m.offs && m.offs[k]) res.offset = m.offs[k];
      if (m.sizes && m.sizes[k]) res.size = m.sizes[k];
      entries.push({ binding: k, resource: res });
    }
    const enc = this.benc || d.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(p.cpipe);
    pass.setBindGroup(0, d.createBindGroup({ layout: p.g0, entries: [{ binding: 0, resource: { buffer: ub } }] }));
    pass.setBindGroup(1, d.createBindGroup({ layout: p.g1, entries }));
    if (p.g2) {
      const e2 = [];
      for (let k = 0; k < p.ntex; k++) {
        const t = this.texs.get(m.tex[k]);
        if (!t) { pass.end(); ub.destroy(); return; }
        e2.push({ binding: 2 * k, resource: t });
        e2.push({ binding: 2 * k + 1, resource: this.sampler });
      }
      pass.setBindGroup(2, d.createBindGroup({ layout: p.g2, entries: e2 }));
    }
    const g = m.groups || [Math.ceil(m.count / 64), 1, 1];
    pass.dispatchWorkgroups(g[0], g[1], g[2]);
    pass.end();
    if (!this.benc) d.queue.submit([enc.finish()]);
  }
  instFree(m) {
    const b = this.insts.get(m.id);
    if (b) { b.buf.destroy(); this.insts.delete(m.id); }
  }
  // a render target: colour in the frame's format (the programs' pipelines
  // draw into it), depth as the frame's, and the depth copied after each
  // pass into a texture of floats a shader can sample, as Vulkan's
  makeTarget(m) {
    const d = this.device;
    // its colours: as many as its kind says, 8 bits or 16-bit floats
    const tkind = m.tkind || 0, ncol = (tkind & 3) + 1;
    const cfmt = (tkind & 4) ? 'rgba16float' : this.format;
    const cols = [];
    for (let c = 0; c < ncol; c++) cols.push(d.createTexture({ size: [m.w, m.h], format: cfmt,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }));
    const col = cols[0];
    const dep = d.createTexture({ size: [m.w, m.h], format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    const dfmt = this.f32f ? 'r32float' : 'r16float';
    const dcopy = d.createTexture({ size: [m.w, m.h], format: dfmt,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC });
    if (!this.dpipe) {
      const module = d.createShaderModule({ code:
        '@group(0) @binding(0) var dt: texture_depth_2d;\n' +
        '@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {\n' +
        '    var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));\n' +
        '    return vec4<f32>(p[i], 0.0, 1.0);\n}\n' +
        '@fragment fn fs(@builtin(position) q: vec4<f32>) -> @location(0) vec4<f32> {\n' +
        '    return vec4<f32>(textureLoad(dt, vec2<i32>(q.xy), 0), 0.0, 0.0, 1.0);\n}\n' });
      this.dpipe = d.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets: [{ format: dfmt }] },
        primitive: { topology: 'triangle-list' } });
    }
    const dgroup = d.createBindGroup({ layout: this.dpipe.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: dep.createView() }] });
    this.targets.set(m.id, { col, cview: col.createView(), cviews: cols.map(c => c.createView()),
                             dview: dep.createView(), dcopy, dgroup, w: m.w, h: m.h });
    cols.forEach((c, k) => this.texs.set(m.id + k, c.createView()));
    this.texs.set(m.id + ncol, dcopy.createView());
  }
  frame(f) {
    const d = this.device;
    // every draw's uniforms, 256 bytes apart (more for big blocks)
    let size = 0;
    const at = f.draws.map(dr => { const a = size; size += Math.max(256, Math.ceil(dr.usize / 256) * 256); return a; });
    if (size > this.ubufSize) {
      this.ubufSize = Math.max(size, 65536);
      this.ubuf = d.createBuffer({ size: this.ubufSize, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      for (const p of this.pipes.values()) p.u0 = null;
    }
    const staging = new Uint8Array(Math.max(size, 4));
    f.draws.forEach((dr, i) => { if (dr.usize > 0) staging.set(f.u[dr.u], at[i]); });
    if (size > 0) d.queue.writeBuffer(this.ubuf, 0, staging, 0, size);
    const enc = d.createCommandEncoder();
    const tg = f.target ? this.targets.get(f.target) : null;
    if (f.target && !tg) return Promise.resolve();
    const views = tg ? tg.cviews : [this.ctx ? this.ctx.getCurrentTexture().createView() : this.target.createView()];
    const clearValue = { r: f.clear[0], g: f.clear[1], b: f.clear[2], a: f.clear[3] };
    const pass = enc.beginRenderPass({
      colorAttachments: views.map(view => ({ view, clearValue, loadOp: 'clear', storeOp: 'store' })),
      depthStencilAttachment: { view: tg ? tg.dview : this.depth.createView(), depthClearValue: 1,
                                depthLoadOp: 'clear', depthStoreOp: 'store' }
    });
    f.draws.forEach((dr, i) => {
      const p = this.pipes.get(dr.pipe), mesh = this.meshes.get(dr.mesh);
      if (!p || !mesh) return;
      pass.setPipeline(p.pipe);
      if (!p.u0) p.u0 = d.createBindGroup({ layout: p.g0, entries: p.usize > 0 ?
        [{ binding: 0, resource: { buffer: this.ubuf, offset: 0, size: Math.max(16, p.usize) } }] : [] });
      pass.setBindGroup(0, p.u0, p.usize > 0 ? [at[i]] : []);
      const key = dr.tex.slice(0, p.ntex).join(',');
      let g = p.groups.get(key);
      if (!g) {
        const entries = [];
        for (let k = 0; k < p.ntex; k++) {
          entries.push({ binding: 2 * k, resource: this.texs.get(dr.tex[k]) });
          entries.push({ binding: 2 * k + 1, resource: this.sampler });
        }
        g = d.createBindGroup({ layout: p.g1, entries });
        p.groups.set(key, g);
      }
      pass.setBindGroup(1, g);
      pass.setVertexBuffer(0, mesh.v);
      if (dr.args) {
        // an indirect draw: indices and counts from buffers the card wrote
        const ab = this.insts.get(dr.args), xb = dr.ind ? this.insts.get(dr.ind) : null;
        if (!ab || (dr.ind && !xb)) return;
        if (dr.inst) {
          const ib = this.insts.get(dr.inst);
          if (!ib) return;
          pass.setVertexBuffer(1, ib.buf);
        }
        pass.setIndexBuffer(xb ? xb.buf : mesh.i, 'uint32');
        pass.drawIndexedIndirect(ab.buf, 0);
        return;
      }
      pass.setIndexBuffer(mesh.i, 'uint32');
      if (dr.inst) {
        const ib = this.insts.get(dr.inst);
        if (!ib) return;
        pass.setVertexBuffer(1, ib.buf);
        pass.drawIndexed(dr.count, dr.ninst);
      } else pass.drawIndexed(dr.count);
    });
    pass.end();
    if (tg) {
      const dp = enc.beginRenderPass({ colorAttachments: [{ view: tg.dcopy.createView(), loadOp: 'clear',
        clearValue: { r: 1, g: 0, b: 0, a: 1 }, storeOp: 'store' }] });
      dp.setPipeline(this.dpipe);
      dp.setBindGroup(0, tg.dgroup);
      dp.draw(3);
      dp.end();
    }
    d.queue.submit([enc.finish()]);
    return d.queue.onSubmittedWorkDone();
  }
  // the frame drawn without a canvas, as B G R A bytes: for tests
  async readPixels() {
    const d = this.device, row = Math.ceil(this.w * 4 / 256) * 256;
    const buf = d.createBuffer({ size: row * this.h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = d.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: this.target }, { buffer: buf, bytesPerRow: row }, [this.w, this.h]);
    d.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buf.getMappedRange()), out = new Uint8Array(this.w * this.h * 4);
    for (let y = 0; y < this.h; y++) out.set(src.subarray(y * row, y * row + this.w * 4), y * this.w * 4);
    buf.unmap();
    return out;
  }
}

// =============================================================================
// node: run a module from the command line; its threads are worker threads
// =============================================================================
if (IS_NODE) {
  const fs = require('fs');
  const wt = require('worker_threads');
  const out = (fd, bytes) => { try { fs.writeSync(fd, bytes); } catch (e) { /* closed */ } };
  const spawn = (t) => {
    const w = new wt.Worker(__filename, { workerData: t });
    w.on('message', (m) => { if (m.kind === 'exit') process.exit(m.code); });
    w.on('error', (e) => { out(2, Buffer.from('kron_web: thread: ' + e + '\n')); process.exit(70); });
    w.unref();
  };
  // a WebSocket's events need a thread that does not wait: each has its own,
  // told what to send over a channel any thread of the program can reach
  const channels = new Map();
  const wsPost = (m, memory) => {
    const name = 'kron-ws-' + process.pid + '-' + m.ring;
    if (m.kind === 'ws-open') {
      new wt.Worker(__filename, { workerData: { sockets: name, memory, open: m } }).unref();
      return;
    }
    if (!channels.has(name)) { const c = new BroadcastChannel(name); c.unref(); channels.set(name, c); }
    channels.get(name).postMessage(m);
    if (m.kind === 'ws-close') { channels.get(name).close(); channels.delete(name); }
  };
  if (!wt.isMainThread && wt.workerData && wt.workerData.sockets) {
    const c = new BroadcastChannel(wt.workerData.sockets), s = new KronSockets(wt.workerData.memory);
    c.onmessage = (e) => { s.handle(e.data); if (e.data.kind === 'ws-close') c.close(); };
    s.handle(wt.workerData.open);
    return;
  }
  if (!wt.isMainThread && wt.workerData && wt.workerData.module) {
    const t = wt.workerData;
    const k = new Kron({ out, spawn, wsPost });
    k.tid = t.tid;
    k.attach(t.module, t.memory, true).then(() => {
      const r = k.runThread(t.stack, t.ctid);
      if (r.all) wt.parentPort.postMessage({ kind: 'exit', code: r.code });
    });
    return;
  }
  if (require.main === module) {
    const file = process.argv[2];
    if (!file) {
      process.stderr.write('usage: node kron_web.js program.wasm\n');
      process.exit(2);
    }
    const k = new Kron({ out, spawn, wsPost, debug: !!process.env.KRON_WEB_DEBUG });
    k.load(fs.readFileSync(file)).then(() => {
      process.exit(k.run());
    }).catch(e => {
      process.stderr.write('kron_web: ' + (e && e.stack ? e.stack : e) + '\n');
      process.exit(70);
    });
  }
  if (typeof module !== 'undefined') module.exports = { Kron, KronExit, KronGPU };
  return;
}

// =============================================================================
// service worker: the two headers that make the page cross-origin isolated
// =============================================================================
if (IS_SERVICE) {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
  self.addEventListener('fetch', e => {
    const req = e.request;
    if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
    e.respondWith(fetch(req).then(res => {
      if (res.status === 0) return res;
      const h = new Headers(res.headers);
      h.set('Cross-Origin-Opener-Policy', 'same-origin');
      h.set('Cross-Origin-Embedder-Policy', 'require-corp');
      h.set('Cross-Origin-Resource-Policy', 'cross-origin');
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
    }).catch(err => new Response(String(err), { status: 500 })));
  });
  return;
}

// =============================================================================
// worker: the program runs here, and each of its threads in a worker of its
// own; the page starts those, since this one may be blocked waiting
// =============================================================================
if (IS_WORKER) {
  const out = (fd, bytes) => self.postMessage({ kind: 'out', fd, text: new TextDecoder().decode(bytes) });
  const spawn = (t) => self.postMessage({ kind: 'thread', t });
  const wsPost = (m, memory) => self.postMessage(memory ? { ...m, memory } : m);
  self.onmessage = async (msg) => {
    const m = msg.data;
    if (m.kind === 'thread') {
      const t = m.t;
      const k = new Kron({ out, spawn, wsPost });
      k.tid = t.tid;
      try {
        await k.attach(t.module, t.memory, true);
        const r = k.runThread(t.stack, t.ctid);
        self.postMessage(r.all ? { kind: 'exit', code: r.code } : { kind: 'thread-end' });
      } catch (e) {
        self.postMessage({ kind: 'error', text: String(e && e.stack ? e.stack : e) });
      }
      return;
    }
    if (m.kind !== 'start') return;
    let shared = null;
    if (m.sab) {
      shared = {
        ctl: new Int32Array(m.sab, 0, CTL_INTS),
        ring: new Int32Array(m.sab, CTL_INTS * 4, RING_SLOTS * RING_INTS),
        clip: new Uint8Array(m.sab, (CTL_INTS + RING_SLOTS * RING_INTS) * 4, CLIP_BYTES),
        pads: new Int32Array(m.sab, (CTL_INTS + RING_SLOTS * RING_INTS) * 4 + CLIP_BYTES, PAD_INTS)
      };
    }
    const k = new Kron({
      out, spawn, wsPost,
      hasWindow: !!m.window,
      shared,
      post: (x, transfer) => self.postMessage(x, transfer || [])
    });
    try {
      const bytes = await (await fetch(m.wasm)).arrayBuffer();
      await k.load(bytes);
      const code = k.run();
      self.postMessage({ kind: 'exit', code });
    } catch (e) {
      self.postMessage({ kind: 'error', text: String(e && e.stack ? e.stack : e) });
    }
  };
  return;
}

// =============================================================================
// page: KronWeb.start({ wasm, canvas, console })
// =============================================================================
if (IS_PAGE) {
  const script = document.currentScript ? document.currentScript.src : 'kron_web.js';

  // keys as the program sees them: the same codes as on Windows and Linux
  function keyCode(e) {
    const k = e.key;
    const named = { Enter: 13, Escape: 27, Backspace: 8, Tab: 9, ArrowLeft: 37, ArrowUp: 38,
      ArrowRight: 39, ArrowDown: 40, Delete: 46, Home: 36, End: 35, PageUp: 33, PageDown: 34,
      ' ': 32, Shift: 16, Control: 17, Alt: 18 };
    if (named[k] !== undefined) return named[k];
    if (/^F([1-9]|1[0-2])$/.test(k)) return 111 + Number(k.slice(1));
    if (k.length === 1) {
      const c = k.toUpperCase().charCodeAt(0);
      if ((c >= 65 && c <= 90) || (c >= 48 && c <= 57)) return c;
    }
    return e.keyCode || 0;
  }

  async function isolate() {
    // shared memory needs the page cross-origin isolated; when the server
    // does not send the headers, a service worker (this same file) adds
    // them, once it controls the page: register, wait for it, reload once
    if (self.crossOriginIsolated) { sessionStorage.removeItem('kron_coi'); return; }
    if (!window.isSecureContext || !('serviceWorker' in navigator)) return;
    try {
      await navigator.serviceWorker.register(script);
      await navigator.serviceWorker.ready;
      if (sessionStorage.getItem('kron_coi')) return;      // reloaded once: no
      sessionStorage.setItem('kron_coi', '1');
      location.reload();
      await new Promise(() => {});
    } catch (e) { /* no service worker: run without */ }
  }

  window.KronWeb = {
    // what draws the 3D, for a page that replays a recorded program (tests)
    KronGPU,
    async start(opts) {
      await isolate();
      const canvas = typeof opts.canvas === 'string' ? document.querySelector(opts.canvas) : opts.canvas;
      const con = typeof opts.console === 'string' ? document.querySelector(opts.console) : opts.console;
      const say = (t) => { if (con) { con.textContent += t; con.scrollTop = con.scrollHeight; } else console.log(t); };
      if (!self.crossOriginIsolated) {
        say('(this page is not cross-origin isolated: the program runs, but it cannot wait,\n' +
            ' and a window gets no keyboard or mouse. Serve it with kron_serve, or any server\n' +
            ' that sends Cross-Origin-Opener-Policy and Cross-Origin-Embedder-Policy.)\n');
      }
      const worker = new Worker(script);
      let sab = null, ctl = null, ring = null, clip = null, pads = null;
      if (self.crossOriginIsolated) {
        sab = new SharedArrayBuffer(SAB_BYTES);
        ctl = new Int32Array(sab, 0, CTL_INTS);
        ring = new Int32Array(sab, CTL_INTS * 4, RING_SLOTS * RING_INTS);
        clip = new Uint8Array(sab, (CTL_INTS + RING_SLOTS * RING_INTS) * 4, CLIP_BYTES);
        pads = new Int32Array(sab, (CTL_INTS + RING_SLOTS * RING_INTS) * 4 + CLIP_BYTES, PAD_INTS);
        // the gamepads, read every frame into the shared memory
        const poll = () => {
          const gp = navigator.getGamepads ? navigator.getGamepads() : [];
          for (let i = 0; i < 4; i++) {
            const g = gp[i], at = i * 32;
            pads[at] = (g && g.connected) ? 1 : 0;
            for (let b = 0; b < 16; b++) pads[at + 1 + b] = (g && g.buttons[b] && g.buttons[b].pressed) ? 1 : 0;
            for (let a = 0; a < 4; a++) pads[at + 17 + a] = g && g.axes[a] !== undefined ? Math.round(g.axes[a] * 10000) : 0;
            pads[at + 21] = g && g.buttons[6] ? Math.round(g.buttons[6].value * 10000) : 0;
            pads[at + 22] = g && g.buttons[7] ? Math.round(g.buttons[7].value * 10000) : 0;
          }
          requestAnimationFrame(poll);
        };
        requestAnimationFrame(poll);
      }
      const send = (type, a = 0, b = 0, c = 0, d = 0, e = 0) => {
        if (!ctl) return;
        const head = Atomics.load(ctl, 0), tail = Atomics.load(ctl, 1);
        if (tail - head >= RING_SLOTS) return;
        const at = (tail % RING_SLOTS) * RING_INTS;
        ring[at] = type; ring[at + 1] = a; ring[at + 2] = b; ring[at + 3] = c; ring[at + 4] = d; ring[at + 5] = e;
        Atomics.store(ctl, 1, tail + 1);
        Atomics.notify(ctl, 2);
      };
      const mods = (e) => (e.shiftKey ? 1 : 0) | (e.ctrlKey || e.metaKey ? 4 : 0) | (e.altKey ? 8 : 0);
      let ctx = null;
      if (canvas) {
        canvas.tabIndex = 0;
        ctx = canvas.getContext('2d');
        const pos = (e) => {
          const r = canvas.getBoundingClientRect();
          return [Math.floor((e.clientX - r.left) * canvas.width / r.width),
                  Math.floor((e.clientY - r.top) * canvas.height / r.height)];
        };
        canvas.addEventListener('mousemove', e => {
          if (document.pointerLockElement === canvas) { send(EV_DELTA, e.movementX | 0, e.movementY | 0); return; }
          const [x, y] = pos(e); send(EV_MOVE, x, y, mods(e));
        });
        canvas.addEventListener('mousedown', () => { if (wantLock && document.pointerLockElement !== canvas) canvas.requestPointerLock(); });
        canvas.addEventListener('mousedown', e => { canvas.focus(); const [x, y] = pos(e); send(EV_DOWN, e.button, x, y, mods(e)); e.preventDefault(); });
        window.addEventListener('mouseup', e => { const [x, y] = pos(e); send(EV_UP, e.button, x, y, mods(e)); });
        canvas.addEventListener('contextmenu', e => e.preventDefault());
        // each finger: 1 down, 2 move, 3 up, with its number (the browser
        // still makes the first one a mouse for the left button)
        canvas.style.touchAction = 'none';
        const touch = (phase) => (e) => {
          for (const t of e.changedTouches) { const [x, y] = pos(t); send(EV_TOUCH, phase, t.identifier | 0, x, y); }
        };
        canvas.addEventListener('touchstart', touch(1), { passive: true });
        canvas.addEventListener('touchmove', touch(2), { passive: true });
        canvas.addEventListener('touchend', touch(3), { passive: true });
        canvas.addEventListener('touchcancel', touch(3), { passive: true });
        canvas.addEventListener('wheel', e => { send(EV_WHEEL, e.deltaY < 0 ? 1 : -1, mods(e)); e.preventDefault(); }, { passive: false });
        let pastePending = null;
        canvas.addEventListener('keydown', e => {
          const code = keyCode(e), m = mods(e);
          if ((e.ctrlKey || e.metaKey) && code === 86) {
            // ctrl+v: the text first, through the paste event, then the key
            pastePending = setTimeout(() => { pastePending = null; send(EV_KEY_DOWN, code, m); }, 120);
            return;
          }
          send(EV_KEY_DOWN, code, m);
          if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
            const cp = e.key.codePointAt(0);
            if (cp < 256) send(EV_CHAR, cp, m);
          }
          if (!(e.ctrlKey && (code === 67 || code === 88))) e.preventDefault();
        });
        canvas.addEventListener('keyup', e => send(EV_KEY_UP, keyCode(e), mods(e)));
        canvas.addEventListener('paste', e => {
          const t = (e.clipboardData && e.clipboardData.getData('text')) || '';
          if (clip) {
            const bytes = new TextEncoder().encode(t).subarray(0, CLIP_BYTES);
            clip.set(bytes);
            Atomics.store(ctl, 3, bytes.length);
          }
          if (pastePending) { clearTimeout(pastePending); pastePending = null; send(EV_KEY_DOWN, 86, 4); }
          e.preventDefault();
        });
        canvas.focus();
      }
      const threads = new Set();
      let ended = false;
      let sockets = null;
      let gpu3d = null, gcanvas = null, actx = null, acursor = 0, wantLock = false;
      const onmsg = (msg) => {
        const m = msg.data;
        if (m.kind === 'thread') {
          // a thread of the program: a worker of its own, started from here
          if (ended) return;
          const tw = new Worker(script);
          threads.add(tw);
          tw.onmessage = (x) => {
            if (x.data.kind === 'thread-end') { threads.delete(tw); tw.terminate(); }
            else onmsg(x);
          };
          tw.postMessage({ kind: 'thread', t: m.t });
          return;
        }
        if (m.kind === 'exit' || m.kind === 'error') {
          ended = true;
          for (const tw of threads) tw.terminate();
          threads.clear();
        }
        if (m.kind === 'out') say(m.text);
        else if (m.kind.startsWith('ws-')) {
          if (!sockets) sockets = new KronSockets(m.memory);
          sockets.handle(m);
        }
        else if (m.kind === 'open') {
          if (m.title) document.title = m.title;
          if (canvas) { canvas.width = m.w; canvas.height = m.h; canvas.style.display = 'block'; canvas.focus(); }
        }
        else if (m.kind === 'frame') {
          if (ctx) ctx.putImageData(new ImageData(m.data, m.w, m.h), 0, 0);
          if (ctl) Atomics.store(ctl, 5, 0);
        }
        else if (m.kind === 'close') { if (canvas) canvas.style.display = 'none'; }
        else if (m.kind === 'gpu-open') {
          // a canvas of its own over the window's: a canvas draws either 2D or 3D
          (async () => {
            let ok = false;
            try {
              if (canvas && navigator.gpu) {
                gcanvas = document.createElement('canvas');
                gcanvas.width = m.w; gcanvas.height = m.h;
                gcanvas.style.cssText = 'position:absolute;pointer-events:none;';
                const place = () => { const r = canvas.getBoundingClientRect();
                  gcanvas.style.left = (r.left + window.scrollX) + 'px'; gcanvas.style.top = (r.top + window.scrollY) + 'px';
                  gcanvas.style.width = r.width + 'px'; gcanvas.style.height = r.height + 'px'; };
                document.body.appendChild(gcanvas);
                place();
                window.addEventListener('resize', place);
                setInterval(place, 500);
                gpu3d = new KronGPU(navigator.gpu);
                ok = await gpu3d.open(m.w, m.h, gcanvas);
              }
            } catch (e) { say('WebGPU: ' + e + '\n'); ok = false; }
            if (ctl) { Atomics.store(ctl, 6, ok ? 1 : -1); Atomics.notify(ctl, 6); }
          })();
        }
        else if (m.kind === 'gpu-prog') { if (gpu3d) try { gpu3d.program(m); } catch (e) { say('WebGPU: ' + e + '\n'); } }
        else if (m.kind === 'gpu-mesh') { if (gpu3d) gpu3d.mesh(m); }
        else if (m.kind === 'gpu-tex') { if (gpu3d) gpu3d.texture(m); }
        else if (m.kind === 'gpu-tex-write') { if (gpu3d) gpu3d.texWrite(m); }
        else if (m.kind === 'gpu-tex-free') { if (gpu3d) gpu3d.texFree(m); }
        else if (m.kind === 'gpu-mesh-write') { if (gpu3d) gpu3d.meshWrite(m); }
        else if (m.kind === 'gpu-mesh-free') { if (gpu3d) gpu3d.meshFree(m); }
        else if (m.kind === 'gpu-inst-new') { if (gpu3d) gpu3d.instNew(m); }
        else if (m.kind === 'gpu-inst') { if (gpu3d) gpu3d.inst(m); }
        else if (m.kind === 'gpu-inst-free') { if (gpu3d) gpu3d.instFree(m); }
        else if (m.kind === 'gpu-cprog') { if (gpu3d) try { gpu3d.computeProgram(m); } catch (e) { say('WebGPU: ' + e + '\n'); } }
        else if (m.kind === 'gpu-run') { if (gpu3d) gpu3d.run(m); }
        else if (m.kind === 'gpu-batch') { if (gpu3d) gpu3d.batch(m); }
        else if (m.kind === 'gpu-copy') { if (gpu3d) gpu3d.copy(m); }
        else if (m.kind === 'gpu-target') { if (gpu3d) try { gpu3d.makeTarget(m); } catch (e) { say('WebGPU: ' + e + '\n'); } }
        else if (m.kind === 'gpu-frame') {
          const done = () => { if (ctl) { Atomics.store(ctl, 7, 0); Atomics.notify(ctl, 7); } };
          if (gpu3d) gpu3d.frame(m.frame).then(done, done); else done();
        }
        else if (m.kind === 'pointer-lock') {
          wantLock = !!m.on;
          if (!wantLock && document.pointerLockElement) document.exitPointerLock();
        }
        else if (m.kind === 'audio-open') {
          try {
            actx = new AudioContext({ sampleRate: m.rate });
            acursor = 0;
            // a page may only start sound after the user did something
            const resume = () => { if (actx && actx.state !== 'running') actx.resume(); };
            window.addEventListener('keydown', resume);
            window.addEventListener('mousedown', resume);
            window.addEventListener('touchstart', resume);
          } catch (e) { say('WebAudio: ' + e + '\n'); actx = null; }
        }
        else if (m.kind === 'audio') {
          // until the user clicks or types, the page may not play: what
          // comes meanwhile is dropped rather than piled up behind
          if (actx && actx.state !== 'running') acursor = 0;
          else if (actx) {
            const n = m.data.length / 2, buf = actx.createBuffer(2, n, actx.sampleRate);
            const l = buf.getChannelData(0), r = buf.getChannelData(1);
            for (let i = 0; i < n; i++) { l[i] = m.data[2 * i] / 32768; r[i] = m.data[2 * i + 1] / 32768; }
            const src = actx.createBufferSource();
            src.buffer = buf;
            src.connect(actx.destination);
            const t = Math.max(acursor, actx.currentTime + 0.02);
            src.start(t);
            acursor = t + n / actx.sampleRate;
          }
        }
        else if (m.kind === 'audio-close') { if (actx) actx.close(); actx = null; }
        else if (m.kind === 'gpu-close') { if (gcanvas) { gcanvas.remove(); gcanvas = null; } gpu3d = null; }
        else if (m.kind === 'clip') { if (navigator.clipboard) navigator.clipboard.writeText(m.text).catch(() => {}); }
        else if (m.kind === 'exit') { if (m.code) say('\n(the program ended with ' + m.code + ')\n'); if (opts.onexit) opts.onexit(m.code); }
        else if (m.kind === 'error') say('\n' + m.text + '\n');
      };
      worker.onmessage = onmsg;
      window.addEventListener('beforeunload', () => send(EV_CLOSE));
      const wasm = new URL(opts.wasm, location.href).href;
      worker.postMessage({ kind: 'start', wasm, sab, window: !!canvas });
      return worker;
    }
  };
}

})();
