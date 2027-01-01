'use strict';
/* 音声入力（試作・試用画面だけ）。数秒だけ録音し、Gemini で文字にする（Supabase の taxi-voice を通す）。
   iPhone 内蔵の聞き取りは2回目から止まるので使わない。録音は端末にもサーバーにも残さない */
const Rec = (() => {
  const cfg = window.TAXI_CONFIG || {}, AC = window.AudioContext || window.webkitAudioContext;
  const can = () => !!(cfg.supabaseUrl && window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.OfflineAudioContext);
  /* 端末ごとに違う録音の形式を、16kHz・モノラルの WAV にそろえる */
  async function wav(blob) {
    const src = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await blob.arrayBuffer()), x = src.getChannelData(0), v = new DataView(new ArrayBuffer(44 + x.length * 2));
    const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, x.length * 2, true);
    for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
    return new Promise((ok, ng) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.onerror = ng; f.readAsDataURL(new Blob([v])); });
  }
  async function ask(mode, blob, signal) {
    const audio = await limit(wav(blob), 4000), t = setTimeout(() => signal.cut(), 20000);
    try {
      const r = await fetch(`${cfg.supabaseUrl}/functions/v1/taxi-voice`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseKey }, body: JSON.stringify({ mode, audio }), signal: signal.signal });
      if (!r.ok) throw new Error(r.status === 404 || r.status === 401 ? 'setup' : r.status === 429 ? 'limit' : 'busy');
      return String((await r.json()).text || '');
    } finally { clearTimeout(t); }
  }
  /* iPhone では、ほかのアプリ（地図）へ切り替えて戻ると、次の録音に音が入らない。画面を開き直して準備し直す。
     録音を使ったあとに切り替えたときは戻った時点で、使う前だったときは音が入らないと分かった時点で行う。位置の取得中と入力中は待つ */
  const SAY = 'taxi-mic-say'; let used = false, away = false, live = false, redo = 0, word = '';
  try { word = sessionStorage.getItem(SAY) || ''; sessionStorage.removeItem(SAY); } catch { /* 知らせを省く */ }
  function renew(say) {
    if (redo) return;
    const go = () => {
      if (live || Date.now() < posTill || sheet.open || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
      clearInterval(redo); try { if (say) sessionStorage.setItem(SAY, say); } catch { /* 知らせを省く */ } location.reload();
    };
    redo = setInterval(go, 300); go();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) away = true; else if (away && used && byRec() && iOS()) renew(''); });
  const limit = (p, ms) => Promise.race([p, new Promise((_, ng) => setTimeout(() => ng(new Error('hang')), ms))]);
  /* hear() と同じ約束。onDone は終わりに1回だけ */
  function start(mode, onText, onSay, onDone) {
    const ctl = new AbortController(), signal = { signal: ctl.signal, cut: () => ctl.abort() }, memo = mode === 'memo';
    let over = false, quiet = false, stream, mr, ctx, tick, t;
    const release = () => { clearInterval(tick); clearTimeout(t); if (stream) stream.getTracks().forEach(x => x.stop()); if (ctx) { ctx.close().catch(() => {}); ctx = null; } };
    const finish = m => { if (over) return; over = true; live = false; release(); if (!quiet) onDone(m); };
    /* 切り替えたあとに音が入らなかったとき。code は原因を知るための印 */
    const dead = code => {
      if (over || !away || !iOS()) return false;
      if (memo) { finish(`マイクに音が入りません（${code}）。${KEYMIC}`); return true; }
      finish('マイクを準備し直しています'); renew(`マイクを準備し直しました。もう一度押してください（${code}）`); return true;
    };
    const end = () => { if (!mr) finish(''); else if (mr.state !== 'inactive') mr.stop(); };
    /* 話し終えて少し黙ったら自分で止める。音量が測れない端末では、時間切れか、もう一度押して止める */
    function watch() {
      if (!ctx) return; const an = ctx.createAnalyser(), buf = new Float32Array(an.fftSize = 1024); let zero = 0, peak = 0, last = 0, n = 0;
      ctx.createMediaStreamSource(stream).connect(an);
      tick = setInterval(() => {
        if (!ctx || ctx.state !== 'running' || ++n < 4) return;   // 出だしの雑音は見ない
        an.getFloatTimeDomainData(buf); const v = Math.sqrt(buf.reduce((s, x) => s + x * x, 0) / buf.length);
        zero = v ? 0 : zero + 1; if (zero > 15 && dead('無音')) return;
        peak = Math.max(peak * .98, v);   // 走行音があっても、話し声の大きさとの差で見る
        if (v > Math.max(.015, peak * .35)) last = Date.now(); else if (last && Date.now() - last > (memo ? 2500 : 1300)) end();
      }, 100);
    }
    try { ctx = new AC(); ctx.resume().catch(() => {}); } catch { ctx = null; }
    onSay('マイクを準備中'); used = live = true; word = '';
    t = setTimeout(() => dead('応答なし') || finish('マイクを使えませんでした'), 15000);
    if (away) setTimeout(() => { if (!stream) dead('応答なし'); }, 8000);
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(s => {
      stream = s; if (over) return release(); clearTimeout(t);
      const parts = []; mr = new MediaRecorder(s);
      mr.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
      mr.onstop = async () => {
        const type = mr.mimeType; release(); if (over) return; onSay('文字にしています');
        try { const text = await ask(mode, new Blob(parts, { type }), signal); if (over) return; if (!text && dead('聞き取りなし')) return; if (text) onText(text); finish(text ? '' : '聞き取れませんでした。もう一度押してください'); }
        catch (e) { if (/hang|decod/i.test(`${e.name} ${e.message}`) && dead('変換')) return; finish({ setup: '音声入力の登録がまだ済んでいません', limit: '本日の音声入力の上限に達しました' }[e.message] || (navigator.onLine ? '文字にできませんでした。もう一度押してください' : '圏外のため、文字で入力してください')); }
      };
      mr.start(); onSay(memo ? '録音中。話し終えたらもう一度押す' : '録音中。行き先を話してください');
      t = setTimeout(end, memo ? 30000 : 8000); try { watch(); } catch { /* 時間切れか、もう一度押して止める */ }
    }).catch(e => (!e || e.name !== 'NotAllowedError') && dead('開始') || finish(e && e.name === 'NotAllowedError' ? 'マイクが許可されていません。端末の設定で許可してください' : 'マイクを使えませんでした'));
    return { stop: end, drop() { quiet = true; ctl.abort(); if (mr && mr.state !== 'inactive') { mr.onstop = null; mr.stop(); } finish(''); } };
  }
  return { can, start, word: () => word };
})();
