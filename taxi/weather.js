'use strict';
/* 京都市の天気（Open-Meteo.com、CC BY 4.0、鍵不要）。送るのは固定の座標と日付の範囲だけ。
   入力した記録とは別の場所に置き、いつでも取り直せる。雨は営業の多い 5〜17時の降水で決める。 */
const Wx = (() => {
  const K = 'taxi-kiroku-wx', Q = 'latitude=35.0116&longitude=135.7681&timezone=Asia%2FTokyo&daily=temperature_2m_max,temperature_2m_min,sunshine_duration,daylight_duration,snowfall_sum&hourly=precipitation';
  let w = { d: {}, at: 0, old: '' }, busy = false, tried = 0;
  try { const o = JSON.parse(localStorage.getItem(K)); if (o && o.d) w = o; } catch { /* 取り直す */ }
  function take(j) {
    const rain = {}, h = j.hourly, d = j.daily;
    h.time.forEach((t, i) => { const n = +t.slice(11, 13); if (n > 5 && n <= 17 && h.precipitation[i] != null) rain[t.slice(0, 10)] = (rain[t.slice(0, 10)] || 0) + h.precipitation[i]; });
    d.time.forEach((k, i) => {
      const hi = d.temperature_2m_max[i], lo = d.temperature_2m_min[i]; if (hi == null || lo == null || rain[k] == null) return;
      w.d[k] = [d.snowfall_sum[i] >= 1 ? '雪' : rain[k] >= 1 ? '雨' : d.sunshine_duration[i] / d.daylight_duration[i] >= .5 ? '晴れ' : 'くもり', Math.round(hi), Math.round(lo)];
    });
  }
  const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(20000), referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(r.status); return r.json(); };
  async function load() {
    const t = ymd(new Date()), first = Object.keys(S.days).sort()[0] || t, from = first < addDays(t, -1100) ? addDays(t, -1100) : first, edge = addDays(t, -90);
    const recent = Date.now() - w.at > 3 * 3600e3 || !w.d[t], past = from < edge && (!w.old || from < w.old);
    if (busy || !navigator.onLine || !(recent || past) || Date.now() - tried < 60000) return;
    busy = true; tried = Date.now();
    try {
      if (past) { take(await get(`https://archive-api.open-meteo.com/v1/archive?${Q}&start_date=${from}&end_date=${edge}`)); w.old = from; }
      if (recent) { take(await get(`https://api.open-meteo.com/v1/forecast?${Q}&past_days=92&forecast_days=2`)); w.at = Date.now(); }
      localStorage.setItem(K, JSON.stringify(w));
      if (!sheet.open && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { const y = scrollY; render(); scrollTo(0, y); }
    } catch { /* 次の機会にもう一度 */ } finally { busy = false; }
  }
  const of = k => w.d[k], text = k => w.d[k] ? `${w.d[k][0]} ${w.d[k][1]}°` : '', full = k => w.d[k] ? `${w.d[k][0]} ${w.d[k][1]}°／${w.d[k][2]}°` : '';
  function now(k) { const n = addDays(k, 1); return w.d[k] ? `<p class="wx">京都 <b>${full(k)}</b>${w.d[n] ? `　明日 ${full(n)}` : ''}</p>` : ''; }
  /* 直近1年の出勤日を、天気と最高気温で分けた日平均 */
  function stats() {
    const t = today(), ks = Object.keys(S.days).filter(k => k > addDays(t, -366) && (k < t || (k === t && day(t).end)) && day(k).kind === 'work' && salesOf(k) != null && w.d[k]);
    const rows = (names, f) => names.map(n => { const a = ks.filter(k => f(w.d[k]) === n); return [n, a.length ? a.reduce((q, k) => q + salesOf(k), 0) / a.length : 0, `${a.length}日`]; }).filter(r => r[1]);
    return { sky: rows(['晴れ', 'くもり', '雨', '雪'], v => v[0]), temp: rows(['10°未満', '10°台', '20°台', '30°以上'], v => v[1] < 10 ? '10°未満' : v[1] < 20 ? '10°台' : v[1] < 30 ? '20°台' : '30°以上') };
  }
  function box() {
    const s = stats(); if (!s.sky.length) return '';
    return `<section class="panel"><h2>天気別 日平均</h2><p class="sub">直近1年の出勤日</p>${hbars(s.sky, v => yen(v) + '円')}<h3>最高気温別</h3>${hbars(s.temp, v => yen(v) + '円')}<p class="sub" style="margin-top:8px">曜日や季節の影響も含みます。日数が少ない区分は参考程度に。</p></section>`;
  }
  const ask = () => { const s = stats(), f = a => a.map(r => `${r[0]} ${Math.round(r[1])}円(${r[2]})`).join(' '); return s.sky.length ? `天気別の日平均(直近1年)\n${f(s.sky)}\n最高気温別 ${f(s.temp)}\n` : ''; };
  return { load, of, text, full, now, box, ask, sky: () => stats().sky };
})();
