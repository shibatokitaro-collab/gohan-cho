/* 街の人：1人＝1件のデータ。資料に合わせて、ここを書きかえれば人が変わります
   home: 家の位置 [列, 行] か、同居する人の id　day: [時刻, 行き先, ひとこと]　ties: 支え合う相手
   行き先: home=自宅 / home:id=その人の家 / 施設のキー（data.js）/ school / station */
const PEOPLE = [
  { id: 'sakura', name: 'さくらさん', age: 82, role: '支えを受けて暮らす人', home: 'home', text: 'ひとり暮らし、要介護1。足腰が少し弱く、杖で歩きます。', look: { top: '#7a2f38', body: 'f', size: .93, old: true, prop: 'cane' }, ties: ['aoki', 'nishimura', 'tanaka', 'haruto'],
    day: [[6, 'home', '起きて朝ごはん'], [9.3, 'kayoi', '体操とお茶'], [11.3, 'pharmacy', '薬の相談'], [12.2, 'home', '昼ごはん、看護師が来る'], [18, 'home', '夕ごはん、早めに休む']] },
  { id: 'takeshi', name: 'たけしさん', age: 79, role: '支えを受けて暮らす人', home: [2.6, 4.3], text: 'もの忘れが増えてきました。妻のようこさんと二人暮らしです。', look: { top: '#6b5f4c', size: .95, old: true }, ties: ['yoko', 'satou', 'kobayashi'],
    day: [[6, 'home', '妻と朝の散歩'], [9, 'day', '入浴と昼食'], [15.8, 'home', '送迎で帰宅']] },
  { id: 'yoko', name: 'ようこさん', age: 76, role: '家族を支える人', home: 'takeshi', text: '夫のたけしさんを介護しています。自分の時間も大切にしたい。', look: { top: '#8a7a63', body: 'f', size: .94, old: true }, ties: ['takeshi', 'nishimura', 'sakura'],
    day: [[6, 'home', '夫のしたく'], [9.8, 'kayoi', '仲間とひと息'], [12, 'houkatsu', '介護の相談'], [14, 'home', '夫を迎える']] },
  { id: 'mori', name: '森さん', age: 64, role: '支えを受けて暮らす人', home: [6.4, 3.4], text: '車いすで暮らしています。通いの場では将棋の先生です。', look: { top: '#7f8a80', size: .95, prop: 'wheelchair' }, ties: ['satou', 'tanaka', 'kobayashi'],
    day: [[6, 'home', '朝のしたく'], [10, 'clinic', '定期の診察'], [13, 'kayoi', '将棋の会'], [16, 'home', '帰宅']] },
  { id: 'minami', name: 'みなみさん', age: 45, role: '家族を支える人', home: [4.6, 2.4], text: '働きながら子どもを育て、離れて住む親も気にかけています。', look: { top: '#e59a9c', body: 'f', size: .95 }, ties: ['haruto', 'nishimura'],
    day: [[6, 'home', '朝のしたく'], [7.8, 'station', '仕事へ'], [18, 'home', '帰宅']] },
  { id: 'haruto', name: 'はるとくん', age: 9, role: '街の人', home: 'minami', text: '学校の帰りに、さくらさんに声をかけるのが日課です。', look: { top: '#1f66b8', size: .95, prop: 'randoseru' }, ties: ['minami', 'sakura'],
    day: [[6, 'home', '朝ごはん'], [7.6, 'school', '学校'], [15.4, 'home:sakura', 'ただいまのあいさつ'], [16.4, 'home', '宿題']] },
  { id: 'tanaka', name: '田中さん', age: 68, role: '街の人', home: [3.7, 4.6], text: '民生委員。気になる家を訪ね、変化に気づいたら窓口につなぎます。', look: { top: '#9fb2c8', size: .95 }, ties: ['sakura', 'mori', 'nishimura'],
    day: [[6, 'home', '朝ごはん'], [7.8, 'home:mori', '朝の声かけ'], [8.6, 'kayoi', '会場の準備'], [13.5, 'houkatsu', '気づいたことを共有'], [16, 'home', '帰宅']] },
  { id: 'satou', name: '佐藤先生', age: 52, role: '医療の専門職', home: [6.5, 5.2], text: '診療所のかかりつけ医。午後は、通えない人の家を回ります。', look: { top: '#f4f2ec', size: .96 }, ties: ['aoki', 'mori', 'takeshi', 'sakura'],
    day: [[6, 'home', '朝ごはん'], [8.2, 'clinic', '外来の診察'], [16, 'home:takeshi', '訪問診療'], [17.2, 'clinic', '夕方の診察'], [19, 'home', '帰宅']] },
  { id: 'aoki', name: '青木さん', age: 38, role: '医療の専門職', home: [6.3, 1.5], text: '訪問看護師。体調の小さな変化に気づき、医師に伝えます。', look: { top: '#a9c4dd', body: 'f', size: .95 }, ties: ['sakura', 'satou', 'nishimura'],
    day: [[6, 'home', '朝ごはん'], [8.2, 'nurse', '朝の打ち合わせ'], [13, 'home:sakura', '訪問看護'], [15, 'nurse', '記録と共有'], [16.4, 'home:mori', '訪問看護'], [18, 'home', '帰宅']] },
  { id: 'nishimura', name: '西村さん', age: 47, role: '介護の専門職', home: [7.5, 4.6], text: 'ケアマネジャー。本人の希望を聞き、関わる人たちをつなぎます。', look: { top: '#8f7468', body: 'f', size: .95 }, ties: ['sakura', 'yoko', 'aoki', 'satou'],
    day: [[6, 'home', '朝ごはん'], [7.6, 'caremane', '朝の連絡'], [8.4, 'home:takeshi', '暮らしの相談'], [9.6, 'caremane', '連絡と調整'], [13.6, 'home:sakura', '看護師と様子を確認'], [15.4, 'hospital', '退院の話し合い'], [17.4, 'home', '帰宅']] },
  { id: 'kobayashi', name: '小林さん', age: 29, role: '介護の専門職', home: [7.6, 2.7], text: 'デイサービスの介護職員。一人ひとりの好きなことを覚えています。', look: { top: '#9c2626', size: .97 }, ties: ['takeshi', 'mori'],
    day: [[6, 'home', '朝ごはん'], [8, 'day', '迎え入れと入浴の支え'], [16.6, 'shoki', '夕方の引き継ぎ'], [18.4, 'home', '帰宅']] },
  { id: 'hara', name: '原さん', age: 41, role: '介護の専門職', home: [2.4, 1.6], text: '訪問介護員（ホームヘルパー）。できることは見守り、難しいところを手伝います。', look: { top: '#5fae7c', body: 'f', size: .95 }, ties: ['sakura', 'mori', 'nishimura', 'aoki'],
    day: [[6, 'home', '朝ごはん'], [7.8, 'houmon', '朝の打ち合わせ'], [8.7, 'home:mori', '着がえと朝の支度'], [9.8, 'houmon', '記録と連絡'], [16.6, 'home:sakura', '買い物と掃除'], [18, 'houmon', '一日の記録'], [19, 'home', '帰宅']] },
];

/* 人のからだ：Microsoft Rocketbox（MIT）の人物モデルを、骨組みつきで動かす。見た目は people/<id>.glb と画像を差しかえれば変わる */
const Folk = (() => {
  const T = THREE, V = () => new T.Vector3(), packs = {}; let moves = null;
  const pack = (n) => packs[n] || (packs[n] = fetch(n + '.json').then((r) => { if (!r.ok) throw Error(n); return r.json(); }).then(({ ix, data }) => { const s = atob(data), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return { b: b.buffer, at: 0, ix }; }));
  const bytes = async (u) => { const p = await pack(/^c\d/.test(u) ? 'crowd' : 'people'), e = p.ix[u]; if (!e) throw Error(u); return p.b.slice(p.at + e[0], p.at + e[0] + e[1]); };
  const load = (u, t) => bytes(u).then((b) => (t === 'json' ? JSON.parse(new TextDecoder().decode(b).replace(/\0+$/, '')) : b));
  const clips = () => moves || (moves = Promise.all([load('moves.json', 'json'), load('moves.bin', 'arrayBuffer')]).then(([L, b]) => Object.fromEntries(L.map((c) => [c.name, { ...c, q: new Int16Array(b, c.off, c.bones.length * c.n * 4) }]))));
  const image = async (u, srgb) => { const t = new T.Texture(await createImageBitmap(new Blob([await bytes(u)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })); t.flipY = false; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; return t; };
  async function material(id, part, plain) {
    const o = { map: await image(`${id}_${part}.webp`, true), roughness: part === 'head' ? .62 : .82, metalness: 0, envMapIntensity: .55 };
    if (/opacity|glasses/.test(part)) Object.assign(o, { alphaTest: .32, side: T.DoubleSide }); else if (!plain) o.normalMap = await image(`${id}_${part}_n.webp`);
    return new T.MeshStandardMaterial(o);
  }
  async function model(id, plain) {
    const g = await load(id + '.glb', 'arrayBuffer').then((b) => new Promise((ok, no) => new GLTFLoader().parse(b, '', ok, no))), mats = {}, bones = {}, skin = [];
    g.scene.traverse((o) => { if (o.isBone || /^Bip/.test(o.name)) bones[o.name] = o; if (o.isSkinnedMesh) { skin.push(o); mats[o.material.name] = 0; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.renderOrder = 8; } });   // 8: 玄関の中（genkan.js）より後に描く
    await Promise.all(Object.keys(mats).map(async (k) => { mats[k] = await material(id, k, plain); })); for (const o of skin) o.material = mats[o.material.name];
    return { root: g.scene, bones, skin, rest: bones.Bip.position.y };
  }
  /* 動きの t 秒目を骨に入れる。w<1 なら今の姿勢とまぜる */
  const qa = new T.Quaternion(), qb = new T.Quaternion();
  function pose(m, c, t, w = 1) {
    const u = ((t / c.dur) % 1 + 1) % 1 * (c.n - 1), i = Math.floor(u), f = u - i, j = Math.min(c.n - 1, i + 1), K = 1 / 32767; let o = 0;
    for (const b of c.bones) { const B = m.bones[b]; if (B) { const p = o + i * 4, r = o + j * 4, q = c.q; qa.set(q[p] * K, q[p + 1] * K, q[p + 2] * K, q[p + 3] * K).normalize(); qb.set(q[r] * K, q[r + 1] * K, q[r + 2] * K, q[r + 3] * K).normalize(); qa.slerp(qb, f); if (w < 1) B.quaternion.slerp(qa, w); else B.quaternion.copy(qa); } o += c.n * 4; }
    const y = (c.y[i] + (c.y[j] - c.y[i]) * f) * m.rest / (c.name[0] === 'f' ? .923 : .895); m.bones.Bip.position.y += (y - m.bones.Bip.position.y) * w;
  }
  const std = (c, r = .6, m = 0) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m, envMapIntensity: .6 });
  const tube = (P, r, mat, n = 24) => { const m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(P.map((p) => new T.Vector3(...p)), false, 'catmullrom', .15), n, r, 8), mat); m.castShadow = true; return m; };
  function wheelchair() {
    const g = new T.Group(), steel = std('#b9bec2', .3, .8), black = std('#1d1f21', .75), cloth = std('#27384d', .9), wheels = []; const soft = (w, h, d, x, y, z, rx = 0) => { const s = new T.Shape(), a = w / 2, b = d / 2, r = .03; s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b); const m = new T.Mesh(new T.ExtrudeGeometry(s, { depth: h, bevelSize: .012, bevelThickness: .012, bevelSegments: 3 }), cloth); m.rotation.x = Math.PI / 2 + rx; m.position.set(x, y, z); m.castShadow = true; g.add(m); };
    soft(.43, .035, .43, 0, .47, -.03); soft(.42, .025, .42, 0, .72, .215, -Math.PI / 2 + .1);
    for (const s of [-1, 1]) {
      const w = new T.Group(); w.add(new T.Mesh(new T.TorusGeometry(.29, .017, 10, 44), black), new T.Mesh(new T.TorusGeometry(.272, .008, 8, 44), steel)); const rim = new T.Mesh(new T.TorusGeometry(.25, .008, 8, 44), steel); rim.position.z = s * .035; w.add(rim); const hub = new T.Mesh(new T.CylinderGeometry(.026, .026, .07, 14).rotateX(Math.PI / 2), steel); w.add(hub); for (let i = 0; i < 20; i++) { const a = i * Math.PI / 10, sp = new T.Mesh(new T.CylinderGeometry(.0022, .0022, .27, 4), steel); sp.position.set(Math.cos(a) * .135, Math.sin(a) * .135, 0); sp.rotation.z = a - Math.PI / 2; w.add(sp); }
      const h = new T.Group(); h.position.set(s * .285, .305, .13); h.rotation.y = Math.PI / 2; h.add(w); g.add(h); wheels.push(w); w.traverse((o) => { o.castShadow = true; });
      const X = s * .235; g.add(tube([[X, .94, .33], [X, .93, .25], [X, .5, .2], [X, .3, .16]], .012, steel), tube([[X, .46, .2], [X, .46, -.24], [X, .4, -.31], [X * .8, .13, -.43]], .012, steel), tube([[X, .3, .16], [X, .22, .1], [X, .22, -.2], [X, .44, -.25]], .011, steel), tube([[X, .47, .16], [X, .67, .14], [X, .68, -.14], [X, .47, -.18]], .011, steel));
      const grip = new T.Mesh(new T.CapsuleGeometry(.018, .09, 4, 10).rotateX(Math.PI / 2), black); grip.position.set(X, .945, .36); const arm = new T.Mesh(new T.CapsuleGeometry(.022, .24, 4, 10).rotateX(Math.PI / 2), black); arm.position.set(X, .69, 0); const plate = new T.Mesh(new T.BoxGeometry(.15, .012, .2), black); plate.position.set(s * .1, .115, -.47); plate.rotation.x = -.15; const caster = new T.Mesh(new T.TorusGeometry(.055, .02, 8, 20).rotateY(Math.PI / 2), black); caster.position.set(X, .075, -.24); g.add(grip, arm, plate, caster);
    } g.userData.wheels = wheels; return g;
  }
  const cane = () => { const g = new T.Group(), w = std('#6b4326', .45); g.add(tube([[0, .78, .07], [0, .815, .04], [0, .825, 0], [0, .8, -.035], [0, .74, -.04], [0, .4, -.04], [0, .03, -.04]], .0115, w, 40)); const t = new T.Mesh(new T.CylinderGeometry(.014, .017, .035, 12), std('#222', .9)); t.position.set(0, .017, -.04); g.add(t); return g; };
  function randoseru() { const g = new T.Group(), L = std('#7d1f1c', .38), s = new T.Shape(), a = .115, h = .3, r = .05; s.moveTo(-a, 0); s.lineTo(a, 0); s.lineTo(a, h - r); s.quadraticCurveTo(a, h, a - r, h); s.lineTo(-a + r, h); s.quadraticCurveTo(-a, h, -a, h - r); const m = new T.Mesh(new T.ExtrudeGeometry(s, { depth: .13, bevelSize: .012, bevelThickness: .012, bevelSegments: 4 }), L), f = new T.Mesh(new T.ExtrudeGeometry(s, { depth: .008, bevelSize: .006, bevelThickness: .006, bevelSegments: 2 }), std('#8f2623', .35)); f.position.z = .148; m.castShadow = true; g.add(m, f); for (const k of [-1, 1]) { g.add(tube([[k * .075, .29, 0], [k * .08, .335, -.06], [k * .085, .29, -.2], [k * .09, .12, -.225], [k * .1, .02, -.1], [k * .1, .02, 0]], .012, L)); const b = new T.Mesh(new T.CylinderGeometry(.009, .009, .01, 12).rotateX(Math.PI / 2), std('#c9b070', .3, .8)); b.position.set(k * .06, .04, .168); g.add(b); } return g; }
  /* すぐに空の入れ物を返し、読みこめたら中身が入る */
  function figure(p) {
    const g = new T.Group(), L = p.look, F = L.body === 'f' ? 'f' : 'm'; let m = null, C = null, seat = null, stick = null, bag = null, cur = null, t = Math.random() * 9, fade = 1, roll = 0; const v = V(), q = new T.Quaternion(), ax = new T.Vector3(1, 0, 0), size = L.size || 1;
    g.userData.ready = Promise.all([model(p.id), clips()]).then(([a, c]) => {
      m = a; C = c; m.root.rotation.y = Math.PI; const h = new T.Group(); h.scale.setScalar(size); h.add(m.root); g.add(h);
      if (L.prop === 'wheelchair') h.add(seat = wheelchair()); if (L.prop === 'cane') h.add(stick = cane()); if (L.prop === 'randoseru') h.add(bag = randoseru()); g.userData.h = h; g.userData.step('idle', 0, 0); });
    const lean = (n, a) => { const b = m.bones[n]; if (!b) return; b.parent.getWorldQuaternion(q); g.getWorldQuaternion(qa); v.copy(ax).applyQuaternion(qa).applyQuaternion(q.invert()); qb.setFromAxisAngle(v, a); b.quaternion.premultiply(qb); };
    const reachTo = (to, w) => { const H = m.bones.Bip_R_Finger1 || m.bones.Bip_R_Hand, L = ['Bip_R_Forearm', 'Bip_R_UpperArm'].map((n) => m.bones[n]), was = L.map((b) => b.quaternion.clone()), a = V(), b = V(), c = V();
      for (let i = 0; i < 10; i++) for (const B of L) { B.getWorldPosition(c); H.getWorldPosition(a).sub(c).normalize(); b.copy(to).sub(c).normalize(); qa.setFromUnitVectors(a, b); B.parent.getWorldQuaternion(q); qb.copy(q).invert().multiply(qa).multiply(q); B.quaternion.premultiply(qb); B.updateMatrixWorld(true); }
      L.forEach((B, i) => { qa.copy(B.quaternion); B.quaternion.copy(was[i]).slerp(qa, w); }); g.updateMatrixWorld(true); };
    g.userData.step = (state, dt, speed) => { // speed: 1秒に進む距離（m、等身大）
      if (!m) return; const name = seat ? 'm_sit_chair_idle_neutral_01' : state === 'walk' ? `${F}_walk_${L.old ? 'slow' : 'neutral'}_01` : state === 'talk' ? `${F}_gestic_talk_neutral_01` : `${F}_idle_neutral_01`; if (name !== cur) { fade = cur ? 0 : 1; cur = name; } fade = Math.min(1, fade + dt * 3.5);
      t += dt * (state === 'walk' && !seat ? Math.max(.8, Math.min(1.9, speed / (L.old ? .95 : 1.35))) : 1); pose(m, C[name], t, fade < 1 ? 1 - Math.pow(1 - fade, dt * 12) : 1); g.updateMatrixWorld(true);
      if (L.old && !seat) { lean('Bip_Spine1', -.12); lean('Bip_Spine2', -.12); lean('Bip_Head', .1); g.updateMatrixWorld(true); }
      const X = g.userData.act; if (X) { // 会釈と、呼び鈴へのばす手
        if (X.bow > .001) { lean('Bip_Spine', -.24 * X.bow); lean('Bip_Spine1', -.2 * X.bow); lean('Bip_Spine2', -.12 * X.bow); lean('Bip_Head', -.16 * X.bow); g.updateMatrixWorld(true); }
        if (X.reach > .001) reachTo(X.to, X.reach);
      }
      if (stick) { m.bones.Bip_R_Hand.getWorldPosition(v); g.userData.h.worldToLocal(v); stick.position.set(v.x, Math.max(0, v.y - .86), v.z - .06); }
      if (seat) { m.root.position.set(0, .03, .04); roll -= (state === 'walk' ? speed : 0) * dt / .3; seat.userData.wheels.forEach((w) => { w.rotation.z = -roll; }); }
      if (bag) { const b = m.bones.Bip_Spine2; b.getWorldPosition(v); g.userData.h.worldToLocal(v); bag.position.set(v.x, v.y - .13, v.z + .1); bag.rotation.x = .05; }
    }; return g;
  }
  /* 通行人：歩く姿勢を何コマか焼きつけて、まとめて描く */
  async function crowd(ids, frames = 12) {
    const C = await clips(); return Promise.all(ids.map(async (id) => { const m = await model(id, true), f = /1|4|5/.test(id) ? 'f' : 'm', c = C[`${f}_walk_neutral_01`]; m.root.rotation.y = Math.PI; const out = [];
      for (let k = 0; k < frames; k++) { pose(m, c, c.dur * k / frames); m.root.updateMatrixWorld(true); out.push(m.skin.map((s) => { s.skeleton.update(); const g = s.geometry, P = g.attributes.position, n = P.count, a = new Float32Array(n * 3), v = V(); for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i); s.applyBoneTransform(i, v); v.applyMatrix4(s.matrixWorld); a.set([v.x, v.y, v.z], i * 3); } const o = new T.BufferGeometry(); o.setAttribute('position', new T.BufferAttribute(a, 3)); o.setAttribute('uv', g.attributes.uv); o.setIndex(g.index); o.computeVertexNormals(); return [o, s.material]; })); }
      return { frames: out, dur: c.dur }; }));
  }
  return { figure, crowd };
})();
