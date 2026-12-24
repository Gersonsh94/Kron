// what the page of https_check.kr runs
const list = document.getElementById('list'), end = document.getElementById('end');
let good = 0, all = 0;
function crc(b) {
    let t = new Int32Array(256), c = -1;
    for (let i = 0; i < 256; i++) { let k = i; for (let j = 0; j < 8; j++) k = k & 1 ? (k >>> 1) ^ 0xEDB88320 : k >>> 1; t[i] = k; }
    for (let i = 0; i < b.length; i++) c = t[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
}
function bytes(n) { const b = new Uint8Array(n); let s = 7; for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; b[i] = s >> 16; } return b; }
async function one(name, f) {
    all++;
    let r;
    const late = new Promise((y, n) => setTimeout(() => n(new Error('nothing in 60 seconds')), 60000));
    try { r = await Promise.race([f(), late]); } catch (e) { r = 'FAIL: ' + e.message; }
    const ok = !String(r).startsWith('FAIL');
    if (ok) good++;
    const line = (ok ? 'ok    ' : '') + name + (r === true ? '' : ': ' + r);
    const li = document.createElement('li'); li.textContent = line; list.append(li);
    await fetch('/result', { method: 'POST', body: line });
}
function must(x, why) { if (!x) throw new Error(why); return true; }
function socket() {
    return new Promise((y, n) => {
        const w = new WebSocket('wss://' + location.host + '/echo');
        w.binaryType = 'arraybuffer'; w.onopen = () => y(w); w.onerror = () => n(new Error('no connection'));
    });
}
function answer(w, x) { return new Promise((y, n) => { w.onmessage = e => y(e.data); w.onclose = e => n(new Error('closed ' + e.code)); w.send(x); }); }
(async () => {
    await one('the page came by https', async () => must(isSecureContext && location.protocol == 'https:', location.protocol));
    await one('spoken as', async () => {
        await (await fetch('/say?n=how')).text();
        let e;                           // the browser notes it a little later
        for (let i = 0; i < 50 && !e; i++) {
            await new Promise(y => setTimeout(y, 50));
            e = performance.getEntriesByType('resource').find(e => e.name.endsWith('/say?n=how'));
        }
        must(e, 'the browser does not tell');
        const h3 = location.search == '?h3';
        must(e.nextHopProtocol == (h3 ? 'h3' : 'h2'), 'not HTTP/' + (h3 ? 3 : 2) + ' but ' + e.nextHopProtocol); return h3 ? 'HTTP/3' : 'HTTP/2';
    });
    await one('compressed', async () => {
        const r = await fetch('/big'); must(r.headers.get('content-encoding') == 'gzip', 'no gzip');
        must((await r.text()).length == 200000, 'another length'); return true;
    });
    await one('fifty questions at once', async () => {
        const l = await Promise.all([...Array(50).keys()].map(i => fetch('/say?n=' + i).then(r => r.text())));
        return must(l.every((x, i) => x == 'number ' + i), 'an answer is another');
    });
    await one('events', () => new Promise((y, n) => {
        const s = new EventSource('/events'); let got = '';
        s.addEventListener('tick', e => { got += e.data; if (got == '123') { s.close(); y(true); } }); s.onerror = () => n(new Error('after ' + got));
    }));
    await one('an answer cut in the middle is noticed', async () => {
        try { await (await fetch('/cut')).text(); } catch (e) { return true; } throw new Error('it was taken as whole');
    });
    await one('wss: words', async () => { const w = await socket(); const x = 'niño ☕ 😀 '.repeat(5000); must(await answer(w, x) == x, 'other words'); w.onclose = null; w.close(); return true; });
    await one('wss: 5 MB of bytes', async () => {
        const w = await socket(), b = bytes(5000000), r = new Uint8Array(await answer(w, b));
        must(r.length == b.length && crc(r) == crc(b), 'other bytes'); w.onclose = null; w.close(); return true;
    });
    await one('a file of 60 MB sent', async () => {
        const b = bytes(60000000), f = new FormData(); f.append('file', new Blob([b]), 'big.bin');
        const t = performance.now(), r = await (await fetch('/upload', { method: 'POST', body: f })).text();
        const s = (performance.now() - t) / 1000;
        must(r == b.length + ' ' + crc(b), 'the server has ' + r); return 'in ' + s.toFixed(1) + ' s';
    });
    end.textContent = good == all ? 'All ' + all + ' passed' : (all - good) + ' of ' + all + ' failed';
    await fetch('/result', { method: 'POST', body: '' + end.textContent + ' - ' + navigator.userAgent });
})();
