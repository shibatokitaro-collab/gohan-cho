'use strict';
/* 端末間の共有。専用リンク（#k=鍵）を知る端末どうしで、同じ記録を持つ。
   預ける前に端末で暗号化し、鍵はサーバーへ送らない。圏外の間の入力は、つながったときに合わせる。 */
const Sync = (() => {
  const cfg = window.TAXI_CONFIG || {}, SK = KEY + '-sync', same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const norm = o => clean(JSON.parse(JSON.stringify(o)));
  let st = {}, busy = false, again = false, timer = 0, error = '';
  try { st = JSON.parse(localStorage.getItem(SK)) || {}; } catch { /* 共有なしで始める */ }
  // 手元の記録が消えた・読めないときは、消したとみなさず、預けた記録を受け取り直す
  if (st.k && (broken || !localStorage.getItem(KEY))) { st.base = null; st.rev = 0; }
  const keep = () => { try { localStorage.setItem(SK, JSON.stringify(st)); } catch { /* 次回また合わせる */ } };

  /* ---- 暗号 ---- */
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const hash = async t => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
  const idOf = async k => Array.from(await hash('taxi-id:' + k), x => x.toString(16).padStart(2, '0')).join('');
  const aes = async k => crypto.subtle.importKey('raw', await hash('taxi-key:' + k), 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function lock(k, o) {
    const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(k), new TextEncoder().encode(JSON.stringify(o))));
    const u = new Uint8Array(12 + c.length); u.set(iv); u.set(c, 12); return b64(u);
  }
  async function unlock(k, s) {
    const u = un64(s), o = clean(JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12) }, await aes(k), u.subarray(12)))));
    if (!o) throw new Error('format'); return o;
  }

  /* ---- 3者の突き合わせ。前回合わせた内容(b)から変わった側を採る。両方変わったら手元(l)を採る ---- */
  const none = v => v == null || v === '' || (Array.isArray(v) && !v.length);
  const obj = v => v && typeof v === 'object' && !Array.isArray(v);
  function pick(b, l, r, deep) {
    if (same(l, r) || same(r, b)) return l;
    if (same(l, b)) return r;
    if (none(l)) return r; if (none(r)) return l;       // 片方が消し、片方が直したときは、残す
    if (deep && obj(l) && obj(r)) return Object.fromEntries([...new Set([...Object.keys(l), ...Object.keys(r)])].map(k => [k, pick(b ? b[k] : undefined, l[k], r[k])]));
    return l;
  }
  function table(b, l, r, deep) {
    const o = {}; for (const k of [...new Set([...Object.keys(l), ...Object.keys(r)])].sort()) { const v = pick(b[k], l[k], r[k], deep); if (v !== undefined) o[k] = v; }
    return o;
  }
  const byId = a => Object.fromEntries(a.map(r => [r.id, r]));
  function merge(b, l, r) {
    const z = b || { ...blank(), set: l.set };           // 初めて加わる端末は、設定を相手に合わせる
    return clean({ v: 1, days: table(z.days, l.days, r.days, true), rides: Object.values(table(byId(z.rides), byId(l.rides), byId(r.rides), true)),
      // 相手の記録に calls の項目ごとないのは、消したのではなく古い版の端末。前回の内容のままとみなす
      ...(z.calls || l.calls || r.calls ? { calls: Object.values(table(byId(z.calls || []), byId(l.calls || []), byId(r.calls || z.calls || []), true)) } : {}), goals: table(z.goals, l.goals, r.goals), notes: table(z.notes, l.notes, r.notes), set: table(z.set, l.set, r.set) });
  }
  const order = o => ({ ...o, ...(o.calls ? { calls: o.calls.slice().sort((a, b) => a.id < b.id ? -1 : 1) } : {}), days: Object.fromEntries(Object.entries(o.days).sort()), rides: o.rides.slice().sort((a, b) => a.id < b.id ? -1 : 1), goals: Object.fromEntries(Object.entries(o.goals).sort()), notes: Object.fromEntries(Object.entries(o.notes).sort()) });

  async function rpc(name, body) {
    const r = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseKey }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000), referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error(r.status === 404 ? 'setup' : `http ${r.status}`);
    return r.json();
  }
  const idle = () => !document.hidden && !sheet.open && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
  const redraw = () => { if (idle()) { const y = scrollY; render(); scrollTo(0, y); } };

  async function run() {
    if (!st.k || DEMO) return; if (busy) { again = true; return; }
    busy = true; const k = st.k; let changed = false;
    try {
      const id = await idOf(k);
      for (let i = 0; i < 5; i++) {
        const got = await rpc('taxi_pull', { p_id: id, p_rev: st.rev || 0 }); if (st.k !== k) return;
        if (!got) { st.rev = 0; st.base = null; }
        else if (got.data) {
          const theirs = order(await unlock(k, got.data)); if (st.k !== k) return;
          const mine = order(norm(S)), m = order(merge(st.base, mine, theirs));
          if (!same(m, mine)) { S = m; changed = true; if (!save(true)) throw new Error('save'); }
          st.base = theirs; st.rev = got.rev; keep();
        }
        const now = order(norm(S)); if (st.base && same(now, st.base)) break;
        const put = await rpc('taxi_push', { p_id: id, p_data: await lock(k, now), p_rev: st.rev || 0 }); if (st.k !== k) return;
        if (put.ok) { st.base = now; st.rev = put.rev; keep(); break; }
        if (i === 4) throw new Error('retry');
      }
      st.at = Date.now(); keep(); error = '';
    } catch (e) {
      error = e.message === 'setup' ? '共有の準備がまだ終わっていません' : e.name === 'OperationError' ? 'リンクが正しくありません' : navigator.onLine ? '共有できませんでした。自動でやり直します' : '圏外のため、つながったときに共有します';
    } finally { busy = false; if (changed || tab === 'settings') redraw(); if (again) { again = false; later(); } }
  }
  function later() { if (!st.k || DEMO) return; clearTimeout(timer); timer = setTimeout(run, 1200); }

  const parse = t => (String(t).match(/[#&]k=([\w-]{43})(?![\w-])/) || String(t).trim().match(/^([\w-]{43})$/) || [])[1];
  const link = () => `${location.origin}${location.pathname}#k=${st.k}`;
  async function start() {
    st = { k: b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), rev: 0, base: null }; keep(); render(); await run();
    if (!error) toast('共有を始めました'); render();
  }
  async function join(k, ask) {
    if (!k) { toast('共有リンクの形ではありません'); return; }
    if (k === st.k) return run();
    const n = Object.keys(S.days).length + S.rides.length;
    if (st.k ? !confirm('別の共有リンクに切りかえますか？ この端末の記録も、新しい共有先に加わります。') : n && ask && !confirm('この端末の記録も、共有先に加わります。よろしいですか？')) return;
    st = { k, rev: 0, base: null }; keep(); await run(); if (!error) toast('記録を共有しました'); render();
  }
  function stop() {
    if (!confirm('この端末での共有をやめますか？ 記録はこの端末に残り、ほかの端末とは別になります。')) return;
    st = { off: st.k }; error = ''; keep(); render();
  }
  async function send() {
    const url = link();
    if (navigator.share) { try { await navigator.share({ title: '営業記録', url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    navigator.clipboard.writeText(url).then(() => toast('リンクをコピーしました'), () => prompt('このリンクをコピーしてください', url));
  }
  function box() {
    if (DEMO) return '';
    const when = st.at ? new Date(st.at) : null;
    return `<section><h2>端末間の共有</h2>${st.k
      ? `<p class="sub">${error ? esc(error) : when ? `共有中　最終 ${when.getMonth() + 1}/${when.getDate()} ${hm(when)}` : '共有中'}</p><div class="stack" style="margin-top:12px"><button class="btn main wide" data-act="synclink">共有リンクを送る</button><button class="btn wide" data-act="syncnow">今すぐ合わせる</button><button class="btn wide" data-act="syncstop">この端末での共有をやめる</button></div><p class="sub" style="margin-top:8px">このリンクを知る人は、全記録の閲覧と編集ができます。</p>`
      : `<p class="sub">専用リンクを開いた端末どうしで、同じ記録を使えます。記録は暗号化して預けます。</p><div class="stack" style="margin-top:12px"><button class="btn main wide" data-act="syncstart">共有を始める</button></div>
      <form data-form="syncjoin"><label class="field"><span>受け取った共有リンク</span><input name="url" autocomplete="off" autocapitalize="off" placeholder="ここに貼り付け"></label><div class="stack" style="margin-top:12px"><button class="btn wide">この端末を加える</button></div></form>`}</section>`;
  }
  function boot() {
    if (DEMO) return;
    const k = parse(location.hash);
    if (k && k !== st.k && k !== st.off) join(k, true); else run();
    addEventListener('online', run); document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
    addEventListener('hashchange', () => { const n = parse(location.hash); if (n && n !== st.k) join(n, true); });
    setInterval(() => { if (!document.hidden) run(); }, 30000);
  }
  return { box, boot, later, run, start, stop, send, join: t => join(parse(t), true), on: () => !!st.k, merge };
})();
Sync.boot();
