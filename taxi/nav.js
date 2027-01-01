'use strict';
/* 案内はすぐ始めず、行き先とルートが見える画面で止める（dir_action を付けない）。「開始」は地図側で押す */
/* 乗車中に行き先を入れて、Googleマップのナビへ渡す。
   Maps URLs を開くだけなので、鍵も料金もかからない。行き先は記録には入れず、この画面の間だけ覚える */
const Nav = (() => {
  const K = 'taxi-nav', OFTEN = [['京都駅八条口', '京都駅八条口'], ['京都駅烏丸口', '京都駅烏丸口'], ['祇園', '祇園 京都市東山区'], ['四条河原町', '四条河原町 京都市'], ['金閣寺', '金閣寺 京都市北区'], ['嵐山', '渡月橋 京都市']];
  const PIN = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 21s6.5-6.2 6.5-11.2a6.5 6.5 0 0 0-13 0C5.5 14.8 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="9.8" r="2.2" fill="currentColor"/></svg>';
  let st = {}, talk = null;   // { id: 乗車, draft: 入力中, to: 開いた行き先, q: 渡した言葉 }
  try { st = JSON.parse(sessionStorage.getItem(K)) || {}; } catch { /* 空で始める */ }
  const keep = () => { try { sessionStorage.setItem(K, JSON.stringify(st)); } catch { /* 覚えなくても使える */ } };
  /* 「大宮駅」で埼玉が出ないよう、地域のない行き先には京都を添える。ほかの地域の名前には添えない（「大阪駅 京都」は京都駅になる） */
  const FAR = /京都|大阪|梅田|難波|なんば|天王寺|神戸|三宮|奈良|滋賀|大津|草津|兵庫|和歌山|三重|名古屋|東京|高槻|枚方|空港|.{2}[県市](?!役所|立|場)/;
  const near = q => FAR.test(q) ? q : `${q} 京都`;
  const url = q => q ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(near(q))}&travelmode=driving` : 'https://www.google.com/maps/@?api=1&map_action=map';
  const go = (q, name, cls, text) => `<a class="${cls}" href="${esc(url(q))}" data-nav="${esc(name)}" data-q="${esc(q)}">${text}</a>`;
  /* iPhone のショートカット「行き先」が、聞き取りと地図を開くところまで行う。話した文字はここには戻らない。
     入れていない端末では動かないので、設定で選んだ端末だけ使う（共有しない）。プログラムから開くと止められるので、指で直接押すリンクにする */
  const CUT = 'shortcuts://run-shortcut?name=' + encodeURIComponent('行き先');
  const CKEY = DEMO ? 'taxi-cut-demo' : 'taxi-cut';
  const cutOn = () => { try { return iOS && (localStorage.getItem(CKEY) ?? (DEMO ? '1' : '')) === '1'; } catch { return false; } };
  const setting = () => !iOS ? '' : `<section><h2>行き先の音声入力</h2><p class="sub">ショートカットは、話すとすぐに地図が開く。先に「行き先」のショートカットを追加した端末だけで使用。</p><fieldset class="seg" style="margin-top:8px">${[['', 'キーボード'], ['1', 'ショートカット']].map(([v, t]) => `<label><input type="radio" name="cut" data-cut="${v}" ${cutOn() === !!v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset></section>`;
  function box(r) {
    if (st.id !== r.id) { stop(); st = { id: r.id, draft: '' }; keep(); }
    if (st.to != null) return `<div class="nav"><h2>行き先</h2><p>${st.to ? `<b>${esc(st.to)}</b>` : 'Googleマップで指定'}</p><p class="sub">到着したら、上の「降車」を押す</p>
      <p>${go(st.q, st.to, 'link', '地図をもう一度開く')}　<button type="button" class="link" data-navedit>行き先を変更</button></p></div>`;
    return `<div class="nav"><h2>行き先 <span class="sub">任意</span></h2>
      <div class="navin"><input id="navto" value="${esc(st.draft)}" placeholder="例 京都駅" aria-label="行き先" autocomplete="off" enterkeyhint="done">${cutOn() ? `<a class="btn" href="${CUT}" data-navcut aria-label="行き先を声で入力">${MIC}</a>` : `<button type="button" class="btn" data-navtalk aria-label="行き先を声で入力" aria-pressed="${!!talk}">${MIC}</button>`}${NEW ? go(st.draft, st.draft, 'btn main', '地図') : ''}</div>
      <p class="sub" id="navmsg"></p>
      ${NEW ? `<div class="spots slim">${OFTEN.map(([n, q]) => go(q, n, 'spot', n)).join('')}</div></div>` : `${go(st.draft, st.draft, 'btn main wide', '地図で確認')}
      <div class="spots">${OFTEN.map(([n, q]) => go(q, n, 'spot', PIN + n)).join('')}</div>
      <p class="sub">行き先を確かめて、地図の「開始」を押す</p></div>`}`;
  }
  function sync() {
    const i = $('#navto'), a = $('.nav a.main'); if (!i || !a) return;
    st.draft = i.value.trim(); a.href = url(st.draft); a.dataset.nav = a.dataset.q = st.draft; keep();
  }
  const stop = () => { const t = talk; talk = null; if (t) t.drop(); };
  const say = t => { const m = $('#navmsg'), b = $('[data-navtalk]'); if (m) m.textContent = t; if (b) b.setAttribute('aria-pressed', String(!!talk)); };
  function listen() {
    if (talk) return talk.stop();
    $('#navto').value = ''; sync();      // 前に入れた行き先は、話し始めるときに消す
    if (!canHear()) { $('#navto').focus(); micBar.show($('#navto')); return say(KEYMIC); }
    talk = hear(t => { const x = $('#navto'); if (x) { x.value = t; sync(); } }, say, t => { talk = null; say(t); });
    $('[data-navtalk]').setAttribute('aria-pressed', 'true');
  }
  addEventListener('input', e => { if (e.target.id === 'navto') sync(); });
  addEventListener('change', e => { if ('cut' in e.target.dataset) try { localStorage.setItem(CKEY, e.target.dataset.cut); } catch { /* 保存できない端末ではキーボードのまま */ } });
  addEventListener('keydown', e => { if (e.target.id === 'navto' && e.key === 'Enter') e.target.blur(); });
  addEventListener('click', e => {
    const a = e.target.closest('a[data-nav]'), b = e.target.closest('button');
    if (a) { stop(); Object.assign(st, { to: a.dataset.nav, q: a.dataset.q }); keep(); setTimeout(() => { render(); scrollTo(0, 0); }, 600); }   // リンクが開いてから画面を切り替える
    else if (e.target.closest('[data-navcut]')) {
      $('#navto').value = ''; sync(); say('ショートカットを開いています');
      setTimeout(() => say(document.hidden ? '' : '開かないときは、入力欄を押してキーボードのマイクで話す'), 3000);
    }
    else if (b && b.dataset.act === 'press') stop();
    else if (b && 'navtalk' in b.dataset) listen();
    else if (b && 'navedit' in b.dataset) { st.draft = st.to || ''; delete st.to; delete st.q; keep(); render(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && st.to != null && !sheet.open && openRide()) scrollTo(0, 0); });
  return { box, setting };
})();
