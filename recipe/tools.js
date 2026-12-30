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
const SYN = [[/たまご|玉子|鶏卵/g, '卵'], [/ぶたにく|豚肉/g, '豚'], [/とりにく|鶏肉/g, '鶏'], [/ぎゅうにく|牛肉/g, '牛'], [/にんにく|ガーリック/g, 'にんにく'], [/しょうが|生姜|ジンジャー/g, 'しょうが']];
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

/* ---------- 新しい版への切り替え ---------- */
// ホーム画面から開いたアプリは 閉じずに残るので、画面に戻ってきたときに 新しい版が出ていれば読み込み直す
// idle() が true のとき（何も開いていない・書きかけがない）だけ。同じ版で2回は読み込み直さない
function autoUpdate(idle) {
  const ver = (s) => (String(s).match(/tools\.js\?v=(\d+)/) || [])[1] || '';
  const mine = ver(document.querySelector('script[src*="tools.js"]')?.src);
  let last = 0, busy = false;
  const check = async () => {
    if (document.hidden || busy || !mine || Date.now() - last < 60000) return;
    busy = true; last = Date.now();
    try {
      const r = await fetch(location.pathname, { cache: 'reload' });
      const v = r.ok ? ver(await r.text()) : '';
      if (v > mine && sessionStorage.getItem('recipe-updated') !== v && !document.hidden && idle()) { sessionStorage.setItem('recipe-updated', v); location.reload(); }
    } catch { /* 通信がないときは そのまま使う */ }
    busy = false;
  };
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
}
