/* 玄関先：戸が開き、出迎えて、会釈をして、中へ入る。座標は戸のまん中が原点で、x=戸に向かって右、z=道のほうへ */
const Genkan = (() => {
  const T = THREE, B0 = .42, LOOP = 21.5, BELL = [-.6, 1.34, .05];
  /* 家の形ごとの戸：[幅, 高さ, 引き戸か, 横のずれ, 段が低いか, 見る向き] */
  const DOOR = [[1.0, 2.2, 0, 0, 0, .25], [1.75, 2.1, 1, -.125, 1, .08], [1.05, 2.2, 0, .025, 0, .42], [1.0, 2.3, 0, -.3, 1, .12], [1.75, 2.1, 1, .025, 0, .12], [1.0, 2.25, 0, .3, 0, .42]];
  const ease = (a) => { const k = Math.max(0, Math.min(1, a)); return k * k * (3 - 2 * k); }, span = (t, a, b) => ease((t - a) / (b - a)), pulse = (t, a, b, c, d) => span(t, a, b) * (1 - span(t, c, d));
  /* [秒, x, z] の順に歩く。二つの点の間は滑らかに */
  const V = [[0, .35, 4.3], [3.2, -.86, .66], [5.5, -.86, .66], [6.6, -.02, 1.7], [15.2, -.02, 1.7], [17.2, -.02, -.75]], H = [[7.2, .1, -1.0], [8.6, .1, .28], [13.9, .1, .28], [15.8, .3, -1.7]];
  const pos = (K, t) => { let i = 0; while (i < K.length - 2 && K[i + 1][0] < t) i++; const [a, x, z] = K[i], [b, X, Z] = K[i + 1], k = i || K[0][0] ? ease((t - a) / (b - a)) : Math.max(0, Math.min(1, (t - a) / (b - a))); return [x + (X - x) * k, z + (Z - z) * k]; };
  const height = (z, low) => low && z > -.1 ? .1 + .1 * (1 - span(z, 1.3, 1.6)) + (B0 - .2) * (1 - span(z, -.1, .2)) : (z < -1.05 ? .12 * span(-z, 1.05, 1.3) : 0) + (z < .85 ? B0 : .1 + (B0 - .1) * (1 - span(z, .85, 1.5)));
  function build(scene) {
    const g = new T.Group(), leaf = new T.Group(); g.visible = false; scene.add(g); const st = { stencilWrite: true, stencilRef: 1, stencilFunc: T.EqualStencilFunc };
    const room = new T.Group(), holeA = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilZPass: T.ReplaceStencilOp }));
    // 戸口に見えているところだけ、奥行きを消して中の部屋を描く
    const holeB = new T.Mesh(holeA.geometry, new T.ShaderMaterial({ vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'void main(){gl_FragColor=vec4(.1,.08,.06,1.);gl_FragDepth=1.;}', depthFunc: T.AlwaysDepth, ...st })); holeA.renderOrder = 5; holeB.renderOrder = 6; g.add(holeA, holeB, room, leaf);
    const box = (x, y, z, X, Y, Z, c) => { const m = new T.Mesh(new T.BoxGeometry(X - x, Y - y, Z - z), new T.MeshBasicMaterial({ color: c, ...st })); m.position.set((x + X) / 2, (y + Y) / 2, (z + Z) / 2); m.renderOrder = 7; room.add(m); };
    const F = B0, wd = 1.15; box(-wd, F - .1, -1.05, wd, F, .06, '#8d8579'); box(-wd, F - .1, -3.4, wd, F + .12, -1.05, '#a87a4e'); box(-wd, F + .1, -1.09, wd, F + .125, -1.03, '#7d5636'); box(-wd - .1, F, -3.4, -wd, 3, .06, '#cdbfa4'); box(wd, F, -3.4, wd + .1, 3, .06, '#bcae93'); box(-wd, F, -3.5, wd, 3, -3.4, '#d9ccb2'); box(-wd, 2.85, -3.4, wd, 2.95, .06, '#c9bda5');
    box(-.42, F + .12, -3.41, .42, 2.3, -3.37, '#8a6442'); box(-.35, F + .5, -3.38, .35, 2.2, -3.35, '#efe6cf'); for (const x of [-.12, .12]) box(x - .012, F + .5, -3.36, x + .012, 2.2, -3.34, '#8a6442'); for (const y of [1.3, 1.75]) box(-.35, y - .012, -3.36, .35, y + .012, -3.34, '#8a6442');
    box(-wd, F, -1.0, -wd + .34, F + .95, -.1, '#93683f'); box(-wd, F + .95, -1.02, -wd + .37, F + .99, -.08, '#b98a5a'); for (const x of [-.35, -.2]) box(x, F, -.95, x + .09, F + .07, -.68, '#5c4a52');   // 下駄箱と靴
    const wood = new T.MeshStandardMaterial({ roughness: .7 }), metal = new T.MeshStandardMaterial({ color: '#b9bec2', roughness: .35, metalness: .7 }), dark = new T.MeshStandardMaterial({ color: '#2a2724', roughness: .3 }), part = (w, h, d, x, y, z, m) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
    const phone = part(.1, .15, .03, BELL[0], BELL[1], .02, dark); g.add(phone); const lamp = part(.03, .03, .01, BELL[0], BELL[1] - .03, .04, new T.MeshBasicMaterial({ color: '#ffb84d' })); g.add(lamp);
    let slide = 0, w = 1, flat = 0; const me = { g, LOOP, yaw: 0, bell: new T.Vector3(), at: (x, y, z) => { const v = new T.Vector3(x, y, z).applyMatrix4(g.matrixWorld); return [v.x, v.y, v.z]; } };
    me.place = (o) => {
      const d = DOOR[o.ty] || DOOR[0]; slide = d[2]; w = slide ? d[0] / 2 : d[0]; flat = d[4]; me.view = d[5]; const h = d[1], L = Math.hypot(...o.F), cx = slide ? w / 2 : 0; g.position.set(o.door[0] - o.F[0] / L * .9, 0, o.door[1] - o.F[1] / L * .9); me.yaw = g.rotation.y = Math.atan2(o.F[0], o.F[1]); g.visible = true; g.translateX(d[3]); g.updateMatrixWorld(true);
      for (const m of [holeA, holeB]) { m.scale.set(w - .08, h - .05, 1); m.position.set(cx, B0 + h / 2 - .025, .066); }
      wood.color.setRGB(...o.dc); leaf.clear(); const n = 5; leaf.add(part(w - .06, h - .05, .04, w / 2, B0 + h / 2 - .02, 0, wood)); for (let i = 1; i < n; i++) leaf.add(part(.008, h - .1, .042, w * i / n, B0 + h / 2, 0, dark)); leaf.add(part(.12, h - .7, .046, w * .24, B0 + h / 2 + .05, 0, new T.MeshStandardMaterial({ color: '#c8d6d4', roughness: .25 }))); for (const s of [-1, 1]) leaf.add(part(.035, .5, .035, w - .15, B0 + 1.07, s * .045, metal));
      me.bell.set(BELL[0], BELL[1], BELL[2]).applyMatrix4(g.matrixWorld); if (slide) { phone.position.x = lamp.position.x = -w - .22; me.bell.set(-w - .22, BELL[1], BELL[2]).applyMatrix4(g.matrixWorld); } else phone.position.x = lamp.position.x = BELL[0];
    };
    /* t 秒目の姿勢 */
    me.play = (t) => {
      const open = pulse(t, 7.0, 8.2, 17.5, 18.6); if (slide) { leaf.position.set(-open * (w - .08), 0, .09); leaf.rotation.y = 0; } else { leaf.position.set(-w / 2 + .02, 0, .09); leaf.rotation.y = -open * 1.75; }
      lamp.material.color.set(t > 4 && t < 5.4 ? '#ff5a30' : '#7a5a35'); const dx = slide ? w / 2 : 0;
      const one = (K, turn) => { const [x, z] = pos(K, t), [x1, z1] = pos(K, t + .05); return { x: x + dx, z, y: height(z, flat), go: Math.hypot(x1 - x, z1 - z) / .05, a: turn, on: true }; };
      const v = one(V, 0), h = one(H, 0); // 角度 0 は戸のほう、π は道のほう
      if (slide && t < 6.6) v.x -= dx + .1; v.x -= 1.3 * (.42 - me.view) * pulse(t, 5.5, 6.6, 15.2, 16.4);   // 正面から見る家では、出迎える人が隠れないよう左へ寄る
      Object.assign(v, { a: .12 * pulse(t, 0, .3, 2.4, 3.2), bow: pulse(t, 9.0, 9.7, 10.1, 10.9), reach: pulse(t, 3.4, 4.1, 4.7, 5.4), talk: t > 12.4 && t < 14.4, on: t < 18.6 });
      Object.assign(h, { a: Math.PI * (1 - span(t, 13.6, 14.4)), bow: .62 * pulse(t, 9.3, 10.0, 10.3, 11.1), talk: t > 11 && t < 12.6, on: t > 6.9 && t < 18.6 });
      return { who: [v, h], ring: t > 4.1 && t < 6.2 };
    };
    return me;
  }
  return { build };
})();
