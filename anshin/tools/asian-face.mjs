// 顔の形を日本人らしく寄せる。MakeHuman（CC0）の「アジア系の顔 − 欧米系の顔」の差を、Rocketboxの頭の頂点に移す
import fs from 'fs';
const verts = (f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.startsWith('v ')).map((l) => l.split(/\s+/).slice(1, 4).map(Number));
const target = (f) => { const o = new Map(); for (const l of fs.readFileSync(f, 'utf8').split('\n')) { if (!l || l[0] === '#') continue; const [i, x, y, z] = l.trim().split(/\s+/).map(Number); o.set(i, [x, y, z]); } return o; };
const cache = {};
/* 平均の位置と大きさをそろえた、頭だけの差 */
function table(MH, sex, age) {
  const key = sex + age; if (cache[key]) return cache[key];
  const base = verts(`${MH}/3dobjs/base.obj`), t = (n) => target(`${MH}/targets/${n}.target`), add = (P, m, k = 1) => { for (const [i, d] of m) for (let a = 0; a < 3; a++) P[i][a] += d[a] * k; return P; }, copy = () => base.map((p) => p.slice());
  const C = add(copy(), t(`macrodetails/caucasian-${sex}-${age}`)), A = add(copy(), t(`macrodetails/asian-${sex}-${age}`)); for (const s of 'lr') { add(A, t(`eyes/${s}-eye-epicanthus-in`), .6); add(A, t(`eyes/${s}-eye-eyefold-down`), .5); add(A, t(`cheek/${s}-cheek-bones-incr`), .25); } add(A, t('nose/nose-hump-decr'), .35); add(A, t('nose/nose-scale-depth-decr'), .3);
  const g = fs.readFileSync(`${MH}/3dobjs/base.obj`, 'utf8').split('\n'); let on = '', E = {}; for (const l of g) { if (l.startsWith('g ')) on = l.slice(2).trim(); else if (l.startsWith('f ') && /joint-[lr]-eye$/.test(on)) { E[on] ||= new Set(); l.split(' ').slice(1).forEach((q) => E[on].add(+q.split('/')[0] - 1)); } }
  const mid = (P, k) => { const s = [...E[k]]; return [0, 1, 2].map((a) => s.reduce((q, i) => q + P[i][a], 0) / s.length); };
  const le = mid(C, 'joint-l-eye'), re = mid(C, 'joint-r-eye'), ey = (le[1] + re[1]) / 2, w = Math.abs(le[0] - re[0]) / 2, head = []; for (let i = 0; i < 13380; i++) if (C[i][1] > ey - w * 4.2) head.push(i);
  // 位置と大きさをそろえる
  const mean = (P) => [0, 1, 2].map((a) => head.reduce((q, i) => q + P[i][a], 0) / head.length), mc = mean(C), ma = mean(A), sz = (P, m) => Math.sqrt(head.reduce((q, i) => q + P[i].reduce((r, v, a) => r + (v - m[a]) ** 2, 0), 0)), k = sz(C, mc) / sz(A, ma);
  const P = head.map((i) => C[i]), D = head.map((i) => A[i].map((v, a) => (v - ma[a]) * k + mc[a] - C[i][a]));
  const front = P.filter((p) => Math.abs(p[0]) < w * .12), nose = front.filter((p) => p[1] < ey && p[1] > ey - w * 2).reduce((a, p) => (p[2] > a[2] ? p : a)), chin = front.filter((p) => p[2] > nose[2] - w * 1.3 && p[1] < nose[1] - w).reduce((a, p) => (p[1] < a[1] ? p : a));
  return (cache[key] = { P, D, head, w, ey, ez: (le[2] + re[2]) / 2, nose, chin });
}
/* 年を重ねた顔との差（たるみ・こけ） */
function aged(MH, sex) {
  const key = 'old' + sex; if (cache[key]) return cache[key]; const M = table(MH, sex, 'young'), a = target(`${MH}/targets/macrodetails/asian-${sex}-old.target`), b = target(`${MH}/targets/macrodetails/asian-${sex}-young.target`), z = [0, 0, 0];
  const D = M.head.map((i) => (a.get(i) || z).map((v, q) => v - (b.get(i) || z)[q])), m = [0, 1, 2].map((q) => D.reduce((s, d) => s + d[q], 0) / D.length); return (cache[key] = D.map((d) => d.map((v, q) => v - m[q])));
}
/* pos: 頭のメッシュの頂点（Float32Array）、eyes: 左右の目の骨の位置。その場で書きかえる */
export function asian(MH, pos, eyes, { sex, age = 'young', k = 1, old = 0 }) {
  const M = table(MH, sex, age), O = old ? aged(MH, sex) : null, n = pos.length / 3, w = Math.abs(eyes[0][0] - eyes[1][0]) / 2, ey = eyes[0][1], ez = eyes[0][2]; let nose = [0, 0, -9], chin = [0, 9, 0];
  for (let i = 0; i < n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; if (Math.abs(x) < w * .2 && y < ey && y > ey - w * 2 && z > nose[2]) nose = [x, y, z]; }
  for (let i = 0; i < n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; if (Math.abs(x) < w * .3 && z > nose[2] - w * 1.3 && y < nose[1] - w && y < chin[1]) chin = [x, y, z]; }
  const S = M.w / w, my = (y) => { const L = [[chin[1], M.chin[1]], [nose[1], M.nose[1]], [ey, M.ey]]; if (y >= ey) return M.ey + (y - ey) * S; if (y <= chin[1]) return M.chin[1] + (y - chin[1]) * S; const j = y > nose[1] ? 1 : 0, a = L[j], b = L[j + 1]; return a[1] + (b[1] - a[1]) * (y - a[0]) / (b[0] - a[0]); };
  const Sz = (M.nose[2] - M.ez) / (nose[2] - ez), out = new Float32Array(pos.length);
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], q = [x * S, my(y), z > ez ? M.ez + (z - ez) * Sz : M.ez + (z - ez) * S], b = []; let far = 1e9;
    for (let j = 0; j < M.P.length; j++) { const p = M.P[j], d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (b.length < 10 || d < far) { b.push([d, j]); b.sort((u, v) => u[0] - v[0]); if (b.length > 10) b.pop(); far = b[b.length - 1][0]; } }
    let W = 0; const o = [0, 0, 0]; for (const [d, j] of b) { const g = 1 / (d + (M.w * .06) ** 2); W += g; for (let a = 0; a < 3; a++) o[a] += (M.D[j][a] + (O ? O[j][a] * old : 0)) * g; }
    const f = Math.max(0, Math.min(1, (y - (chin[1] - w * 1.1)) / (w * 1.1))), sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, fade = f * f * (3 - 2 * f) * k * (1 - sm(ey + w * .7, ey + w * 1.9, y)) * (1 - sm(ez - w * .7, ez - w * 2.2, z)); for (let a = 0; a < 3; a++) out[i * 3 + a] = pos[i * 3 + a] + o[a] / W / S * fade;
  } return out;
}
/* 変換済みglb（gltf-transformのDocument）の頭全体に当てる。頂点は骨組みの座標に直してから動かし、もとの座標に戻す */
const mul = (a, b) => { const o = []; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + r] * b[c * 4 + k], 0); return o; };
export function asianDoc(doc, MH, o) {
  const r = doc.getRoot(), bone = (n) => r.listNodes().find((x) => new RegExp(`^Bip\\d* ?_?${n}$`).test(x.getName())), eyes = ['LEye', 'REye'].map((n) => bone(n).getWorldTranslation()), skin = r.listSkins()[0], J = skin.listJoints(), h = J.indexOf(bone('Head')), ib = skin.getInverseBindMatrices().getArray(), M = mul(bone('Head').getWorldMatrix(), [...ib.slice(h * 16, h * 16 + 16)]);
  const s2 = M[0] ** 2 + M[1] ** 2 + M[2] ** 2, fw = (p, i) => [0, 1, 2].map((a) => M[a] * p[i] + M[4 + a] * p[i + 1] + M[8 + a] * p[i + 2] + M[12 + a]);
  for (const m of r.listMeshes()) for (const p of m.listPrimitives()) {
    if (/body/.test(p.getMaterial().getName())) continue; const A = p.getAttribute('POSITION'), L = A.getArray(), W = new Float32Array(L.length); for (let i = 0; i < L.length; i += 3) W.set(fw(L, i), i);
    const R = asian(MH, W, eyes, o), out = new Float32Array(L.length); for (let i = 0; i < L.length; i += 3) { const d = [R[i] - W[i], R[i + 1] - W[i + 1], R[i + 2] - W[i + 2]]; for (let a = 0; a < 3; a++) out[i + a] = L[i + a] + (M[a * 4] * d[0] + M[a * 4 + 1] * d[1] + M[a * 4 + 2] * d[2]) / s2; } p.setAttribute('POSITION', A.clone().setArray(out));
  }
}
