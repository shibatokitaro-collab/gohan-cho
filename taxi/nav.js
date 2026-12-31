'use strict';
/* 案内はすぐ始めず、行き先とルートが見える画面で止める（dir_action を付けない）。「開始」は地図側で押す */
/* 試作：乗車中に行き先を入れて、Googleマップのナビへ渡す。試用画面（?demo=1）だけに出す。
   Maps URLs を開くだけなので、鍵も料金もかからない。行き先は記録には入れず、この画面の間だけ覚える */
const Nav = (() => {
  const K = 'taxi-nav', OFTEN = [['京都駅', '京都駅'], ['金閣寺', '金閣寺 京都市北区'], ['嵐山', '渡月橋 京都市'], ['清水寺', '清水寺 京都市東山区']];
  const PIN = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 21s6.5-6.2 6.5-11.2a6.5 6.5 0 0 0-13 0C5.5 14.8 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="9.8" r="2.2" fill="currentColor"/></svg>';
  let st = {}, talk = null;   // { id: 乗車, draft: 入力中, to: 開いた行き先, q: 渡した言葉 }
  try { st = JSON.parse(sessionStorage.getItem(K)) || {}; } catch { /* 空で始める */ }
  const keep = () => { try { sessionStorage.setItem(K, JSON.stringify(st)); } catch { /* 覚えなくても使える */ } };
  const url = q => q ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}&travelmode=driving` : 'https://www.google.com/maps/@?api=1&map_action=map';
  const go = (q, name, cls, text) => `<a class="${cls}" href="${esc(url(q))}" data-nav="${esc(name)}" data-q="${esc(q)}">${text}</a>`;
  function box(r) {
    if (!DEMO) return '';
    if (st.id !== r.id) { st = { id: r.id, draft: '' }; keep(); }
    if (st.to != null) return `<div class="nav"><h2>行き先</h2><p>${st.to ? `<b>${esc(st.to)}</b>` : 'Googleマップで指定'}</p><p class="sub">到着したら、上の「降車」を押す</p>
      <p>${go(st.q, st.to, 'link', '地図をもう一度開く')}　<button type="button" class="link" data-navedit>行き先を変更</button></p></div>`;
    return `<div class="nav"><h2>行き先 <span class="sub">任意</span></h2>
      <div class="navin"><input id="navto" value="${esc(st.draft)}" placeholder="例 京都駅" aria-label="行き先" autocomplete="off" enterkeyhint="done"><button type="button" class="btn" data-navtalk aria-label="行き先を声で入力" aria-pressed="false">${MIC}</button></div>
      <p class="sub" id="navmsg"></p>
      ${go(st.draft, st.draft, 'btn main wide', '地図で確認')}
      <div class="spots">${OFTEN.map(([n, q]) => go(q, n, 'spot', PIN + n)).join('')}</div>
      <p class="sub">行き先を確かめて、地図の「開始」を押す</p></div>`;
  }
  function sync() {
    const i = $('#navto'), a = $('.nav a.main'); if (!i || !a) return;
    st.draft = i.value.trim(); a.href = url(st.draft); a.dataset.nav = a.dataset.q = st.draft; keep();
  }
  const stop = () => { const t = talk; talk = null; if (t) try { t.stop(); } catch { /* もう止まっている */ } };
  function listen(b) {
    if (talk) return stop();
    const msg = t => { const m = $('#navmsg'); if (m) m.textContent = t; }, i = $('#navto');
    if (!Speech) { i.focus(); return msg('キーボードのマイクで音声入力できます'); }
    const s = talk = new Speech(); let bad = ''; s.lang = 'ja-JP'; s.interimResults = true;
    s.onresult = e => { const x = $('#navto'); if (x) { x.value = Array.from(e.results, y => y[0].transcript).join('').trim(); sync(); } };
    s.onerror = e => { bad = e.error === 'aborted' ? '' : e.error === 'not-allowed' ? 'マイクが許可されていません' : '聞き取れませんでした。もう一度押してください'; };
    s.onend = () => { talk = null; b.setAttribute('aria-pressed', 'false'); msg(bad); };
    b.setAttribute('aria-pressed', 'true'); msg('聞き取り中');
    try { s.start(); } catch { s.onend(); }
  }
  addEventListener('input', e => { if (e.target.id === 'navto') sync(); });
  addEventListener('keydown', e => { if (e.target.id === 'navto' && e.key === 'Enter') e.target.blur(); });
  addEventListener('click', e => {
    const a = e.target.closest('a[data-nav]'), b = e.target.closest('button');
    if (a) { stop(); Object.assign(st, { to: a.dataset.nav, q: a.dataset.q }); keep(); setTimeout(() => { render(); scrollTo(0, 0); }, 600); }   // リンクが開いてから画面を切り替える
    else if (b && 'navtalk' in b.dataset) listen(b);
    else if (b && 'navedit' in b.dataset) { st.draft = st.to || ''; delete st.to; delete st.q; keep(); render(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && DEMO && st.to != null && !sheet.open && openRide()) scrollTo(0, 0); });
  return { box };
})();
