// 光と質感。通路は焼き込んだ光、外は太陽と空と日かげの地図で照らす
window.LIGHT=(T,IMG)=>{
 const tx=(im,o={})=>{const t=new T.Texture(im);Object.assign(t,o);t.needsUpdate=true;return t},blank=(()=>{const t=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1);t.needsUpdate=true;return t})();
 const rep={wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,anisotropy:8};
 const S=[-.30,.95],l=Math.hypot(...S),el=50*Math.PI/180; // 南南西の昼
 const U={sunD:{value:new T.Vector3(S[0]/l*Math.cos(el),Math.sin(el),S[1]/l*Math.cos(el))},shade:{value:IMG.shade?tx(IMG.shade,{generateMipmaps:false,minFilter:T.LinearFilter}):blank},skyT:{value:IMG.sky?tx(IMG.sky,{wrapS:T.RepeatWrapping,anisotropy:4}):blank},
  refl:{value:null},scr:{value:new T.Vector2(1,1)},rP:{value:new T.Vector4(0,0,0,0)},clipY:{value:-1e5},expo:{value:1},time:{value:0},fogC:{value:new T.Color('#dfe6ec')},fogN:{value:90},fogF:{value:900},inside:{value:0},amb:{value:new T.Color(.6,.6,.6)},
  tP:{value:IMG.paving?tx(IMG.paving,rep):blank},tA:{value:IMG.asphalt?tx(IMG.asphalt,rep):blank},tB:{value:IMG.brick?tx(IMG.brick,rep):blank},tS:{value:IMG.stone?tx(IMG.stone,rep):blank},tG:{value:IMG.granite?tx(IMG.granite,{wrapS:T.MirroredRepeatWrapping,wrapT:T.MirroredRepeatWrapping,anisotropy:4}):blank}};
 const COMMON=`uniform vec3 sunD,fogC,amb;uniform sampler2D shade,skyT,refl,tP,tA,tB,tS,tG;uniform vec2 scr;uniform vec4 rP;uniform float clipY,expo,time,fogN,fogF,inside;
 vec3 lin(vec3 c){return pow(max(c,vec3(0.)),vec3(2.2));}
 vec3 tone(vec3 x){x*=expo;vec3 h=.62+.38*(1.-exp(-(x-.62)/.38));x=mix(x,h,step(.62,x));x=pow(max(x,vec3(0.)),vec3(1./2.2));return mix(x,x*x*(3.-2.*x),.22);}
 vec3 sky(vec3 d,float b){float u=atan(d.x,-d.z)/6.28318+.607-atan(sunD.x,-sunD.z)/6.28318;float v=1.-(.5-asin(clamp(d.y,-.02,1.))/3.14159)/.52;vec3 c=lin(texture2D(skyT,vec2(u,v),b).rgb);c=mix(c*1.7+vec3(.02,.05,.09),vec3(.66,.74,.82),.55*exp(-max(d.y,0.)*7.));return c;}
 vec2 shv(vec3 w){vec2 q=vec2((w.x+600.)/2400.,.5-w.z/1200.);float o=step(600.,max(abs(w.x),abs(w.z)));float h=texture2D(shade,q).r;h=h*h*210.;return mix(vec2(smoothstep(h-.5,h+.7,w.y),texture2D(shade,q+vec2(.5,0.)).r),vec2(1.),o);}
 vec3 outL(vec3 w,vec3 n,float sg){vec2 s=shv(w+n*1.3+vec3(0.,.05,0.));float k=mix(s.y,1.,clamp(w.y/70.,0.,1.)*.7);float up=n.y*.5+.5;
  return vec3(1.62,1.46,1.24)*max(dot(n,sunD),0.)*s.x+(vec3(.53,.62,.76)*mix(.45,1.,up)*k+vec3(.30,.27,.23)*(1.-up)*(.35+.65*k)+vec3(.10,.095,.085))*.92;}
 vec3 fog(vec3 c,float d){return mix(c,fogC,smoothstep(fogN,fogF,d)*.96);}`;
 const LV=`varying vec3 w,n0,vE,vC;varying vec2 vU,vL;varying float vd;
 #ifdef PROP
 attribute vec4 col;varying float vk;
 #endif
 #ifdef VCOL
 attribute vec3 vcol;
 #endif
 #ifdef USE_LM
 attribute vec2 lmu;
 #endif
 #ifdef PROBE
 attribute vec3 iE;
 #endif
 void main(){vec4 p=vec4(position,1.);vec3 n=vec3(0.,1.,0.);
 #ifdef NORM
 n=normal;
 #endif
 #ifdef USE_INSTANCING
 p=instanceMatrix*p;n=mat3(instanceMatrix)*n;
 #endif
 vC=vec3(1.);
 #ifdef PROP
 vC=col.rgb;vk=col.a*255.;
 #ifdef USE_INSTANCING_COLOR
 if(vk>.5&&vk<1.5)vC*=instanceColor;
 #endif
 #endif
 #ifdef VCOL
 vC=vcol;
 #endif
 vE=vec3(0.);
 #ifdef PROBE
 vE=iE;
 #endif
 vU=vec2(0.);
 #ifdef USE_M
 vU=uv;
 #endif
 vL=vec2(0.);
 #ifdef USE_LM
 vL=lmu;
 #endif
 p=modelMatrix*p;n0=mat3(modelMatrix)*n;w=p.xyz;vec4 m=viewMatrix*p;vd=-m.z;gl_Position=projectionMatrix*m;}`;
 const LF=COMMON+`varying vec3 w,n0,vE,vC;varying vec2 vU,vL;varying float vd;uniform vec3 color;uniform sampler2D map,lm;uniform float op,emi,glo;uniform vec2 mrep;
 #ifdef PROP
 varying float vk;
 #endif
 void main(){if(w.y<clipY)discard;vec3 V=normalize(cameraPosition-w);
 #ifdef NORM
 vec3 n=normalize(n0);
 #else
 vec3 n=normalize(cross(dFdx(w),dFdy(w)));
 #endif
 if(dot(n,V)<0.)n=-n;vec3 b=lin(vC*color);float a=op;
 #ifdef USE_M
 vec4 t=texture2D(map,vU*mrep);
 #ifdef CAR
 float pt=0.;if(vk>.5&&vk<1.5){pt=clamp(t.g-max(t.r,t.b),0.,1.);b=b*lin(vec3(pt/.93))+lin(vec3(t.r,t.g-pt,t.b));}
 #else
 b*=lin(t.rgb);a*=t.a;
 #endif

 #ifdef CUT
 if(a<.42)discard;a=1.;
 #endif
 #endif
 #ifdef PAVE
 {vec2 q=w.xz*mat2(.957,.29,-.29,.957);vec3 z=lin(texture2D(tP,q/3.2).rgb);float g=dot(z,vec3(.33));b=mix(vec3(g),z,.35)*vec3(2.5,2.4,2.25);}
 #endif
 #ifdef ASPH
 {vec2 q=w.xz*mat2(.957,.29,-.29,.957);b=vec3(.055,.056,.058)*(.55+lin(texture2D(tA,q/2.6).rgb).r*9.+lin(texture2D(tG,q/1.1).rgb).r*2.2)*(.85+.5*texture2D(tG,q/41.).r);}
 #endif
 vec3 E;float g=glo,em=emi;
 #ifdef CAR
 if(vk<.5)g=.12;
 #endif
 #ifdef USE_LM
 E=texture2D(lm,vL).rgb;E=E*E*4.+vec3(.10,.098,.094);
 #else
 if(inside>.5){
 #ifdef PROBE
 E=vE*(.72+.42*n.y+.12*n.x);
 #else
 E=amb*(.75+.3*n.y);
 #endif
 }else E=outL(w,n,1.);
 #endif
 #ifdef PROP
 if(vk>1.5)em=1.35;g=max(g,.35);
 #endif
 
 #ifdef CUT
 E+=vec3(1.25,1.3,.55)*(.25+.5*max(dot(-V,sunD),0.))*shv(w).x*step(inside,.5);
 #endif
 vec3 c=b*E+b*em;float f=pow(1.-clamp(dot(n,V),0.,1.),5.);
 #ifdef FLOOR
 if(rP.x>.5&&n.y>.8&&abs(w.y-rP.y)<.12){vec2 q=gl_FragCoord.xy/scr;q.y=1.-q.y;float r=dot(lin(texture2D(tG,w.xz*1.7).rgb),vec3(.33));q+=vec2(r-.12,(r-.12)*2.)*.004;
  // 駅のタイルは半つや: 形が読めないくらいに縦長にぼかし、照明の照り返しも抑える
  float lo=glo<.5?4.6:4.;vec2 e=vec2(.012,.03);vec3 k=texture2D(refl,q,lo).rgb*.28+(texture2D(refl,q+e,lo).rgb+texture2D(refl,q-e,lo).rgb+texture2D(refl,q+vec2(e.x,-e.y),lo).rgb+texture2D(refl,q+vec2(-e.x,e.y),lo).rgb)*.18;
  k=lin(k);k=k/(1.25-min(k,vec3(.9)))*.85/max(expo,.2);float F=(.025+.5*f)*(glo<.5?.35:.8);c=mix(c,k,clamp(F,0.,.3));}
 #else
 if(g>.01){vec3 r=reflect(-V,n);vec3 k=inside>.5?amb*(.35+1.5*smoothstep(.2,.9,r.y)):sky(vec3(r.x,abs(r.y),r.z),3.)*mix(.35,1.,smoothstep(-.1,.3,r.y));c=mix(c,k,(.04+.96*f)*g);}
 #endif
 gl_FragColor=vec4(tone(inside>.5?mix(c,amb*.75,smoothstep(40.,170.,vd)*.55):fog(c,vd)),a);if(a<.02)discard;}`;
 const mat=(o={})=>{const d={};for(const k of['PROP','VCOL','USE_LM','PROBE','NORM','PAVE','FLOOR','CUT','ASPH','CAR'])if(o[k])d[k]=1;if(o.map)d.USE_M=1;const c=new T.Color(o.color||'#fff');
  return new T.ShaderMaterial({defines:d,side:T.DoubleSide,transparent:!!o.transparent,depthWrite:o.depthWrite!==false,polygonOffset:!!o.po,polygonOffsetFactor:-(o.po||0),polygonOffsetUnits:-(o.po||0),
   uniforms:{...U,color:{value:c},map:{value:o.map||blank},lm:{value:o.lm||blank},op:{value:o.opacity??1},emi:{value:o.emi||0},glo:{value:o.gloss||0},mrep:{value:new T.Vector2(...(o.rep||[1,1]))}},vertexShader:LV,fragmentShader:LF})};
 return{U,COMMON,mat,tx,blank}};
