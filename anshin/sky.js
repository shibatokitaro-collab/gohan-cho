/* 空・太陽・時刻（machi/life.js と同じしくみ） */
const Sky = (() => {
  const T = THREE;
  /* ---- 空と時刻 ---- */
  function sky(scene, renderer, W, low) {
    const u = { sun: { value: new T.Vector3() }, top: { value: new T.Color() }, hor: { value: new T.Color() }, glow: { value: new T.Color() }, night: W.U.night, time: W.U.time };
    const mat = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: u,
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform vec3 sun,top,hor,glow;uniform float night,time;varying vec3 d;
        float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){vec3 v=normalize(d);float y=max(v.y,0.),s=max(dot(v,sun),0.);
          vec3 c=mix(hor,top,pow(y,.48));c+=glow*(pow(s,6.)*.35+pow(s,48.)*.5)*(1.-y*.6);c+=vec3(1.,.95,.85)*smoothstep(.9994,.9998,s)*(1.-night)*6.;
          if(v.y>.015){vec2 p=v.xz/(v.y+.12)*1.5+time*.004;float f=n(p)*.5+n(p*2.1)*.27+n(p*4.3)*.15+n(p*8.7)*.08;f=smoothstep(.52,.8,f)*smoothstep(.015,.2,v.y);
            c=mix(c,mix(vec3(1.),hor*1.15+glow*.35,.45)*mix(1.,.16,night),f*.72);
            vec2 q=floor(v.xz/(v.y+.3)*260.);c+=step(.9975,h(q))*night*(1.-f)*.6*h(q+3.);}
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    const dome = new T.Mesh(new T.SphereGeometry(3400, 32, 20), mat); dome.renderOrder = -1; dome.frustumCulled = false; scene.add(dome);
    const envScene = new T.Scene(), em = mat.clone(); em.uniforms = u; envScene.add(new T.Mesh(new T.SphereGeometry(50, 24, 16), em));
    const fl = new T.Mesh(new T.CircleGeometry(49, 24), new T.MeshBasicMaterial({ color: 0x777777 })); fl.rotation.x = -Math.PI / 2; fl.position.y = -3; envScene.add(fl);
    const pm = new T.PMREMGenerator(renderer); let env = null;
    scene.fog = new T.FogExp2(0xffffff, .00042);
    const sun = new T.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.mapSize.setScalar(low ? 1024 : 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .35; scene.add(sun, sun.target);
    const hemi = new T.HemisphereLight(0xffffff, 0x8a8070, 1); scene.add(hemi);
    // 太陽の高さ → 上空, 地平線, 光のにじみ, 太陽の色, 強さ, 天空光, 夜
    const K = [[-14, '#070d1f', '#1d2740', '#000000', '#8fa8e0', .3, .6, 1], [-5, '#16244a', '#6b5872', '#7a3d30', '#8fa8e0', .25, .6, .9], [1.5, '#3f5f96', '#e8a478', '#ff8a45', '#ff9a58', 1.3, .7, .5], [9, '#4d82bd', '#f1cfa4', '#ffb870', '#ffc48c', 2.7, .85, .06], [26, '#3f86cf', '#c9dfee', '#ffe9c4', '#fff0d8', 3.3, 1, 0], [60, '#3a80cd', '#c6def0', '#fff3da', '#fff6e8', 3.5, 1.05, 0]];
    const A = new T.Color(), B = new T.Color(), mix = (a, b, t) => A.set(a).lerp(B.set(b), t), dir = new T.Vector3();
    let last = null;
    function set(h) {
      const el = Math.sin((h - 6) / 12 * Math.PI) * 56, i = Math.max(0, Math.min(K.length - 2, K.findIndex((k) => k[0] > el) - 1 < 0 ? (el < K[0][0] ? 0 : K.length - 2) : K.findIndex((k) => k[0] > el) - 1));
      const a = K[i], b = K[i + 1], t = Math.max(0, Math.min(1, (el - a[0]) / (b[0] - a[0]))), az = (h - 12) / 12 * Math.PI * 1.05;
      const e = Math.max(el, -20) * Math.PI / 180; u.sun.value.set(-Math.sin(az) * Math.cos(e), Math.sin(e), Math.cos(az) * Math.cos(e)).normalize();
      u.top.value.copy(mix(a[1], b[1], t)); u.hor.value.copy(mix(a[2], b[2], t)); u.glow.value.copy(mix(a[3], b[3], t));
      sun.color.copy(mix(a[4], b[4], t)); sun.intensity = a[5] + (b[5] - a[5]) * t; hemi.intensity = (a[6] + (b[6] - a[6]) * t) * 2; W.U.night.value = a[7] + (b[7] - a[7]) * t;
      hemi.color.copy(u.top.value).lerp(u.hor.value, .55).lerp(B.set('#ffffff'), .55);
      if (el < -1) dir.set(.5, .75, .3).normalize(); else dir.copy(u.sun.value).setY(Math.max(.09, u.sun.value.y)).normalize();
      scene.fog.color.copy(u.hor.value); renderer.toneMappingExposure = .82 + .25 * W.U.night.value; W.lampMat.color.set('#cfc9bb').lerp(B.set('#ffd9a0'), W.U.night.value).multiplyScalar(1 + W.U.night.value * 1.5);
      if (last === null || Math.abs(last - h) > .12) { fl.material.color.copy(u.hor.value).multiplyScalar(.32); const old = env; env = pm.fromScene(envScene, .01); scene.environment = env.texture; if (old) old.dispose(); last = h; }
      sun.shadow.needsUpdate = true;
    }
    let size = 0;
    function follow(p, high) {
      dome.position.set(p.x, 0, p.z);
      const s = high ? 420 : 170; if (s !== size) { size = s; const c = sun.shadow.camera; c.left = c.bottom = -s; c.right = c.top = s; c.near = 10; c.far = 1600; c.updateProjectionMatrix(); }
      const g = s / 24, x = Math.round(p.x / g) * g, z = Math.round(p.z / g) * g; sun.target.position.set(x, 0, z); sun.position.set(x, 0, z).addScaledVector(dir, 800);
    }
    return { set, follow };
  }

  return { sky };
})();
