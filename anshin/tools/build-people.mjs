// Microsoft Rocketbox（MIT）の人物と動きを、ページ用の軽いファイルに変換する
// 使い方: node build-people.mjs <FBX2glTFで変換したglbのフォルダ> <出力先> <MakeHumanのdataフォルダ>
import { NodeIO } from '@gltf-transform/core';
import { KHRMeshQuantization } from '@gltf-transform/extensions';
import { prune, dedup, quantize, weld, simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import fs from 'fs';
import { asianDoc } from './asian-face.mjs';
// 顔を寄せる強さ: [男女, 強さ, 年を重ねた顔をどれだけ足すか]
const FACE = { sakura: ['female', .7, .8], yoko: ['female', .7, .4], minami: ['female', .7], megumi: ['female', .7, .25], hara: ['female', .7, .1], aoki: ['female', .3], nishimura: ['female', .65], yakuzai: ['female', .7], c1: ['female', .7], c4: ['female', .6], c5: ['female', .7], takeshi: ['male', 1, .5], mori: ['male', 1, .2], tanaka: ['male', .9], satou: ['male', .95], kobayashi: ['male', .4], c2: ['male', .9], c3: ['male', 1], haruto: ['male', .8] };
const [G, OUT, MH] = process.argv.slice(2), io = new NodeIO().registerExtensions([KHRMeshQuantization]), norm = (s) => s.replace(/^Bip\d+/, 'Bip').trim().replace(/[ .]/g, '_');
await MeshoptSimplifier.ready;
for (const f of fs.readdirSync(G).filter((f) => f.endsWith('.glb') && !f.startsWith('a_'))) {
  const k = f.slice(0, -4), d = await io.read(`${G}/${f}`), r = d.getRoot(); if (FACE[k]) asianDoc(d, MH, { sex: FACE[k][0], k: FACE[k][1], old: FACE[k][2] || 0 });
  r.listAnimations().forEach((a) => a.dispose()); r.listTextures().forEach((t) => t.dispose());
  for (const m of r.listMaterials()) m.setName(m.getName().replace(/^.*_/, '')); for (const n of r.listNodes()) n.setName(norm(n.getName()));
  for (const m of r.listMeshes()) for (const p of m.listPrimitives()) for (const s of p.listSemantics()) if (/COLOR|TANGENT|TEXCOORD_1|JOINTS_1|WEIGHTS_1/.test(s)) p.setAttribute(s, null);
  const t = [prune({ keepLeaves: true, keepAttributes: true }), dedup({ propertyTypes: ['Accessor'] }), weld()]; if (/^c\d/.test(k)) t.push(simplify({ simplifier: MeshoptSimplifier, ratio: .32, error: .008 })); t.push(quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 })); await d.transform(...t);
  await io.write(`${OUT}/${k}.glb`, d);
}
/* 動き：骨ごとの向きを等間隔で並べた整数列 */
const clips = [], chunks = []; let off = 0;
for (const f of fs.readdirSync(G).filter((f) => f.startsWith('a_') && f.endsWith('.glb'))) {
  const r = (await io.read(`${G}/${f}`)).getRoot(), a = r.listAnimations()[0], name = f.slice(2, -4), ch = a.listChannels(), len = Math.max(...a.listSamplers().map((s) => s.getInput().getMax([])[0])), walk = /walk/.test(name), dur = walk ? len : Math.min(len, 24), n = Math.round(dur * (walk ? 24 : 10)), bones = [];
  const at = (s, t, w) => { const T = s.getInput().getArray(), V = s.getOutput().getArray(); let i = 0; while (i < T.length - 2 && T[i + 1] < t) i++; const u = Math.max(0, Math.min(1, (t - T[i]) / ((T[i + 1] ?? T[i] + 1) - T[i]))), A = [...V.slice(i * w, i * w + w)], j = Math.min(T.length - 1, i + 1), B = [...V.slice(j * w, j * w + w)]; const sg = w === 4 && A.reduce((q, v, k) => q + v * B[k], 0) < 0 ? -1 : 1, o = A.map((v, k) => v + (B[k] * sg - v) * u); if (w === 4) { const l = Math.hypot(...o); return o.map((v) => v / l); } return o; };
  const Q = []; for (const node of r.listNodes()) { const nm = node.getName(); if (!/^Bip\d+/.test(nm) || /Nub|Footsteps/i.test(nm)) continue; const c = ch.find((c) => c.getTargetNode() === node && c.getTargetPath() === 'rotation'); bones.push(norm(nm)); let p = null; for (let i = 0; i <= n; i++) { let q = c ? at(c.getSampler(), dur * i / n, 4) : node.getRotation(); if (p && q.reduce((s, v, k) => s + v * p[k], 0) < 0) q = q.map((v) => -v); Q.push(...q.map((v) => Math.round(v * 32767))); p = q; } }
  const root = r.listNodes().find((x) => /^Bip\d+$/.test(x.getName())), c = ch.find((c) => c.getTargetNode() === root && c.getTargetPath() === 'translation'), y = []; for (let i = 0; i <= n; i++) y.push(+(c ? at(c.getSampler(), dur * i / n, 3) : root.getTranslation())[1].toFixed(4));
  const b = Buffer.from(new Int16Array(Q).buffer); clips.push({ name, dur: +dur.toFixed(3), n: n + 1, off, bones, y }); chunks.push(b); off += b.length;
}
fs.writeFileSync(`${OUT}/moves.json`, JSON.stringify(clips)); fs.writeFileSync(`${OUT}/moves.bin`, Buffer.concat(chunks));
