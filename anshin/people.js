/* 街の人：1人＝1件のデータ。資料に合わせて、ここを書きかえれば人が変わります
   home: 家の位置 [列, 行] か、同居する人の id　day: [時刻, 行き先, ひとこと]　ties: 支え合う相手
   行き先: home=自宅 / home:id=その人の家 / 施設のキー（data.js）/ school / station */
const PEOPLE = [
  { id: 'sakura', name: 'さくらさん', age: 82, role: '支えを受けて暮らす人', home: 'home', text: 'ひとり暮らし、要介護1。足腰が少し弱く、杖で歩きます。', look: { top: '#c65f7c', hair: '#e6e2dc', old: true, prop: 'cane' }, ties: ['aoki', 'nishimura', 'tanaka', 'haruto'],
    day: [[6, 'home', '起きて朝ごはん'], [9.3, 'kayoi', '体操とお茶'], [11.3, 'pharmacy', '薬の相談'], [12.2, 'home', '昼ごはん、看護師が来る'], [18, 'home', '夕ごはん、早めに休む']] },
  { id: 'takeshi', name: 'たけしさん', age: 79, role: '支えを受けて暮らす人', home: [2.6, 4.3], text: 'もの忘れが増えてきました。妻のようこさんと二人暮らしです。', look: { top: '#5f7f56', hair: '#cfcac2', old: true }, ties: ['yoko', 'satou', 'kobayashi'],
    day: [[6, 'home', '妻と朝の散歩'], [9, 'day', '入浴と昼食'], [15.8, 'home', '送迎で帰宅']] },
  { id: 'yoko', name: 'ようこさん', age: 76, role: '家族を支える人', home: 'takeshi', text: '夫のたけしさんを介護しています。自分の時間も大切にしたい。', look: { top: '#d99a3d', hair: '#8c7f74', old: true }, ties: ['takeshi', 'nishimura', 'sakura'],
    day: [[6, 'home', '夫のしたく'], [9.8, 'kayoi', '仲間とひと息'], [12, 'houkatsu', '介護の相談'], [14, 'home', '夫を迎える']] },
  { id: 'mori', name: '森さん', age: 64, role: '支えを受けて暮らす人', home: [6.4, 3.4], text: '車いすで暮らしています。通いの場では将棋の先生です。', look: { top: '#4a7ea3', hair: '#5b5048', prop: 'wheelchair' }, ties: ['satou', 'tanaka', 'kobayashi'],
    day: [[6, 'home', '朝のしたく'], [10, 'clinic', '定期の診察'], [13, 'kayoi', '将棋の会'], [16, 'home', '帰宅']] },
  { id: 'minami', name: 'みなみさん', age: 45, role: '家族を支える人', home: [4.6, 2.4], text: '働きながら子どもを育て、離れて住む親も気にかけています。', look: { top: '#7a5ea8', hair: '#33261f', prop: 'bag' }, ties: ['haruto', 'nishimura'],
    day: [[6, 'home', '朝のしたく'], [7.8, 'station', '仕事へ'], [18, 'home', '帰宅']] },
  { id: 'haruto', name: 'はるとくん', age: 9, role: '街の人', home: 'minami', text: '学校の帰りに、さくらさんに声をかけるのが日課です。', look: { top: '#2f9fc0', hair: '#2b211c', child: true, prop: 'randoseru' }, ties: ['minami', 'sakura'],
    day: [[6, 'home', '朝ごはん'], [7.6, 'school', '学校'], [15.4, 'home:sakura', 'ただいまのあいさつ'], [16.4, 'home', '宿題']] },
  { id: 'tanaka', name: '田中さん', age: 68, role: '街の人', home: [3.7, 4.6], text: '民生委員。気になる家を訪ね、変化に気づいたら窓口につなぎます。', look: { top: '#b0653a', hair: '#a49b92', old: true, prop: 'bag' }, ties: ['sakura', 'mori', 'nishimura'],
    day: [[6, 'home', '朝ごはん'], [9, 'kayoi', '会場の準備'], [13.5, 'home:mori', '様子を見に訪問'], [15, 'houkatsu', '気づいたことを共有'], [17, 'home', '帰宅']] },
  { id: 'satou', name: '佐藤先生', age: 52, role: '医療の専門職', home: [6.5, 5.2], text: '診療所のかかりつけ医。午後は、通えない人の家を回ります。', look: { top: '#f4f2ec', hair: '#3a322c', prop: 'coat' }, ties: ['aoki', 'mori', 'takeshi', 'sakura'],
    day: [[6, 'home', '朝ごはん'], [8.2, 'clinic', '外来の診察'], [14, 'home:takeshi', '訪問診療'], [15.6, 'clinic', '夕方の診察'], [19, 'home', '帰宅']] },
  { id: 'aoki', name: '青木さん', age: 38, role: '医療の専門職', home: [6.3, 1.5], text: '訪問看護師。体調の小さな変化に気づき、医師に伝えます。', look: { top: '#39a39a', hair: '#4a342a', prop: 'bag' }, ties: ['sakura', 'satou', 'nishimura'],
    day: [[6, 'home', '朝ごはん'], [8.2, 'nurse', '朝の打ち合わせ'], [10, 'home:mori', '訪問看護'], [13, 'home:sakura', '訪問看護'], [15, 'nurse', '記録と共有'], [18, 'home', '帰宅']] },
  { id: 'nishimura', name: '西村さん', age: 47, role: '介護の専門職', home: [7.5, 4.6], text: 'ケアマネジャー。本人の希望を聞き、関わる人たちをつなぎます。', look: { top: '#94764f', hair: '#2f2621', prop: 'bag' }, ties: ['sakura', 'yoko', 'aoki', 'satou'],
    day: [[6, 'home', '朝ごはん'], [8.5, 'caremane', '連絡と調整'], [10.6, 'home:takeshi', '暮らしの相談'], [13.6, 'home:sakura', '看護師と様子を確認'], [15.4, 'hospital', '退院の話し合い'], [17.4, 'home', '帰宅']] },
  { id: 'kobayashi', name: '小林さん', age: 29, role: '介護の専門職', home: [7.6, 2.7], text: 'デイサービスの介護職員。一人ひとりの好きなことを覚えています。', look: { top: '#e07b39', hair: '#5a3a28' }, ties: ['takeshi', 'mori'],
    day: [[6, 'home', '朝ごはん'], [8, 'day', '迎え入れと入浴の支え'], [16.6, 'shoki', '夕方の引き継ぎ'], [18.4, 'home', '帰宅']] },
];

/* 人のかたち：丸みのある簡単な体。年齢・役割は、姿勢・髪・服の色・持ち物で見分ける */
const Folk = (() => {
  const T = THREE;
  function part(b, g, c, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
    const m = new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, 0, rz)), new T.Vector3(sx, sy, sz)), n = new T.Matrix3().getNormalMatrix(m), p = g.attributes.position, q = g.attributes.normal, v = new T.Vector3(), w = new T.Vector3(), k = b.p.length / 3, col = Kit.rgb(c);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); w.fromBufferAttribute(q, i).applyMatrix3(n).normalize(); b.v(v.x, v.y, v.z, w.x, w.y, w.z, col, [0, 0, -1, 0]); } for (const i of g.index.array) b.i.push(k + i);
  }
  const ball = new T.SphereGeometry(1, 14, 10), cap = new T.SphereGeometry(1, 14, 8, 0, 6.284, 0, 1.75), limb = new T.CylinderGeometry(1, 1, 1, 10), torso = new T.CylinderGeometry(.72, 1, 1, 14), tyre = new T.TorusGeometry(1, .1, 6, 20), box = new T.BoxGeometry(1, 1, 1), SKIN = '#e9bf9f';
  function upper(b, L) {
    const lean = L.old ? -.16 : 0, sit = L.prop === 'wheelchair' ? -.32 : 0, y = (v) => v + sit, fz = (v) => (v - .8) * Math.sin(lean);
    part(b, torso, L.top, 0, y(1.12), fz(1.12), .27, .66, .2, lean); part(b, ball, L.top, 0, y(1.43), fz(1.43), .2, .1, .16);
    for (const s of [-1, 1]) { part(b, limb, L.top, s * .27, y(1.16), fz(1.1) - .03, .062, .5, .062, lean + .12, s * .14); part(b, ball, SKIN, s * .31, y(.9), fz(.9) - .06, .065, .07, .065); }
    part(b, ball, SKIN, 0, y(1.68), fz(1.75), .175, .19, .175); part(b, cap, L.hair || '#3a2e27', 0, y(1.71), fz(1.75) + .025, .195, .2, .195, .28);
    for (const s of [-1, 1]) part(b, ball, '#33261a', s * .065, y(1.68), fz(1.75) - .168, .017, .024, .012);
    if (L.prop === 'coat') { part(b, box, '#4a7ea3', 0, y(1.28), fz(1.28) - .185, .1, .3, .05, lean); part(b, torso, L.top, 0, y(.8), 0, .3, .34, .23); }
    if (L.prop === 'bag') part(b, box, '#5b4636', .36, y(.82), 0, .13, .26, .36);
    if (L.prop === 'randoseru') part(b, box, '#a8322a', 0, y(1.18), .25, .36, .42, .2);
    if (L.prop === 'cane') { part(b, limb, '#7a5a3c', .38, .45, -.24, .022, .9, .022); part(b, box, '#7a5a3c', .38, .9, -.2, .04, .04, .14); }
    if (L.prop === 'wheelchair') { for (const s of [-1, 1]) { const g = tyre.clone().rotateY(Math.PI / 2); part(b, g, '#2f3336', s * .34, .33, .06, 1, .32, .32); part(b, limb, '#4a4743', s * .11, .5, -.2, .09, .42, .09, Math.PI / 2); part(b, limb, '#4a4743', s * .11, .28, -.42, .075, .42, .075); part(b, ball, '#33261a', s * .11, .08, -.46, .08, .06, .13); } part(b, box, '#3c5a78', 0, .4, .02, .56, .07, .5); part(b, box, '#3c5a78', 0, .72, .27, .56, .56, .06); }
  }
  const leg = (b, s, y0, c = '#4a4743') => { part(b, limb, c, s, y0 - .37, 0, .085, .74, .095); part(b, ball, '#33261a', s, y0 - .76, -.05, .085, .06, .15); };
  function geometry(L) { const b = new Kit.Buf(); upper(b, L); if (L.legs) { leg(b, -.11, .84); leg(b, .11, .84); } return b.mesh(null).geometry; }
  function figure(L) {
    const g = new T.Group(), k = L.child ? .72 : L.old ? .94 : 1, inner = new T.Group(), add = (m) => { m.castShadow = true; m.matrixAutoUpdate = true; inner.add(m); return m; }; inner.scale.setScalar(k); g.add(inner); add(new T.Mesh(geometry(L), Kit.plain));
    const legs = L.prop === 'wheelchair' ? [] : [-1, 1].map((s) => { const b = new Kit.Buf(); leg(b, s * .11, 0); const m = add(new T.Mesh(b.mesh(null).geometry, Kit.plain)); m.position.y = .84; return m; });
    g.userData.step = (t, c) => { legs.forEach((m, i) => { m.rotation.x = t ? Math.sin(t + i * Math.PI) * .5 : 0; }); inner.position.y = t ? Math.abs(Math.cos(t)) * .03 : Math.sin(c * 1.6) * .006; }; return g;
  }
  return { geometry, figure };
})();
