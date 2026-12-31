/* 実家の帖：使い方ガイド。いつもの画面の上で、説明する所だけを照らす */
'use strict';

// v：ひらく画面 el：照らす所（いくつかあれば まとめて囲む） 先に見つかった組を使う
const STEPS = [
  { v: 'list', el: ['#filter'], t: 'お店のリスト', x: '「行きたい」「行った」「お客様向け」に分かれています。押すと切りかわります。' },
  { v: 'list', el: ['#ride', '#today'], t: 'しぼりこむ', x: '自転車や車で近い順に並べたり、今日営業しているお店だけにしたりできます。' },
  { v: 'list', el: ['#addBtn .plus'], w: ['plus', '下のまん中の「＋」'], t: 'お店を足す', x: '店名で探すほか、食べログやGoogleマップのリンク、撮った写真からも足せます。' },
  { v: 'recs', el: ['#view-recs .rec .into'], or: ['.tab[data-view="recs"]'], t: 'おすすめから足す', x: 'おすすめのお店が届きます。気に入ったら、入れたいリストの＋を押します。両方に入れてもかまいません。' },
  { v: 'guide', el: ['#gA'], or: ['.tab[data-view="guide"]'], t: 'お客様に聞かれたら', x: 'お客様の行き先と、食べたいものを選ぶと、その近くのお店が2軒ずつ出ます。「地図を渡す」のQRは、お客様のスマホで読めます。' },
  { v: 'guide', el: ['#gL'], or: ['.tab[data-view="guide"]'], t: '外国のお客様には', x: 'ここを押すと、英語・中国語・韓国語を選べます。料理の説明が、そのことばで出ます。' },
  { v: 'list', el: ['#setBtn'], w: ['settings', '右上の歯車'], t: '使い方をもう一度見る', x: 'この歯車を押すと、いつでも見られます。好みを教える所もここにあります。' },
];
const Tour = {
  i: 0, box: null, timer: null, back: null,
  start() {
    closeSheet(); this.stop(); $('#toast').hidden = true;
    const d = document.createElement('div'); d.className = 'coach'; this.box = d; this.at = '';
    d.innerHTML = '<div class="hole"></div><div class="tabmark" id="coM"></div><div class="bub" role="dialog" aria-modal="true" aria-labelledby="coT" aria-describedby="coX"><i class="tip"></i><p class="where" id="coW"></p><h3 id="coT"></h3><p id="coX"></p><div class="coach-b"><button class="btn ghost sm" id="coS">とじる</button><span id="coN"></span><button class="btn line sm" id="coB">もどる</button><button class="btn primary sm" id="coG"></button></div></div>';
    document.body.append(d); $('#app').inert = true;
    $('#coS', d).onclick = () => this.stop(true); $('#coB', d).onclick = () => this.go(this.i - 1); $('#coG', d).onclick = () => this.go(this.i + 1);
    d.onclick = (e) => { const r = $('.hole', d).getBoundingClientRect(); if (e.target === d && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) this.go(this.i + 1); };   // 照らした所を押しても 次へ
    this.key = (e) => { if (e.key === 'Escape') this.stop(true); }; document.addEventListener('keydown', this.key);
    this.timer = setInterval(() => this.place(), 200); this.go(0);
  },
  go(i) {
    if (i < 0) return; if (i >= STEPS.length) return this.stop(true);
    this.i = i; const s = STEPS[i], d = this.box;
    if (s.v === 'guide') { G.genre = null; G.lang = ''; G.abroad = false; }
    setView(s.v); $('#view-' + s.v).scrollTop = 0;
    // どの画面の説明か：吹き出しの上に書き、下のタブも一緒に光らせる
    const tab = $(`.tab[data-view="${s.v}"]`), w = s.w || [tab.querySelector('i').className.replace(/^.*ti-/, ''), `下の「${tab.querySelector('span').textContent}」タブ`];
    $('#coW', d).innerHTML = `<i class="ti ti-${w[0]}"></i>${w[1]}`; $('#coM', d).innerHTML = `${tab.querySelector('i').outerHTML}<span>${tab.querySelector('span').textContent}</span>`; $('#coM', d).hidden = !!s.w;
    $('#coT', d).textContent = s.t; $('#coX', d).textContent = s.x; $('#coN', d).textContent = `${i + 1} / ${STEPS.length}`;
    $('#coB', d).hidden = !i; $('#coG', d).textContent = i === STEPS.length - 1 ? 'はじめる' : 'つぎへ';
    const el = this.find()[0]; if (el?.closest('.view')) el.scrollIntoView({ block: 'center' });
    this.place(); $('#coG', d).focus({ preventScroll: true });
  },
  find() {
    const s = STEPS[this.i], get = (a) => (a || []).map((q) => $(q)).filter((e) => e && e.getClientRects().length), a = get(s.el);
    return a.length ? a : get(s.or);
  },
  place() {
    const d = this.box, els = this.find(); if (!d) return;
    const bar = $('#tabs').getBoundingClientRect(), tb = $(`.tab[data-view="${STEPS[this.i].v}"]`).getBoundingClientRect(), h = $('.hole', d), b = $('.bub', d), W = innerWidth, H = innerHeight, m = 6, end = bar.top - 10;   // 吹き出しで 下のタブをかくさない
    $('#coM', d).style.cssText = `left:${tb.left + tb.width / 2 - 36}px;top:${bar.top + bar.height / 2 - 30}px`;
    if (!els.length) { this.at = ''; h.style.cssText = `left:${W / 2}px;top:0;width:0;height:0`; b.style.top = '30%'; return; }
    const rs = els.map((e) => e.getBoundingClientRect()), L = Math.max(4, Math.min(...rs.map((r) => r.left)) - m), R = Math.min(W - 4, Math.max(...rs.map((r) => r.right)) + m), T = Math.max(4, Math.min(...rs.map((r) => r.top)) - m), B = Math.min(H - 4, Math.max(...rs.map((r) => r.bottom)) + m);
    const at = `left:${L}px;top:${T}px;width:${R - L}px;height:${B - T}px`; if (this.at !== at) h.style.cssText = this.at = at;
    const bh = b.offsetHeight, below = B + 14 + bh <= end || T - 14 - bh < 8, bw = b.offsetWidth, x = Math.max(12, Math.min(W - 12 - bw, (L + R) / 2 - bw / 2));
    b.style.left = x + 'px'; b.style.top = Math.max(8, Math.min(end - bh, below ? B + 14 : T - 14 - bh)) + 'px'; b.classList.toggle('up', !below);
    $('.tip', b).style.left = Math.max(18, Math.min(bw - 34, (L + R) / 2 - x - 8)) + 'px';
  },
  stop(done) {
    clearInterval(this.timer); document.removeEventListener('keydown', this.key); this.box?.remove(); this.box = null; $('#app').inert = false;
    if (done) { setView('list'); $('#view-list').scrollTop = 0; }
  },
};
