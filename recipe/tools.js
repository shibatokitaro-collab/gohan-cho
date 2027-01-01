/* レシピ帖：文から 時間・分量・声の指示 を読み取る道具（画面には触らない） */
'use strict';

const KANJI = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const kanjiNum = (s) => { if (/^\d+$/.test(s)) return Number(s); if (s === '十') return 10; const m = s.match(/^([一二三四五六七八九])?十([一二三四五六七八九])?$/); if (m) return (m[1] ? KANJI[m[1]] : 1) * 10 + (m[2] ? KANJI[m[2]] : 0); return KANJI[s] || 0; };
// 全角の数字と ½ などを そろえる
const VULGAR = { '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4' };
function digits(t) {
  return String(t ?? '').replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/／/g, '/')
    .replace(/(\d)?([½⅓⅔¼¾])/g, (_, a, b) => (a ? a + 'と' : '') + VULGAR[b]);
}

/* ---------- 時間 ---------- */
// 文の中の時間を 秒で全部とり出す。「10〜15分」は短いほう、「3分の1」「十分に」「2人分」は時間とみなさない
// voice = true のときだけ「三分」のような漢字の数字も読む（レシピの文では「十分に」と紛らわしい）
function durations(text, voice = false) {
  let s = digits(text).replace(/\s+/g, '');
  if (voice) s = s.replace(/[一二三四五六七八九十]+(?=時間|分|秒)/g, (m) => kanjiNum(m) || m);
  s = s.replace(/\d+分の\d+/g, '')
    .replace(/(\d+(?:\.\d+)?)[~〜～\-−–](\d+(?:\.\d+)?)(?=時間|分|秒)/g, '$1')
    .replace(/(\d+)[、,・](\d+)(?=時間|分|秒)/g, (m, a, b) => (Number(b) === Number(a) + 1 ? a : m))
    .replace(/(時間半?|分半?|秒)[~〜～\-−–](?:\d+時間)?(?:\d+分)?(?:\d+秒)?半?/g, '$1');
  const out = [];
  for (const m of s.matchAll(/(?:(\d+(?:\.\d+)?)時間(半)?)?(?:(\d+(?:\.\d+)?)分(半)?(?!量|割|目))?(?:(\d+)秒)?/g)) {
    if (!m[0]) continue;
    const sec = Math.round((Number(m[1] || 0) + (m[2] ? 0.5 : 0)) * 3600 + (Number(m[3] || 0) + (m[4] ? 0.5 : 0)) * 60 + Number(m[5] || 0));
    if (sec > 0 && sec <= 86400 && !out.includes(sec)) out.push(sec);
  }
  return out;
}
function durLabel(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return `${h ? h + '時間' : ''}${m ? m + '分' : ''}${s ? s + '秒' : ''}` || '0秒';
}
function clock(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/* ---------- 分量 ---------- */
const servingsOf = (t) => { const m = digits(t).match(/(\d+(?:\.\d+)?)\s*(?:[~〜～\-−–]\s*\d+(?:\.\d+)?\s*)?[人食]/); return m ? Number(m[1]) : 0; };
const servUnit = (t) => (/\d\s*食/.test(digits(t)) ? '食分' : '人分');
// 0.75 → 3/4、1.5 → 1と1/2。計量しやすい きりのいい分数にする
function fracText(n) {
  if (n >= 10) return String(Math.round(n));
  const F = [[0, ''], [1 / 4, '1/4'], [1 / 3, '1/3'], [1 / 2, '1/2'], [2 / 3, '2/3'], [3 / 4, '3/4'], [1, '']];
  if (n < 0.19) return '1/8';
  let w = Math.floor(n + 1e-9); const f = n - w;
  const best = F.reduce((a, b) => (Math.abs(b[0] - f) < Math.abs(a[0] - f) ? b : a));
  if (best[0] === 1) w += 1;
  return best[1] ? (w ? `${w}と${best[1]}` : best[1]) : String(w);
}
const NUM = String.raw`\d+と\d+\/\d+|\d+\/\d+|\d+分の\d+|\d+(?:\.\d+)?`;
const TO = String.raw`(?:\s*[~〜～\-−–]\s*(?:${NUM})\s*)?`;      // 「1〜2枚」の「〜2」
const numVal = (t) => { let m = t.match(/^(\d+)と(\d+)\/(\d+)$/); if (m) return Number(m[1]) + m[2] / m[3]; m = t.match(/^(\d+)\/(\d+)$/); if (m) return m[1] / m[2]; m = t.match(/^(\d+)分の(\d+)$/); return m ? m[2] / m[1] : Number(t); };
const NOT_QTY = new RegExp(`^${TO}(mm|cm|㎜|㎝|ミリ(?!リ)|センチ|[%％]|度|℃|°|W|ワット|分|秒|時間)`, 'i');
const LITER = new RegExp(`^${TO}(kg|キロ|l(?![a-z])|リットル|合)`, 'i');
const GRAM = new RegExp(`^${TO}(g(?![a-z])|ｇ|グラム|ml|ｍｌ|㎖|cc|ミリリットル)`, 'i');
const SHAKE = new RegExp(`^${TO}([ふ振]り|cm|㎝|センチ)`, 'i');
// うしろの単位に合わせて、量りやすい数にまるめる
function qtyText(n, rest) {
  if (LITER.test(rest)) return String(/^[^a-zA-Zキリ]*合/.test(rest) ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100);
  if (GRAM.test(rest)) return String(n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);
  if (SHAKE.test(rest)) return String(Math.max(1, Math.round(n)));
  return fracText(n);
}
const scaleDigits = (t) => digits(t).replace(/(\d),(?=\d{3}(?!\d))/g, '$1');   // 1,500ml → 1500ml
const scalePinch = (s, k) => s.replace(/(ひと|ふた|み)つまみ/g, (m, a) => { const n = Math.round({ ひと: 1, ふた: 2, み: 3 }[a] * k); return n <= 1 ? 'ひとつまみ' : n === 2 ? 'ふたつまみ' : `${n}つまみ`; });
// 材料の分量「大さじ1と1/2」「300g」「1/2個（100g）」の数字だけを k 倍にする。長さ・温度・割合は変えない
function scaleQty(qty, k) {
  if (!qty || !(k > 0) || Math.abs(k - 1) < 1e-9) return qty;
  const s = scaleDigits(qty), tube = /^約?\s*\d+(\.\d+)?\s*(cm|㎝|センチ)\s*(くらい|ぐらい|ほど|程度|分)?$/i.test(s);   // チューブの「5cm」
  return scalePinch(s.replace(new RegExp(NUM, 'g'), (m, at) => {
    const rest = s.slice(at + m.length).trimStart();
    return (!tube && NOT_QTY.test(rest)) || perOne(s, at) ? m : qtyText(numVal(m) * k, rest);
  }), k);
}
// 作り方の文の中の分量だけを k 倍にする。文には 切る幅・時間・「4等分」・「2回に分けて」も出てくるので、分量とわかるものだけ変える
const SPOON = new RegExp(`(大さじ|小さじ|おおさじ|こさじ|カップ)\\s*約?\\s*(?:(?:${NUM})\\s*[~〜～\\-−–]\\s*)?$`);
const COUNT = new RegExp(`^${TO}(g(?![a-z])|ｇ|グラム|kg|キロ|ml|ｍｌ|㎖|cc|ミリリットル|l(?![a-z])|リットル|合(?!わ)|カップ|個|コ(?![ァ-ヶ])|ケ(?![ァ-ヶ])|本|枚(?!おろし)|片|かけ|玉(?!ねぎ|ネギ)|束|袋|缶|丁|株|房|把|粒|切れ|尾|匹|杯|膳|パック|つまみ|[ふ振]り|人前)(?!目)`, 'i');
const TUBE = /(おろし|チューブ)[^\d、。]{0,8}$/;
const EACH = new RegExp(`^${TO}[^\\d、。]{0,6}?(ずつ|あたり|につき)`);
// 「中4個（1個130〜150g）」の かっこの中は1個あたりの重さなので変えない
const perOne = (s, at) => { const i = Math.max(s.lastIndexOf('（', at), s.lastIndexOf('(', at)); return i >= 0 && !/[）)]/.test(s.slice(i, at)) && /^[（(]\s*1\s*(個|本|枚|切れ|片|玉|袋|束|尾|匹)\s*(あたり|につき)?\s*約?\s*\d/.test(s.slice(i)); };
function scaleStep(text, k) {
  if (!text || !(k > 0) || Math.abs(k - 1) < 1e-9) return text;
  const s = scaleDigits(text);
  return scalePinch(s.replace(new RegExp(NUM, 'g'), (m, at) => {
    const pre = s.slice(0, at), rest = s.slice(at + m.length).trimStart();
    if (EACH.test(rest) || perOne(s, at)) return m;
    const tube = TUBE.test(pre) && /^(cm|㎝|センチ)(?![幅角厚長のは])/i.test(rest);
    return SPOON.test(pre) || COUNT.test(rest) || tube ? qtyText(numVal(m) * k, rest) : m;
  }), k);
}

/* ---------- 何人分にするか（表示だけ計算。レシピそのものは変えない） ---------- */
function scaleRecipe(r, n) {
  const base = servingsOf(r.servings);
  if (!base || !(n > 0) || n === base) return r;
  const k = n / base;
  return { ...r, servings: `${n}${servUnit(r.servings)}`, ingredients: (r.ingredients || []).map((i) => ({ ...i, qty: scaleQty(i.qty, k) })), steps: (r.steps || []).map((s) => scaleStep(s, k)) };
}
const clampServ = (n) => Math.max(0.5, Math.min(12, Math.round(n * 2) / 2));
function servButtons(r, n) {
  const u = servUnit(r.servings);
  return `<span class="serv"><button type="button" data-serv="${clampServ(n - 0.5)}" ${n <= 0.5 ? 'disabled' : ''} aria-label="0.5${u}へらす"><i class="ti ti-minus"></i></button><b>${n}${u}</b><button type="button" data-serv="${clampServ(n + 0.5)}" ${n >= 12 ? 'disabled' : ''} aria-label="0.5${u}ふやす"><i class="ti ti-plus"></i></button></span>`;
}
const SERV_NOTE = '作り方の文の分量も計算し直しています。加熱時間と「4等分」などの数は変えていないので、様子を見て調整してください。';
// 人数を変えた文にも 読みがなを効かせる。数字がそろわないときは使わない（ちがう分量を読まないように）
function scaledYomi(map, r, q) {
  if (q === r || !map || !map.size) return map;
  const k = parseFloat(q.servings) / servingsOf(r.servings), nums = (t) => (digits(t).match(/\d+/g) || []).join(), out = new Map(map);
  (r.steps || []).forEach((s, i) => {
    const y = map.get(s); if (!y || q.steps[i] === s) return;
    const z = scaleStep(y, k); if (nums(z) === nums(q.steps[i])) out.set(q.steps[i], z);
  });
  return out;
}

/* ---------- レシピ ⇔ 文章（ChatGPT とのやりとり用） ---------- */
function recipeText(r) {
  return [`料理名：${r.title}`, `何人分：${r.servings || '2人分'}`, r.minutes ? `時間：${r.minutes}分` : '', '材料：',
    ...(r.ingredients || []).map((i) => `・${i.name}｜${i.qty || '適量'}${i.group ? `｜${i.group}` : ''}`),
    '作り方：', ...(r.steps || []).map((s, i) => `${i + 1}. ${s}`), r.tips ? `コツ：${r.tips}` : ''].filter(Boolean).join('\n');
}
// 上の形で書かれた文章を レシピに戻す。料理名・材料・作り方がそろわなければ null（そのときは AI に読んでもらう）
function parseRecipeText(text) {
  let t = digits(String(text ?? '').normalize('NFC')).replace(/\r/g, '');
  const fence = [...t.matchAll(/```[^\n]*\n([\s\S]*?)(?:```|$)/g)].map((m) => m[1]).find((x) => /料理名/.test(x)); if (fence) t = fence;
  const KEY = /^(料理名|何人分|人数|時間|調理時間|材料|作り方|手順|コツ|ポイント|タグ|変えたところ|アレンジ元|合わせる料理)\s*(?:[（(][^）)]*[）)])?\s*(?:[:：]\s*(.*))?$/;
  const NAME = { 人数: '何人分', 調理時間: '時間', 手順: '作り方', ポイント: 'コツ' };
  const got = {}; let cur = null;
  for (const raw of t.split('\n')) {
    if (/^\s*```/.test(raw)) { cur = null; continue; }
    const line = raw.replace(/\*\*|__|`/g, '').replace(/^\s*(?:#+|>)\s*/, '').trim(); if (!line) continue;
    const m = line.match(KEY);
    if (m) { cur = NAME[m[1]] || m[1]; if (cur === '料理名' && got[cur]) break; got[cur] = m[2] ? [m[2].trim()] : []; continue; }
    if (/^[-=―ー─]{3,}$/.test(line)) { cur = null; continue; }
    if (cur) got[cur].push(line);
  }
  const bullet = (s) => s.replace(/^[・\-*•●▪]\s*/, '').trim(), join = (k) => (got[k] || []).map(bullet).join(' ').trim();
  const ingredients = (got['材料'] || []).map((l) => {
    const p = bullet(l).split(/\s*[｜|]\s*/).map((x) => x.trim()).filter((x, i) => x || i > 0);
    if (p.length > 1) return { name: p[0], qty: p[1] || '', group: p[2] || '' };
    const m = bullet(l).match(/^(.+?)(?:\s*[:：…]+\s*|[\s　]+)(\S.*)$/);
    return m ? { name: m[1], qty: m[2], group: '' } : { name: bullet(l), qty: '', group: '' };
  }).filter((i) => i.name && !/^:?-+:?$/.test(i.name));
  const steps = [];
  for (const l of got['作り方'] || []) {
    const n = l.match(/^(?:手順\s*)?(?:\d+\s*[.．、)）:：]|[①-⑳])\s*(.*)$/);
    if (n) steps.push(n[1]); else if (steps.length && !/^[・\-*•]/.test(l)) steps[steps.length - 1] += l; else steps.push(bullet(l));
  }
  const title = join('料理名').replace(/^「(.*)」$/, '$1');
  if (!title || !ingredients.length || !steps.filter(Boolean).length) return null;
  const sec = durations(join('時間'))[0], from = join('アレンジ元').replace(/^「(.*)」$/, '$1'), what = join('変えたところ'), pair = join('合わせる料理').replace(/^「(.*)」$/, '$1');
  const tags = join('タグ').split(/[\s　、,・]+/).map((x) => x.replace(/^#/, '')).filter(Boolean).slice(0, 5);
  return {
    title, servings: join('何人分'), minutes: sec ? Math.max(1, Math.round(sec / 60)) : null, ingredients, steps: steps.filter(Boolean), tips: join('コツ'),
    tags: from ? [...new Set([...tags, 'アレンジ'])] : tags, memo: [from && `「${from}」のアレンジ`, what && `変えたところ：${what}`, pair && `「${pair}」に合わせて`].filter(Boolean).join('\n'),
  };
}

// 1つの答えに いくつかのレシピが入っているとき
function parseRecipeTexts(text) {
  return String(text ?? '').split(/^(?=[^\n]{0,6}料理名\s*[*_]*\s*[:：])/m).map(parseRecipeText).filter(Boolean).slice(0, 6);
}

/* ---------- 声の指示 ---------- */
const plain = (t) => String(t ?? '').normalize('NFKC').toLowerCase().replace(/[\s、。,.!・「」]/g, '')
  .replace(/^(えーっと|えっと|えーと|あのー?|じゃあ|じゃ|では|はい|ねえ|ねぇ|よし|うん)+(?=.)/, '').replace(/つぎ|ネクスト/g, '次').replace(/もどって/g, '戻って');
const STOP_RE = /^(ストップ|すとっぷ|止まって|とまって|止めて|とめて|待って|まって|ちょっと待って|静かに(して)?|しずかに(して)?|もういい|大丈夫)(よ|です|ください|ね)?$/;
const isStop = (t) => STOP_RE.test(plain(t));
// 質問らしいか（質問なら 操作のことばが混じっていても操作にしない）
const ASKING = /[?]|教えて|どう|大丈夫|何|なに|なん|どれ|どの|どこ|いつ|くらい|ぐらい|代わり|代用|かな|っけ|(です|ます|でしょう|だろう|いい|る|た|ない)(か|の)$|いい$/;
const MAYBE_ASK = /ねえ|ねぇ|[かの]$|って$|たら$|ない$|みたい/;
function timerName(s) {
  let n = s.replace(/タイマー?|たいまー/g, '').replace(/(\d+時間半?)?(\d+分半?)?(\d+秒)?/g, '')
    .replace(/セットして|セット|かけて|お願いします|お願い|おねがい|ください|止めて|とめて|消して|けして|やめて|計って|はかって|測って|スタート|開始|全部|ぜんぶ|すべて|キャンセル|ストップ|たったら教えて|経ったら教えて|後に教えて|後に呼んで|して|あと|残り|何分|何秒|[?]/g, '');
  for (let p = ''; p !== n;) { p = n; n = n.replace(/^[をはのでにが用]|[をはのでにが用]$/g, ''); }
  return n.slice(0, 10);
}
// 戻り値：{k:'next'|'back'|'first'|'again'|'ings'|'stop'|'end'|'video'|'videoOff'|'timer'|'timerStop'|'timerLeft'|'ask'} か null
function cookIntent(text) {
  const raw = plain(text); if (!raw) return null;
  if (STOP_RE.test(raw)) return { k: 'stop' };
  const s = raw.replace(/[一二三四五六七八九十]+(?=時間|分|秒)/g, (m) => kanjiNum(m) || m);
  const ask = ASKING.test(s);
  // タイマー
  const d = durations(s, true);
  if (/タイマ|たいまー/.test(s)) {
    if (/あと|残り|のこり/.test(s)) return { k: 'timerLeft', name: timerName(s) };
    if (/止め|とめ|ストップ|消し|けし|やめ|キャンセル/.test(s)) return { k: 'timerStop', all: /全部|ぜんぶ|すべて/.test(s), name: timerName(s) };
    if (d.length) return { k: 'timer', sec: d[0], name: timerName(s) };
    return ask ? { k: 'ask' } : { k: 'timer', sec: 0, name: timerName(s) };
  }
  if (d.length && /計って|はかって|測って|(たったら|経ったら|後に|後で)(教えて|呼んで)/.test(s)) return { k: 'timer', sec: d[0], name: timerName(s) };
  if (/^(あと|残り)(何分|何秒|どのくらい|どれくらい)(ですか)?\??$/.test(s)) return { k: 'timerLeft', name: '' };
  // 動画
  if (/動画|ビデオ|映像/.test(s)) {
    if (/止め|とめ|閉じ|とじ|消し|けし|いらない|もういい|終わ/.test(s)) return { k: 'videoOff' };
    if (!ask || /見せ|みせ|見た|見れ|見られ|流し|再生|出して/.test(s)) return { k: 'video' };
    return { k: 'ask' };
  }
  // 短い決まり文句は「？」がついていても操作
  if (/^次(は|へ|に|の手順は?|の工程は?)?\??$/.test(s)) return { k: 'next' };
  if (/^材料(は|を|って)?(何|なに|なん|全部|教えて|見せて|読んで|言って|お願い)*(だっけ|ですか|ください)?\??$/.test(s)) return { k: 'ings' };
  if (/^(もう[一1いっ]+[回度]|もういっかい|もういちど)(言って|いって|読んで|お願い|教えて)?(ください)?\??$|読んで|なんて(言|い)った|聞こえな|繰り返/.test(s)) return { k: 'again' };
  if (ask) return { k: 'ask' };
  if (/見せて|みせて|見たい$/.test(s)) return { k: 'video' };
  if (/最初(から|に戻|の手順)|はじめから|初めから/.test(s)) return { k: 'first' };
  if (/戻って|戻る$|(ひとつ|一つ|1つ)前|^前(へ|に)?$|前の(手順|工程|ステップ)/.test(s)) return { k: 'back' };
  if (/次(へ|お願い|おねがい|の手順|の工程|のステップ|に?(行|いっ|いこ|進|すす))|次$|進んで|進めて|^(オッケー|おっけー|ok|できた|できました|終わった|終わりました)/.test(s)) return { k: 'next' };
  if (/^(終わり|おわり|閉じて|やめる)/.test(s)) return { k: 'end' };
  return s.length >= 4 && MAYBE_ASK.test(s) ? { k: 'ask' } : null;
}

/* ---------- 家にあるか ---------- */
// カタカナ→ひらがな、かっこ書き・空白をとる
const toHira = (s) => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const SYN = [[/たまご|玉子|鶏卵/g, '卵'], [/ぶたにく|豚肉/g, '豚'], [/とりにく|鶏肉/g, '鶏'], [/ぎゅうにく|牛肉/g, '牛'], [/にんにく|ガーリック/g, 'にんにく'], [/しょうが|生姜|ジンジャー/g, 'しょうが'],
  // 漢字とひらがな（カタカナは先に ひらがなになっている）。「鮭」は「さけ（酒）」とまぎれるので ひらがなにしない
  [/茄子|なすび/g, 'なす'], [/人参/g, 'にんじん'], [/葱/g, 'ねぎ'], [/たまねぎ/g, '玉ねぎ'], [/ながねぎ/g, '長ねぎ'], [/だいこん/g, '大根'], [/はくさい/g, '白菜'],
  [/胡瓜/g, 'きゅうり'], [/南瓜/g, 'かぼちゃ'], [/じゃが芋|馬鈴薯/g, 'じゃがいも'], [/さつま芋|薩摩芋/g, 'さつまいも'], [/里芋/g, 'さといも'], [/長芋/g, 'ながいも'],
  [/牛蒡/g, 'ごぼう'], [/蓮根/g, 'れんこん'], [/韮/g, 'にら'], [/ほうれん草/g, 'ほうれんそう'], [/こまつな/g, '小松菜'], [/みずな/g, '水菜'], [/もやし|萌やし/g, 'もやし'],
  [/椎茸/g, 'しいたけ'], [/榎茸|えのき(茸|だけ|たけ)/g, 'えのき'], [/舞茸/g, 'まいたけ'], [/紫蘇/g, 'しそ'], [/とうふ/g, '豆腐'], [/海老/g, 'えび'], [/鯖/g, 'さば'], [/しゃけ/g, '鮭'], [/挽き?肉|みんち/g, 'ひき肉']];
function nk(s) {
  let t = toHira(String(s || '')).replace(/[（(【\[][^）)】\]]*[）)】\]]/g, '').replace(/[\s　・、。※*＊]/g, '').toLowerCase();
  for (const [re, to] of SYN) t = t.replace(re, to);
  return t.replace(/(お好みで|あれば|少々|適量|適宜)$/, '');
}
// 調味料・粉・油などは「家にある」とみなす（家にあるものの欄に入れなくていい）
const STAPLES = ['塩', 'こしょう', '胡椒', '黒こしょう', '塩こしょう', '砂糖', 'しょうゆ', '醤油', '濃口醤油', '薄口醤油', 'みりん', '酒', '料理酒', '酢', '米酢', '油', 'サラダ油', 'ごま油', 'オリーブオイル', 'オリーブ油', '味噌', 'みそ', '片栗粉', '小麦粉', '薄力粉', 'マヨネーズ', 'ケチャップ', 'トマトケチャップ', '顆粒だし', 'ほんだし', '和風だし', '鶏がらスープの素', '鶏ガラスープの素', 'コンソメ', '顆粒コンソメ', '水', 'お湯', '湯', '白だし', 'めんつゆ', 'オイスターソース', 'バター', 'にんにくチューブ', 'おろしにんにく', 'しょうがチューブ', 'おろししょうが', '一味', '七味', 'ラー油', '豆板醤', 'ウスターソース', 'ソース', '中濃ソース', 'はちみつ', '白ごま', 'いりごま', 'ごま', '粉チーズ', 'うま味調味料', '味の素', 'ナンプラー', '氷', '揚げ油', 'ご飯', 'ごはん', '白ご飯', '温かいご飯', '米', 'お米'].map(nk);
const isStaple = (name) => { const a = nk(name); return STAPLES.some((s) => a === s); };
function hasIt(name, keys = pantryKeys()) {
  const a = nk(name); if (!a) return false;
  return keys.some((p) => a.includes(p) || p.includes(a));
}
function matchRecipe(r, keys = pantryKeys()) {
  const main = (r.ingredients || []).filter((i) => !isStaple(i.name));
  const missing = main.filter((i) => !hasIt(i.name, keys));
  return { main, missing };
}

/* ---------- 読み上げの読み・声 ---------- */
// AI がまだ答えていないときや AI の答えにも効く、よくある料理のことばの読み
const YOMI_DICT = [['長ネギ', 'ながねぎ'], ['長ねぎ', 'ながねぎ'], ['長葱', 'ながねぎ'], ['青ネギ', 'あおねぎ'], ['小ネギ', 'こねぎ'], ['白ネギ', 'しろねぎ'], ['玉ねぎ', 'たまねぎ'],
  ['生姜', 'しょうが'], ['大葉', 'おおば'], ['一味', 'いちみ'], ['七味', 'しちみ'], ['白だし', 'しろだし'], ['白ごま', 'しろごま'], ['黒ごま', 'くろごま'],
  ['中火', 'ちゅうび'], ['強火', 'つよび'], ['弱火', 'よわび'], ['弱めの中火', 'よわめのちゅうび'], ['大さじ', 'おおさじ'], ['小さじ', 'こさじ'],
  ['1片', 'ひとかけ'], ['一片', 'ひとかけ'], ['適量', 'てきりょう'], ['少々', 'しょうしょう'], ['油揚げ', 'あぶらあげ'], ['生クリーム', 'なまくりーむ'],
  ['薄力粉', 'はくりきこ'], ['強力粉', 'きょうりきこ'], ['片栗粉', 'かたくりこ'], ['粗挽き', 'あらびき'], ['水溶き', 'みずどき'], ['溶き卵', 'ときたまご'],
  ['小口切り', 'こぐちぎり'], ['乱切り', 'らんぎり'], ['細切り', 'ほそぎり'], ['角切り', 'かくぎり'], ['斜め切り', 'ななめぎり'], ['豚バラ', 'ぶたばら'],
  ['鶏もも', 'とりもも'], ['鶏むね', 'とりむね'], ['鶏ガラ', 'とりがら'], ['鶏がら', 'とりがら'], ['合い挽き', 'あいびき'], ['塩昆布', 'しおこんぶ'], ['柚子胡椒', 'ゆずこしょう'],
  ['味醂', 'みりん'], ['煮立', 'にた'], ['粗熱', 'あらねつ'], ['一煮立ち', 'ひとにたち'], ['ひと煮立ち', 'ひとにたち'], ['下茹で', 'したゆで'], ['茹で', 'ゆで']];
function applyYomi(t, map) {
  let out = String(t);
  if (map && map.size) for (const [a, b] of [...map].sort((x, y) => y[0].length - x[0].length)) out = out.split(a).join(b);
  for (const [a, b] of YOMI_DICT.slice().sort((x, y) => y[0].length - x[0].length)) out = out.split(a).join(b);
  return out;
}
// 読み上げの声：設定で選んだ声 → 「拡張」「プレミアム」などの きれいな声 → ふつうの日本語の声
function jaVoices() { return ('speechSynthesis' in window ? speechSynthesis.getVoices() : []).filter((x) => /^ja[-_]/i.test(x.lang)); }
function voiceRank(x) { return (/premium|プレミアム/i.test(x.name) ? 3 : /enhanced|拡張|natural|neural|online/i.test(x.name) ? 2 : 0) + (/kyoko|o-?ren|nanami|google/i.test(x.name) ? 0.5 : 0); }
function pickVoice() {
  const vs = jaVoices(), saved = localStorage.getItem('recipe-voice');
  return vs.find((x) => x.voiceURI === saved) || vs.slice().sort((a, b) => voiceRank(b) - voiceRank(a))[0] || null;
}
if ('speechSynthesis' in window) speechSynthesis.getVoices();
// 読み上げ用に 記号や「大さじ1/2」をしゃべりやすく
function speakable(t, map) {
  return applyYomi(t, map).replace(/(\d+)\/(\d+)/g, '$2分の$1').replace(/[（(]([^）)]*)[）)]/g, '、$1、').replace(/[・／/]/g, '、')
    .replace(/〜|～/g, 'から').replace(/(\d)\s*g\b/g, '$1グラム').replace(/(\d)\s*ml\b/gi, '$1ミリリットル').replace(/[★☆※#*＊]/g, '').replace(/、+/g, '、');
}
// 聞き取ったのが 自分の読み上げの声かどうか
function echo(heard, said) {
  const n = (x) => String(x || '').replace(/[\s、。，．,.！？!?「」（）()・]/g, '');
  const h = n(heard), sd = n(said);
  if (!h || !sd) return false;
  if (sd.includes(h)) return true;
  let hit = 0, all = 0;
  for (let i = 0; i < h.length - 1; i++) { all++; if (sd.includes(h.slice(i, i + 2))) hit++; }
  return all > 0 && hit / all >= 0.6;
}

/* ---------- 作り方の文に 分量を添える ---------- */
// 「醤油、みりんを加える」→「醤油[大さじ2]、みりん[大さじ1]を加える」。文は書きかえず、どこに何を添えるかだけを出す
const hira = (s) => String(s).replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));   // 長さは変わらない
const SAME = [['醤油', 'しょうゆ', 'しょう油'], ['生姜', 'しょうが'], ['胡椒', 'こしょう'], ['卵', 'たまご', '玉子'], ['味噌', 'みそ'], ['胡麻', 'ごま'], ['人参', 'にんじん'], ['玉ねぎ', '玉葱', 'たまねぎ'], ['長ねぎ', '長葱', 'ながねぎ'],
  ['蕎麦', 'そば'], ['ご飯', 'ごはん'], ['茹で', 'ゆで'], ['大葉', 'しそ'], ['海苔', 'のり'], ['鶏胸', '鶏むね'], ['鶏がら', '鶏ガラ', 'とりがら'], ['ひき肉', '挽き肉', '挽肉', 'みんち']].map((g) => g.map(hira));
const PRE = /^(お(?=[米水酢湯味])|すりおろし|おろし|刻み|きざみ|千切り|炒り|煎り|いり|すり|温かい|食べる|追加|無塩|有塩|顆粒|和風|絹ごし|木綿|ぴざ用|冷凍|生(?!くり)|白(?=いり)|粗びき|粗挽き|切り|むき|中(?=ざらめ)|茹でた?|ゆでた?|調整用の|だし(?=昆布)|小さめ|大きめ)/;
function nameWords(name) {
  const out = new Set(), add = (w) => { if (w) out.add(w); };
  for (const part of hira(name).replace(/[（(][^）)]*[）)]/g, '').split('・')) {
    let w = part.trim(); add(w); add(w.replace(/[\s　]+/g, ''));
    for (let p = ''; p !== w;) { p = w; w = w.replace(PRE, ''); add(w); }
    add(w.replace(/(ちゅーぶ|すらいす|水煮|ぶろっく肉?|薄切り肉)$/, ''));
    if (/麺$/.test(w)) add('麺');
    if (/^鶏がら/.test(w)) { add('鶏がらすーぷの素'); add('鶏がら'); }
    if (/顆粒だし$/.test(part)) { add('顆粒だし'); add('和風だし'); }
    const m = w.match(/(豚|鶏|牛)[\s　]*(ばら|もも|胸|むね|ろーす|すね|こま|肩)?/);
    if (m && !/がら|脂/.test(w)) {
      const [, a, p] = m; if (p) { add(a + p); add(a + p + '肉'); if (/もも|肩|すね/.test(p)) add(p + '肉'); }
      add(a + '肉'); if (/ひき肉|みんち/.test(w)) { add(a + 'ひき肉'); if (p) add(a + p + 'ひき肉'); }
    }
    if (/びき肉|ひき肉|みんち/.test(w)) add('ひき肉');
  }
  for (let n = 0; n < 2; n++) for (const g of SAME) for (const w of [...out]) for (const x of g) if (w.includes(x)) g.forEach((y) => out.add(w.split(x).join(y)));
  return [...out].filter((w) => w && !/^(肉|白|中|生|素)$/.test(w));
}
const kindOf = (c) => (!c ? '' : /[\u4e00-\u9fff々]/.test(c) ? 'k' : /[\u30a1-\u30faー]/.test(c) ? 't' : /[\u3041-\u3096]/.test(c) ? 'h' : '');
// その場所の言葉が 本当にその材料のことか（「水」と「水気」、「酒」と「料理酒」を取りちがえない）
function wordOK(s, at, end) {
  const pre = s[at - 1], next = s[end], first = kindOf(s[at]), last = kindOf(s[end - 1]), rest = s.slice(end), w = s.slice(at, end);
  if (first && first !== 'h' && kindOf(pre) === first) return false;
  if (first === 'h' && (kindOf(pre) === 'k' || (end - at <= 2 && kindOf(pre) === 'h' && !/[とにのをはがでやた]/.test(pre)))) return false;
  if (last === 'k' && kindOf(next) === 'k' && !/[大小少各適全約半]/.test(next)) return false;
  if (last === 't' && kindOf(next) === 't') return false;
  if (/^[油粉缶酢汁]/.test(rest) || /^(もみ|揉み|味|のとぎ|だれ|ダレ|つゆ)/.test(rest)) return false;
  if (/水$/.test(w) && /^(け|っぽ|を?切|で(よく|さっと|軽く)?(洗|濡|ぬ)|に(さら|浸|取|と))/.test(rest)) return false;
  return !/(合わせ|余分な|出た|混ぜた|合わせた|差し)$/.test(s.slice(0, at));
}
const VAGUE = /^(適量|適宜|お?好み.*|)$/;
function stepAmounts(r) {
  const items = (r.ingredients || []).map((i, k) => ({ k, name: String(i.name || ''), qty: String(i.qty || '').trim(), group: String(i.group || '').trim(), used: false }));
  const words = new Map();
  items.forEach((it) => nameWords(it.name).forEach((w) => words.set(w, [...(words.get(w) || []), it])));
  const list = [...words].sort((a, b) => b[0].length - a[0].length);
  const groups = [...new Set(items.map((i) => i.group).filter(Boolean))];
  const inner = new Set(groups.filter((g) => !words.has(hira(g)) && [...words.keys()].some((w) => hira(g).includes(w))));
  const hits = (r.steps || []).map((s) => {
    const h = hira(s), taken = [], out = [];
    for (const g of groups) for (let at = s.indexOf(g); at >= 0; at = s.indexOf(g, at + 1)) if (inner.has(g)) taken.push([at, at + g.length]);   // 「香味ラード」の中のラード
    for (const [w, its] of list) for (let at = h.indexOf(w); at >= 0; at = h.indexOf(w, at + 1)) {
      const end = at + w.length;
      if (taken.some(([a, b]) => at < b && end > a)) continue;
      taken.push([at, end]);                              // 長い名前を先に当てて、その中の短い名前は見ない
      if (wordOK(s, at, end)) out.push({ at, end, its });
    }
    return out.sort((a, b) => a.at - b.at);
  });
  const count = (its) => hits.flat().filter((x) => x.its.some((i) => its.includes(i))).length;
  // 文に「水150ml」と書いてある所があれば、その分量の材料は そこのもの（ほかの所の「水」には添えない）
  const keep = new Map(), same = (x, i) => i.qty && !VAGUE.test(i.qty) && x.rest.includes(i.qty);
  hits.forEach((l, n) => l.forEach((x) => { x.rest = digits(r.steps[n].slice(x.end)).split(/[、。]/)[0].slice(0, 12); }));
  for (const x of hits.flat()) { const i = x.its.find((y) => !keep.has(y) && same(x, y)); if (i) keep.set(i, x); }
  return (r.steps || []).map((s, n) => {
    const marks = [], extra = [];
    const vote = (g) => new Set(hits[n].flatMap((x) => x.its.filter((i) => !i.used && i.group === g))).size;
    const votes = Object.fromEntries([...new Set(items.map((i) => i.group))].map((g) => [g, vote(g)]));
    for (const x of hits[n]) {
      let left = x.its.filter((i) => !i.used && (!keep.has(i) || keep.get(i) === x)); if (!left.length) continue;
      const mine = left.find((i) => keep.get(i) === x); if (mine) { mine.used = true; continue; }
      // 同じ名前の2つ目からは、同じまとまりの材料が ほかにも出てくる手順のときだけ（使いまわしの「ザラメ」に 締め用の分量を添えない）
      if (x.its.some((i) => i.used)) left = left.filter((i) => !i.group || votes[i.group] >= 2);
      if (!left.length) continue;
      const before = s.slice(0, x.at), rest = s.slice(x.end);
      if (/少量の$/.test(before)) continue;
      let pick = left;
      if (left.length > 1) {
        const top = Math.max(...left.map((i) => votes[i.group])), best = left.filter((i) => votes[i.group] === top);
        pick = best.length === 1 || best.every((i) => i.qty === best[0].qty) || count(x.its) === x.its.length ? [best[0]] : best;
      }
      pick.forEach((i) => { i.used = true; });
      const qty = [...new Set(pick.map((i) => i.qty).filter((q) => !VAGUE.test(q)))];
      if (!qty.length || /^[（(]?\s*(約|合計)?\s*(大さじ|小さじ|カップ|ひとつまみ|ふたつまみ|少々|適量|\d)/.test(digits(rest))) continue;
      marks.push({ name: s.slice(x.at, x.end), end: x.end, text: (/残りの$/.test(before) ? '全部で' : '') + qty.join('・') });
    }
    // 「味噌だれの材料を全て入れ」のように まとめて書いてあるとき
    for (const g of groups) {
      const its = items.filter((i) => i.group === g), at = s.indexOf(g); if (at < 0) continue;
      if (its.some((i) => i.used) || /(合わせた|混ぜた|残りの)$/.test(s.slice(0, at)) || !/^(を|の(材料|調味料|具材)|、)/.test(s.slice(at + g.length)) || /[A-Za-z]/.test(s[at - 1] || '')) continue;
      its.forEach((i) => { i.used = true; });
      extra.push({ group: g, items: its.map((i) => ({ name: i.name, qty: i.qty })) });
    }
    return { marks, extra };
  });
}
// 画面用：esc は それぞれのアプリのものを使う
// 文にはじめから書いてある分量（醤油大さじ2・水600ml）も 同じ緑の印にして、分量の見え方をそろえる
const AMT_IN = new RegExp(String.raw`((?:大さじ|小さじ)\s*(?:${TO_AMT()})(?:と小さじ\s*(?:${NUM}))?(?:強|弱)?|(?:${TO_AMT()})\s*(?:ml|mL|cc|kg|g|L|リットル|グラム|カップ)(?![A-Za-z])|(?:ひと|ふた)つまみ)`);
function TO_AMT() { return String.raw`(?:${NUM})(?:\s*[~〜～\-−–]\s*(?:${NUM}))?`; }
function stepWithAmounts(s, a, esc) {
  // 印のすぐ後ろの「、。」だけが次の行の頭に落ちないよう、ひとまとめにする
  const chip = (t, after) => { const p = (after.match(/^[、。）」]+/) || [''])[0]; const c = `<span class="amt">${esc(t)}</span>`; return [p ? `<span class="nb">${c}${esc(p)}</span>` : c, p.length]; };
  const plain = (t) => t.split(AMT_IN).map((x, i, l) => {
    if (i % 2 === 0) { const cut = i ? (x.match(/^[、。）」]+/) || [''])[0].length : 0; return esc(x.slice(cut)); }
    return chip(x, l[i + 1] || '')[0];
  }).join('');
  let at = 0, out = '';
  for (const m of a?.marks || []) { out += plain(s.slice(at, m.end)); const [h, n] = chip(m.text, s.slice(m.end)); out += h; at = m.end + n; }
  return out + plain(s.slice(at)) + (a?.extra || []).map((g) => `<span class="amt-list"><b>${esc(g.group)}</b> ${g.items.map((i) => `<span>${esc(i.name)} <b>${esc(i.qty)}</b></span>`).join('')}</span>`).join('');
}
// 作り方の見出しに、いま何人分の量で書いてあるかを添える（q は人数を変えたあとのレシピ）
function stepServ(r, q, esc) {
  if (!servingsOf(r.servings)) return '';
  return ` <span class="step-serv">${q === r ? `${esc(r.servings)}の量` : `${esc(q.servings)}の量（もとは${esc(r.servings)}）`}</span>`;
}
// 読み上げ用：文のあとに 分量をまとめて言う
function stepSpeech(q, i) {
  const s = q.steps?.[i] || '', a = stepAmounts(q)[i];
  const l = (a?.marks || []).map((m) => `${m.name} ${m.text}`);
  const g = (a?.extra || []).map((x) => `${x.group}は、${x.items.map((i) => `${i.name} ${i.qty}`).join('、')}`);
  return s + (l.length || g.length ? `${/。$/.test(s) ? '' : '。'}分量は、${[...l, ...g].join('、')}` : '');
}

/* ---------- 新しい版への切り替え ---------- */
// ホーム画面から開いたアプリは 閉じずに残るので、画面に戻ってきたとき（開いたままなら10分おき）に 新しい版が出ていれば読み込み直す
// idle(離れていた時間) が true のとき（何も開いていない・書きかけがない）だけ。だめなら覚えておき、手が止まったら切り替える。同じ版で2回は読み込み直さない
function autoUpdate(idle) {
  const ver = (s) => (String(s).match(/tools\.js\?v=(\d+)/) || [])[1] || '';
  const mine = ver(document.querySelector('script[src*="tools.js"]')?.src);
  let last = 0, busy = false, next = '', left = 0, away = 0, touched = 0;
  const swap = () => {
    if (!next || document.hidden || sessionStorage.getItem('recipe-updated') === next || !idle(away)) return;
    sessionStorage.setItem('recipe-updated', next); location.reload();
  };
  const check = async () => {
    if (document.hidden || busy || !mine || Date.now() - last < 60000) return;
    busy = true; last = Date.now();
    try {
      const r = await fetch(location.pathname, { cache: 'reload' });
      const v = r.ok ? ver(await r.text()) : '';
      if (v > mine) { next = v; if (Date.now() - touched > 3000) swap(); }
    } catch { /* 通信がないときは そのまま使う */ }
    busy = false;
  };
  ['pointerdown', 'keydown', 'scroll', 'touchmove'].forEach((e) => document.addEventListener(e, () => { touched = Date.now(); away = 0; }, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { left = Date.now(); return; } away = left ? Date.now() - left : 0; check(); });
  window.addEventListener('pageshow', check);
  setInterval(() => { if (next && Date.now() - touched > 15000) swap(); else if (Date.now() - last > 600000) check(); }, 5000);
}
