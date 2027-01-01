/* 実家の帖：新しい版が出ていたら、自動で読み直す。
   ・ひらいたとき、画面に戻ってきたとき、ひらいたままなら10分ごとに確かめる
   ・使っている途中では読み直さない（ひらいてから まだ触っていないか、3分さわっていないときだけ） */
'use strict';
(() => {
  const NOW = +(document.currentScript.src.match(/[?&]v=(\d+)/) || [])[1] || 0, IDLE = 180000, TRIED = 'jikka-upd', VIEW = 'jikka-upd-view';
  let next = 0, last = 0, asked = 0, busy = false;
  const keep = { get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); return true; } catch { return false; } }, del: (k) => { try { sessionStorage.removeItem(k); } catch { /* 使えない */ } } };
  ['pointerdown', 'keydown', 'input', 'wheel', 'touchmove'].forEach((n) => addEventListener(n, () => { last = Date.now(); }, { capture: true, passive: true }));
  const free = () => !document.hidden && navigator.onLine && (!last || Date.now() - last > IDLE)
    && $('#sheet').hidden && $('#login').hidden && !Tour.box?.isConnected && !saving && !R.busy && !G.busy && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  async function go() {
    if (next <= NOW || !free()) return;
    // 読み直しても古いままだったときに くり返さない（10分あける）
    const [v, t] = (keep.get(TRIED) || '').split('@'); if (+v === next && Date.now() - t < 600000) return;
    if (!keep.set(TRIED, `${next}@${Date.now()}`)) return;
    keep.set(VIEW, S.view);
    await fetch(location.pathname + location.search, { cache: 'reload' }).catch(() => {});   // 端末に残っている古い画面を 新しいものに入れかえてから
    if (free()) Update.reload(); else keep.del(TRIED);
  }
  async function check(force) {
    if (busy || document.hidden || !navigator.onLine || (!force && Date.now() - asked < 60000)) return;
    busy = true; asked = Date.now();
    try {
      const r = await fetch(`${location.pathname}?fresh=${Date.now()}`, { cache: 'no-store' });
      if (r.ok) next = Math.max(next, +((await r.text()).match(/update\.js\?v=(\d+)/) || [])[1] || 0);
    } catch { /* 電波がないときは また今度 */ } finally { busy = false; }
    await go();
  }
  window.Update = { check, go, reload: () => location.reload(), state: () => ({ NOW, next, last }), idle: (t) => { last = t; } };
  const view = keep.get(VIEW); if (view) { keep.del(VIEW); if (view !== 'list' && $('#view-' + view)) setView(view); }   // 読み直す前に見ていた画面に戻す
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  addEventListener('pageshow', (e) => { if (e.persisted) check(); });
  setInterval(() => check(), 600000); setInterval(go, 30000);
  check(true);
})();
