// Les cinq mondes de la page. Chacun rend { scene, camera(t, temps), bouger(t, temps, dt), ... } ; t va de 0 à 1 avec le défilement.
import * as THREE from 'three';
import { BRUIT, borne, mele, doux, hasard, modele, objet, serie, dome, reflets, soleil, bouffees, points, sol, cible } from './outils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

/** Trajet de caméra : des étapes [t, position, regard] reliées en douceur. */
function trajet(etapes) {
  const p = V(), r = V();
  return t => {
    let i = 0; while (i < etapes.length - 2 && t > etapes[i + 1][0]) i++;
    const [a, pa, ra] = etapes[i], [b, pb, rb] = etapes[i + 1], k = doux(t, a, b);
    return [p.set(...pa).lerp(V(...pb), k), r.set(...ra).lerp(V(...rb), k)];
  };
}

/* ------------------------------------------------------------------ La mer */

const VAGUES = [[.9, .35, .15, 7.5], [-.5, .86, .10, 4.6], [.25, -.97, .055, 2.7], [-.95, -.3, .035, 1.6]];
function houle(x, z, t) { let y = 0; for (const [dx, dz, a, l] of VAGUES) { const k = TAU / l; y += a * Math.sin(k * (dx * x + dz * z) + Math.sqrt(6 * k) * t); } return y; }

const CIEL_MER = `vec3 ciel(vec3 d){
 float h=max(d.y,0.);vec3 c=mix(vec3(.055,.095,.15),vec3(.008,.016,.035),pow(h,.45));
 float s=max(0.,dot(normalize(d.xz+1e-5),normalize(vec2(.55,-1.))));
 c+=vec3(1.1,.28,.09)*exp(-h*11.)*pow(s,6.)*.8+vec3(.42,.09,.12)*exp(-h*6.)*pow(s,3.)*.3;
 vec2 q=d.xz/(h+.16);float n=fbm(q*1.1+4.);c=mix(c,c*.32+vec3(.012,.016,.026)+vec3(.5,.13,.06)*exp(-h*7.)*pow(s,6.)*.5,smoothstep(.42,.72,n)*smoothstep(.0,.10,h));
 return c;}`;

function eau(ecume) {
  const g = new THREE.PlaneGeometry(2, 2, 320, 320); g.rotateX(-Math.PI / 2);
  // Mailles serrées près du navire, larges à l'horizon.
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), f = v => Math.sign(v) * (Math.abs(v) * 16 + Math.pow(Math.abs(v), 5) * 240); p.setXYZ(i, f(x), 0, f(z)); }
  const u = { t: { value: 0 }, ecume: { value: ecume }, lueur: { value: new THREE.Vector4(0, 0, 0, 0) } };
  const o = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u,
    vertexShader: `uniform float t;varying vec3 w;varying vec3 n;
     void main(){vec3 p=position;vec2 q=p.xz;float dx=0.,dz=0.,att=exp(-length(q)*.012);
     ${VAGUES.map(([a, b, h, l]) => { const k = TAU / l; return `{float f=${k.toFixed(4)}*dot(vec2(${a.toFixed(2)},${b.toFixed(2)}),q)+${Math.sqrt(6 * k).toFixed(4)}*t;p.y+=att*${h.toFixed(3)}*sin(f);float c=att*${(h * k).toFixed(4)}*cos(f);dx+=c*${a.toFixed(2)};dz+=c*${b.toFixed(2)};}`; }).join('')}
     w=p;n=normalize(vec3(-dx,1.,-dz));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float t;uniform vec4 ecume[${ecume.length}];uniform vec4 lueur;varying vec3 w;varying vec3 n;${BRUIT}${CIEL_MER}
     void main(){vec2 q=w.xz;float far=length(cameraPosition-w);
     float e=.06;vec2 a=q*1.7+vec2(t*.35,-t*.2),b=q*4.3-vec2(t*.5,t*.42);
     float k=mix(.95,.12,smoothstep(8.,70.,far));
     vec2 r=vec2(fbm(a+vec2(e,0))-fbm(a-vec2(e,0)),fbm(a+vec2(0,e))-fbm(a-vec2(0,e)))/e*.22+vec2(bruit(b+vec2(.1,0))-bruit(b-vec2(.1,0)),bruit(b+vec2(0,.1))-bruit(b-vec2(0,.1)))*.55;
     vec3 N=normalize(n+vec3(-r.x,0.,-r.y)*k);vec3 I=normalize(w-cameraPosition),R=reflect(I,N);R.y=abs(R.y);
     float f=.02+.98*pow(1.-max(0.,dot(-I,N)),5.);
     vec3 c=mix(vec3(.004,.018,.036),vec3(.010,.085,.105),smoothstep(-.25,.3,w.y)*.6+max(0.,1.-N.y)*.8);
     c=mix(c,ciel(R),min(f*1.15,.9));
     vec3 L=normalize(vec3(.45,.16,-.88));c+=vec3(1.5,.5,.2)*pow(max(0.,dot(R,L)),70.)*1.4;
     vec3 M=normalize(vec3(-.4,.7,.6));c+=vec3(.35,.45,.6)*pow(max(0.,dot(R,M)),120.)*.8;
     float m=0.;for(int i=0;i<${ecume.length};i++){vec4 z=ecume[i];float d=length((q-z.xy)/vec2(z.z,z.w));float an=.5+.5*sin(d*13.-t*3.2);m+=smoothstep(1.9,.95,d)*(.55+.45*an);}
     float hull=length(max(abs(q-vec2(-.1,0.))-vec2(4.1,.55),0.));m+=smoothstep(1.05,.55,hull)*.9;
     float nz=fbm(q*2.6+vec2(-t*.25,t*.15)),tr=fbm(q*7.+t*.2);
     float foam=smoothstep(.42,.78,nz*.8+m*.62-.12)*smoothstep(.2,.6,tr+m*.3)*min(1.,m+.0)+smoothstep(.235,.34,w.y+nz*.11)*smoothstep(.45,.7,tr)*.55;
     c=mix(c,vec3(.52,.62,.68)*.75,clamp(foam,0.,1.)*.85);
     c+=vec3(1.,.42,.14)*lueur.w*exp(-length(q-lueur.xz)*.55)*(.25+f);
     vec3 H=normalize(vec3(I.x,.02,I.z));c=mix(c,ciel(H),smoothstep(40.,190.,far));
     gl_FragColor=vec4(c,1.);}` }));
  o.frustumCulled = false; o.bouger = t => { u.t.value = t; }; o.lueur = u.lueur.value;
  return o;
}

/** Tentacule articulé ; la face aux ventouses est tournée vers +x, il se replie de ce côté. */
async function tentacule({ x, z, y = -.9, cap, taille = 1.2, pli = 2.6, tige = .3, phase = 0, mou = 1 }) {
  const { g, m } = await modele('tentacule'), N = 18, L = 4.6;
  if (!g.attributes.skinIndex) {
    const n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const b = borne(g.attributes.position.getY(i) / L * (N - 1), 0, N - 1.001), k = Math.floor(b); si[i * 4] = k; si[i * 4 + 1] = k + 1; sw[i * 4] = 1 - (b - k); sw[i * 4 + 1] = b - k; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  }
  const os = Array.from({ length: N }, (_, i) => { const b = new THREE.Bone(); b.position.y = i ? L / (N - 1) : 0; return b; });
  for (let i = 1; i < N; i++) os[i - 1].add(os[i]);
  const o = new THREE.SkinnedMesh(g, m); o.add(os[0]); o.bind(new THREE.Skeleton(os)); o.frustumCulled = false; o.castShadow = o.receiveShadow = true;
  o.position.set(x, y, z); o.rotation.y = cap; o.scale.setScalar(taille);
  o.bouger = (t, serre) => {
    for (let i = 1; i < N; i++) {
      const s = i / (N - 1), c = pli * (mou ? .86 + .14 * serre : 1) * (doux(s, tige - .12, tige + .22) * .055 + doux(s, .7, 1) * .05);
      os[i].rotation.z = -c + Math.sin(t * 1.15 + phase - s * 5) * .034 * mou * (.25 + s);
      os[i].rotation.x = Math.sin(t * .8 + phase * 1.7 - s * 4) * .026 * mou * (.2 + s);
    }
  };
  return o;
}

export async function mer(rendu) {
  const s = new THREE.Scene(), Q = Math.PI / 2;
  const [cargo, chasseur, tete, ...bras] = await Promise.all([objet('cargo'), objet('destroyer'), objet('pieuvre'),
    tentacule({ x: -3, z: 1.85, cap: Q - .85, pli: 3.3, tige: .34, phase: 0, taille: 1.12 }), tentacule({ x: .75, z: 2.05, cap: Q + .75, pli: 3.5, tige: .3, phase: 2, taille: .95 }), tentacule({ x: 3.3, z: 1.75, cap: Q + .9, pli: 3.2, tige: .36, phase: 4, taille: 1.15 }),
    tentacule({ x: -4.9, z: -1.5, cap: -.35, pli: 2.3, tige: .52, phase: 1, taille: 1.55 }), tentacule({ x: 5.4, z: -1.9, cap: Math.PI + .3, pli: 2.3, tige: .5, phase: 3, taille: 1.6 }),
    tentacule({ x: -3.1, z: -3.6, cap: -.9, pli: 2.4, tige: .5, phase: 5.2, taille: 1.45 }), tentacule({ x: 3.4, z: -3.8, cap: Math.PI + .9, pli: 2.4, tige: .52, phase: 2.6, taille: 1.45 })]);
  s.environment = reflets(rendu, 0x16283f, 0x5a4a50, 0x05090f, [[20, 8, -34, 7, 0xff7a3a, 6], [-26, 22, 18, 7, 0xbfd6ff, 5]]); s.environmentIntensity = .8;
  s.add(dome(CIEL_MER));
  const navire = new THREE.Group(); navire.add(cargo); s.add(navire, tete, ...bras);
  chasseur.position.set(-11, 0, -13); chasseur.rotation.y = -.35; s.add(chasseur);
  tete.scale.setScalar(1.62);
  soleil(s, 0xdfe8ff, 2.7, [-9, 14, 12], 9);
  const contre = new THREE.DirectionalLight(0xff6a35, 4.2); contre.position.set(12, 5, -18); s.add(contre);
  s.add(new THREE.HemisphereLight(0x5f7ba0, 0x0a1a22, .7));
  const feu = new THREE.PointLight(0xff8a3c, 0, 16, 1.6), regard = new THREE.PointLight(0xffc040, 5, 5, 2); s.add(feu, regard);
  const ecume = bras.map((b, i) => new THREE.Vector4(b.position.x, b.position.z, i < 3 ? .62 : .85, i < 3 ? .62 : .85)); ecume.push(new THREE.Vector4(0, -3.2, 2.6, 2.1), new THREE.Vector4(-11, -13, 5.4, 1.9));
  const mer_ = eau(ecume); s.add(mer_);
  // Embruns au pied des tentacules, fumée des cheminées, pluie fine.
  const r = hasard(7), graines = Array.from({ length: 150 }, () => [r(), r(), r(), r()]);
  const embruns = bouffees(150, (i, t) => { const [a, b, c, d] = graines[i], e = ecume[i % 8], k = (t * (.35 + b * .3) + a) % 1, v = TAU * c; return [e.x + Math.cos(v) * e.z * (.7 + k * .8), .05 + 1.5 * d * k * (1.4 - k * 1.3), e.y + Math.sin(v) * e.w * (.7 + k * .8), .35 + k * .9, .16 * (1 - k) * doux(k, 0, .12), 0]; }, { couleur: 0xb9ccd8 });
  const fumee = bouffees(46, (i, t) => { const [a, b, c] = graines[i], loin = i > 26, k = (t * .16 + a) % 1; return loin ? [-10.8 - k * 5 + b, 2.2 + k * 4, -13 + c * 1.2 - k, .9 + k * 3, .32 * (1 - k) * doux(k, 0, .1), 0] : [-3.4 - k * 4.5 + (b - .5) * k, 2.3 + k * 3.4, (c - .5) * k * 1.6 - k, .5 + k * 2.4, .3 * (1 - k) * doux(k, 0, .1), 0]; }, { couleur: 0x39383c });
  const eclats = bouffees(26, (i, t) => { const [a, b, c, d] = graines[i], k = (t % 4.2) / 1.1; if (k > 1) return [0, -50, 0, .01, 0, 0]; return [touche.x + (a - .5) * 3.2 * k, touche.y + (b * 2 - .3) * 1.7 * k, touche.z + (c * 1.6) * k, .5 + d * 1.6 * k, .8 * (1 - k), borne(1 - k * 2.2)]; }, { couleur: 0x4a4444 });
  const touche = V(-.9, 4.3, -1.5), obus = new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 7, 2.4) })), depart = V(-8.4, 1.3, -12.2);
  const gouttes = new Float32Array(900 * 6), base = Array.from({ length: 900 }, () => [r() * 30 - 15, r() * 12, r() * 26 - 12]);
  const pluie = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(gouttes, 3)), new THREE.LineBasicMaterial({ color: 0x9fb8cc, transparent: true, opacity: .16, depthWrite: false })); pluie.frustumCulled = false;
  s.add(embruns, fumee, eclats, obus, pluie);
  const voie = trajet([[0, [-1.8, 2.7, 13.2], [.1, 2.55, -.8]], [.55, [7.6, 1.5, 9.6], [.2, 2.3, -.9]], [1, [6.2, 3.9, 3.6], [-.6, 1.9, -1.8]]]);
  return {
    scene: s, fov: 38, eclat: .42, decale: [-.2, .02], decaleMobile: [0, .17], recul: 1.55, camera: voie,
    bouger(t, a) {
      mer_.bouger(a);
      const serre = .5 + .5 * Math.sin(a * .7), gite = Math.sin(a * .7 + .5);
      navire.position.y = houle(0, 0, a) * .5 - .03 - serre * .05; navire.rotation.set(-.035 + gite * .035, 0, .03 + Math.sin(a * .53) * .028);
      tete.position.set(.1, 1.95 + Math.sin(a * .7) * .12, -3.15); tete.rotation.set(.2 + Math.sin(a * .5) * .03, Math.sin(a * .33) * .1, Math.sin(a * .41) * .04);
      const p = 1 + .018 * Math.sin(a * 1.6); tete.scale.set(1.62 / p, 1.62 * p, 1.62 / p);
      regard.position.set(.1, 3.1, -.9);
      bras.forEach(b => b.bouger(a, serre));
      chasseur.position.y = houle(-11, -13, a) * .6; chasseur.rotation.z = Math.sin(a * .6) * .03; chasseur.rotation.x = Math.sin(a * .8) * .04;
      // Une salve toutes les 4,2 secondes : l'obus vole, puis touche.
      const c = a % 4.2, vol = (c - 3.35) / .85;
      obus.visible = vol > 0; if (vol > 0) { obus.position.lerpVectors(depart, touche, vol); obus.position.y += Math.sin(vol * Math.PI) * 1.2; }
      const tir = Math.max(0, 1 - Math.abs(c - 3.37) * 12), choc = c < .7 ? Math.pow(1 - c / .7, 2) : 0;
      if (tir > 0) { feu.position.copy(depart); feu.intensity = tir * 60; } else { feu.position.set(touche.x, touche.y, touche.z + .8); feu.intensity = choc * 70; }
      mer_.lueur.set(feu.position.x, 0, feu.position.z, tir + choc * .8);
      embruns.bouger(a); fumee.bouger(a); eclats.bouger(a);
      for (let i = 0; i < 900; i++) { const b = base[i], y = 12 - (b[1] + a * 15) % 12, j = i * 6; gouttes[j] = b[0] - y * .16; gouttes[j + 1] = y; gouttes[j + 2] = b[2]; gouttes[j + 3] = b[0] - y * .16 - .05; gouttes[j + 4] = y + .34; gouttes[j + 5] = b[2]; }
      pluie.geometry.attributes.position.needsUpdate = true;
    },
  };
}

/* ----------------------------------------------------------------- L'usine */

export async function usine(rendu) {
  const s = new THREE.Scene(), Q = Math.PI / 2, r = hasard(11), tapis = [], ligne = (x0, x1, z, cap = 0) => { for (let x = x0; x <= x1; x++) tapis.push([x, 0, z, cap]); };
  ligne(-8, -2, 0); ligne(2, 5, 0); ligne(9, 12, 0); ligne(-8, 5, -5); ligne(9, 12, -5);
  const arbres = []; for (let i = 0; i < 46; i++) { const a = r() * TAU, d = 15 + r() * 26; const x = Math.cos(a) * d * 1.3, z = Math.sin(a) * d - 4; if (z < 9 && Math.abs(z - 4.6) > 2) arbres.push([x, 0, z, r() * TAU, .9 + r() * .6]); }
  const rails = Array.from({ length: 34 }, (_, i) => [-33 + i * 2, 0, 4.6]);
  const [terre, four, four2, convoyeurs, foreuses, ateliers, depots, voies, loco, bois, courant, poteaux, lingots, w1, w2] = await Promise.all([
    sol('regolithe', 120, 12, (x, z) => { const d = Math.max(0, Math.hypot(x * .7, z) - 15); return Math.sin(x * .13) * Math.cos(z * .17) * Math.min(2.2, d * .12); }, 1, 120, 3),
    objet('fonderie'), objet('fonderie'), serie('convoyeur', tapis), serie('foreuse', [[-9.6, 0, -1.05], [-9.6, 0, 1.05], [-11.7, 0, -1.05], [-11.7, 0, 1.05], [-9.6, 0, -6.05], [-9.6, 0, -3.95], [-11.7, 0, -6.05], [-11.7, 0, -3.95]]),
    serie('assembleur', [[7, 0, 0], [7, 0, -5]]), serie('entrepot', [[14.6, 0, 0], [14.6, 0, -5]]), serie('voie', rails, false), objet('loco'), serie('arbre', arbres, false), serie('generateur', [[-3.5, 0, -9.4], [-.4, 0, -9.4], [2.7, 0, -9.4]]), serie('pylone', [[-6, 0, -8], [9.5, 0, -8.6]]), serie('lingot', Array(40).fill([0, -9, 0]), false), objet('wagon'), objet('wagon')]);
  s.environment = reflets(rendu, 0x101b38, 0x3a3550, 0x120d0a, [[-24, 18, 20, 7, 0x9fb8ff, 5], [6, 2, 24, 4, 0xff8a40, 4]]); s.environmentIntensity = .75;
  s.background = new THREE.Color(0x141a33); s.fog = new THREE.Fog(0x141a33, 18, 58);
  four2.position.z = -5; s.add(terre, four, four2, convoyeurs, foreuses, ateliers, depots, voies, bois, courant, poteaux, lingots);
  const train = new THREE.Group(); w1.position.x = -2.5; w2.position.x = -4.9; train.add(loco, w1, w2); train.position.z = 4.6; s.add(train);
  const phare = new THREE.SpotLight(0xffd9a0, 90, 22, .42, .7, 1.6); phare.position.set(1.2, .9, 0); phare.target.position.set(9, 0, 0); train.add(phare, phare.target);
  soleil(s, 0x9db2ff, 2.5, [-14, 18, 10], 17); s.add(new THREE.HemisphereLight(0x5a6cab, 0x35231a, 1));
  const braise = [0, -5].map(z => { const l = new THREE.PointLight(0xff6a1c, 60, 15, 1.7); l.position.set(0, 2.5, z); s.add(l); const b = new THREE.PointLight(0xff7a28, 16, 6, 1.8); b.position.set(.4, .7, z + 1.9); s.add(b); return [l, b]; });
  // Minerai brut vers la fonderie, lingots rougeoyants à la sortie.
  const cailloux = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.085, 0), new THREE.MeshStandardMaterial({ color: 0x74402e, roughness: .85 }), 80); cailloux.castShadow = true; cailloux.frustumCulled = lingots.frustumCulled = false; s.add(cailloux);
  const d = new THREE.Object3D(), teinte = new THREE.Color(), froid = new THREE.Color(.9, .92, 1), brulant = new THREE.Color(9, 2.1, .5);
  const g = Array.from({ length: 90 }, () => [r(), r(), r(), r()]);
  const fumee = bouffees(64, (i, t) => { const [a, b, c] = g[i], k = (t * .13 + a) % 1, z = i % 2 ? -5.5 : -.5; return [.85 + (b - .5) * k * 1.6 + k * 2.2, 2 + k * 5, z + (c - .5) * k * 1.6, .5 + k * 2.6, .26 * (1 - k) * doux(k, 0, .1), .35 * (1 - k * 4 > 0 ? 1 - k * 4 : 0)]; }, { couleur: 0x4b4650 });
  const etincelles = bouffees(70, (i, t) => { const [a, b, c, e] = g[i], k = (t * (.3 + e * .35) + a) % 1; return [(b - .5) * 1.3 + Math.sin(t * 2 + i) * .2 * k, 1.6 + k * 3.2, (c - .5) * 1.3 - (i % 2 ? 5 : 0), .05, 1 - k, 1]; }, { additif: true, rond: true, chaud: 0xff7a22 });
  const vapeur = bouffees(40, (i, t) => { const [a, b, c] = g[i], k = (t * .3 + a) % 1; return [train.position.x + .85 - k * 4.2, 1.65 + k * 1.7, 4.6 + (c - .5) * k, .25 + k * 1.5, .34 * (1 - k) * doux(k, 0, .08), 0]; }, { couleur: 0x9a9aa8 });
  s.add(fumee, etincelles, vapeur);
  const voie = trajet([[0, [3.3, 1.25, 4.1], [.2, .95, 0]], [.38, [-3.6, 2.2, 7.6], [-.6, .7, -.6]], [1, [7.5, 11.5, 17], [1.8, 0, -2.4]]]);
  return {
    scene: s, fov: 40, eclat: .5, decale: [-.19, .02], decaleMobile: [0, .2], recul: 1.35, camera: voie,
    bouger(t, a) {
      let n = 0, m = 0;
      const pose = (o, i, x, y, z, k, tour) => { d.position.set(x, y, z); d.rotation.set(tour, tour * 1.7, 0); d.scale.setScalar(k); d.updateMatrix(); o.setMatrixAt(i, d.matrix); };
      for (const z of [0, -5]) {
        for (let i = 0; i < 40; i++) { const x = -8.5 + ((i * .185 + a * .75) % 7.4); pose(cailloux, n++, x, .16, z + ((i * 5 % 7) / 7 - .5) * .34, .8 + (i * 7 % 5) * .1, i * 1.3); }
        for (let i = 0; i < 20; i++) { const x = i < 10 ? 1.5 + ((i * .42 + a * .75) % 4.2) : 8.5 + ((i * .42 + a * .75) % 4.2); pose(lingots, m, x, .09, z, .3, 0); lingots.setColorAt(m++, teinte.copy(brulant).lerp(froid, i < 10 ? doux(x, 1.5, 4.8) : 1)); }
      }
      cailloux.instanceMatrix.needsUpdate = lingots.instanceMatrix.needsUpdate = lingots.instanceColor.needsUpdate = true;
      train.position.x = ((a * 2.6 + 20) % 66) - 30;
      braise.forEach(([l, b], i) => { const v = .85 + .1 * Math.sin(a * 7 + i * 2) + .08 * Math.sin(a * 13.7 + i); l.intensity = 60 * v; b.intensity = 16 * v; });
      fumee.bouger(a); etincelles.bouger(a); vapeur.bouger(a);
    },
  };
}

/* ---------------------------------------------------------------- Les fonds */

export async function abysses(rendu) {
  const s = new THREE.Scene(), r = hasard(5), relief = (x, z) => Math.sin(x * .21 + 1) * Math.cos(z * .17) * .7 + Math.sin(x * .5) * Math.sin(z * .43) * .25;
  const suite = ['levi_nageoire', 'levi_anneau', 'levi_anneau', 'levi_nageoire', 'levi_anneau', 'levi_anneau', 'levi_queue'];
  const [fond, temple, sub, tete, ...corps] = await Promise.all([sol('vase', 110, 14, relief, 2, 150, 3), objet('temple'), objet('sousmarin'), objet('levi_tete', false), ...suite.map(n => objet(n, false))]);
  const meduses = await serie('meduse', Array.from({ length: 16 }, () => [0, -40, 0]), false);
  const nuit = 0x03171c; s.background = new THREE.Color(nuit); s.fog = new THREE.FogExp2(nuit, .027);
  s.environment = reflets(rendu, 0x1d5a66, 0x0c2a31, 0x020a0c, [[-6, 30, 4, 9, 0x7fe8f0, 3]]); s.environmentIntensity = .6;
  temple.position.set(3.7, relief(3.7, -5) - .15, -5); temple.scale.setScalar(1.25); s.add(fond, temple, meduses);
  const bateau = new THREE.Group(); sub.position.y = -1.9; bateau.add(sub); s.add(bateau);
  soleil(s, 0x7fd8e6, 2.2, [-5, 20, 7], 13); s.add(new THREE.HemisphereLight(0x2f8a98, 0x06181a, 1.6));
  const phare = new THREE.SpotLight(0xfff0c8, 170, 34, .36, .55, 1.5); phare.position.set(2.9, 0, 0); phare.target.position.set(9, -1.9, -8); phare.castShadow = true; phare.shadow.mapSize.setScalar(1024); phare.shadow.bias = -.002; bateau.add(phare, phare.target);
  // Faisceau visible dans l'eau trouble.
  const cone = new THREE.ConeGeometry(3.4, 11, 48, 1, true); cone.translate(0, -5.5, 0); cone.rotateZ(Math.PI / 2 - .21);
  const rayon = new THREE.Mesh(cone, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying float k;varying vec3 n,v;void main(){k=length(position)/11.;vec4 m=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-m.xyz);gl_Position=projectionMatrix*m;}', fragmentShader: 'varying float k;varying vec3 n,v;void main(){float a=pow(abs(dot(n,v)),1.6)*pow(max(0.,1.-k),1.7)*.42;gl_FragColor=vec4(vec3(1.,.93,.72)*a,a);}' })); rayon.position.set(2.9, 0, 0); bateau.add(rayon);
  const autel = new THREE.PointLight(0x5affd8, 34, 11, 1.7); autel.position.set(3.7, 2.1, -5); s.add(autel);
  // Rais de lumière tombant de la surface.
  const rais = new THREE.Group(); for (let i = 0; i < 7; i++) { const o = new THREE.Mesh(new THREE.PlaneGeometry(1.4 + r() * 2.4, 34), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { t: { value: r() * 9 }, k: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float t,k;void main(){float a=smoothstep(0.,.5,u.x)*smoothstep(1.,.5,u.x)*smoothstep(.12,1.,u.y)*(.6+.4*sin(t));gl_FragColor=vec4(vec3(.32,.85,.9)*a*.16*k,1.);}' })); o.position.set(-13 + i * 4.4 + r() * 2, 14, -9 - r() * 8); o.rotation.z = .3; rais.add(o); } s.add(rais);
  const monstre = new THREE.Group(); [tete, ...corps].forEach(o => { o.material.emissiveIntensity = 7; monstre.add(o); }); s.add(monstre);
  const neige = points(900, () => [r() * 44 - 22, r() * 20 - 1, r() * 34 - 18], .045, 0xa8e6e8, .55); s.add(neige);
  const bulles = bouffees(40, (i, t) => { const k = (t * .3 + i / 40) % 1; return [bateau.position.x - 3.4 - k * 3 + Math.sin(i * 7 + t) * .2, bateau.position.y - .2 + k * k * 3.5, bateau.position.z + Math.sin(i * 3) * .35, .1 + (i % 5) * .04, .5 * (1 - k), 0]; }, { couleur: 0xbff4f4 }); s.add(bulles);
  const d = new THREE.Object3D(), places = Array.from({ length: 16 }, () => [r() * 30 - 14, 2 + r() * 7, -4 - r() * 13, .7 + r() * .9, r() * 9]);
  const voie = trajet([[0, [-5, 13, 13], [-1.5, 6.5, 0]], [.4, [-2.6, 3.6, 14.5], [-.4, 3.4, -1]], [1, [1.2, 3.3, 14], [-.3, 4.1, -1.5]]]);
  // Le léviathan passe derrière le temple, puis se retourne vers le sous-marin.
  const chemin = new THREE.CatmullRomCurve3([V(40, 9, -26), V(26, 8.5, -21), V(12, 8, -16), V(1, 7.4, -12), V(-7, 7, -8.5), V(-9.5, 6.6, -4), V(-6, 6.3, -.8), V(-.5, 5.9, .4), V(5, 5.6, .8), V(9, 5.4, .8)]), haut = V(0, 1, 0), mat = new THREE.Matrix4(), long = chemin.getLength();
  return {
    scene: s, fov: 42, eclat: .75, decale: [.17, 0], decaleMobile: [0, .2], recul: 1.75, camera: voie,
    bouger(t, a) {
      const k = doux(t, 0, .5);
      bateau.position.set(mele(-6, -2.3, k) + Math.sin(a * .3) * .12, mele(8.4, 2.35, k) + Math.sin(a * .7) * .09, mele(3, 1.6, k)); bateau.rotation.set(Math.sin(a * .5) * .03, mele(.1, .16, k), mele(-.3, 0, doux(t, .2, .55)) + Math.sin(a * .6) * .015);
      let u = mele(.28, .95, doux(t, .1, .95)) + Math.sin(a * .25) * .006, taille = 1.15;
      [tete, ...corps].forEach((o, i) => {
        const p = chemin.getPointAt(borne(u)), g = chemin.getTangentAt(borne(u)); p.y += Math.sin(a * 1.1 - i * .75) * .16 * (i + .4) * .5;
        mat.lookAt(g, V(), haut); o.quaternion.setFromRotationMatrix(mat); o.rotateY(-Math.PI / 2 * -1 - Math.PI); o.rotateX(Math.sin(a * .8 - i * .6) * .07);
        o.position.copy(p); o.scale.setScalar(taille); o.translateY(-1.1 * taille);
        u -= (i ? 2.12 : 2.3) * taille / long; taille *= .955;
      });
      places.forEach(([x, y, z, q, f], i) => { const p = Math.sin(a * 1.4 + f); d.position.set(x + Math.sin(a * .1 + f) * 1.5, y + Math.sin(a * .35 + f) * .9, z); d.scale.set(q * (1 + p * .08), q * (1 - p * .08), q * (1 + p * .08)); d.updateMatrix(); meduses.setMatrixAt(i, d.matrix); }); meduses.instanceMatrix.needsUpdate = true;
      rais.children.forEach((o, i) => { o.material.uniforms.t.value = a * .5 + i * 1.9; o.material.uniforms.k.value = mele(2.2, .8, k); });
      neige.position.y = -(a * .12 % 1); neige.material.uniforms.t.value = a; autel.intensity = 34 + 8 * Math.sin(a * 1.7); bulles.bouger(a);
    },
  };
}

/* -------------------------------------------------------------- Le décollage */

export async function decollage(rendu) {
  const s = new THREE.Scene(), r = hasard(21), arbres = []; for (let i = 0; i < 70; i++) { const a = r() * TAU, d = 9 + r() * 34; arbres.push([Math.cos(a) * d, 0, Math.sin(a) * d, r() * TAU, .9 + r() * .7]); }
  const vus = arbres.filter(([x, , z]) => !(z > 3 && Math.abs(x) < 9));
  const [terre, pas, fusee, bois] = await Promise.all([sol('regolithe', 180, 14, (x, z) => { const d = Math.max(0, Math.hypot(x, z) - 12); return Math.sin(x * .1) * Math.cos(z * .12) * Math.min(3, d * .1); }, 1, 120, 3), objet('pas_de_tir'), objet('fusee'), serie('arbre', vus)]);
  s.environment = reflets(rendu, 0x27406e, 0xd08a60, 0x2a1c14, [[24, 7, -20, 7, 0xffb070, 7]]); s.environmentIntensity = .8;
  const u = { h: { value: 0 } }; s.add(dome(`uniform float h;vec3 ciel(vec3 d){float y=max(d.y+.07,0.);float s=max(0.,dot(normalize(d.xz+1e-5),normalize(vec2(.7,-1.))));vec3 c=mix(vec3(.42,.15,.08)+vec3(.6,.24,.07)*pow(s,4.),vec3(.035,.06,.15),pow(y,.42));c+=vec3(.5,.18,.1)*exp(-y*6.)*pow(s,3.);float n=fbm(d.xz/(y+.22)*1.3);c=mix(c,c*.7+vec3(.24,.10,.08)*exp(-y*3.),smoothstep(.45,.8,n)*smoothstep(0.,.15,y));return mix(c,vec3(.002,.004,.012),h);}`, u));
  s.fog = new THREE.Fog(0x5a3226, 24, 110); const brume = new THREE.Color(0x5a3226), noir = new THREE.Color(0x020308);
  s.add(terre, pas, bois, fusee);
  const etoiles = points(1500, () => { const a = r() * TAU, y = r() * 2 - .6, q = Math.sqrt(Math.max(0, 1 - y * y)); return [Math.cos(a) * q * 300, y * 300, Math.sin(a) * q * 300]; }, -3, 0xffffff, 0); s.add(etoiles);
  soleil(s, 0xffc090, 3.4, [16, 12, -9], 13); const face = new THREE.DirectionalLight(0x9ab6ff, 1.3); face.position.set(-8, 10, 14); s.add(face, new THREE.HemisphereLight(0x6a7ab0, 0x4a2c1c, .8));
  const lueur = new THREE.PointLight(0xffa040, 0, 40, 1.4); s.add(lueur);
  const f = { t: { value: 0 }, k: { value: 0 } }, cg = new THREE.CylinderGeometry(.30, .95, 7, 40, 24, true); cg.translate(0, -3.5, 0);
  const flamme = new THREE.Mesh(cg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: f, vertexShader: 'varying float y;varying vec3 p,n,v;uniform float k;void main(){y=-position.y/7.;p=position;vec3 q=position;q.y*=k;vec4 m=modelViewMatrix*vec4(q,1.);n=normalize(normalMatrix*normal);v=normalize(-m.xyz);gl_Position=projectionMatrix*m;}', fragmentShader: `varying float y;varying vec3 p,n,v;uniform float t,k;${BRUIT}void main(){float b=fbm(vec2(atan(p.x,p.z)*2.,y*5.-t*9.));float a=pow(abs(dot(n,v)),1.3)*pow(1.-y,1.5)*(.55+b)*step(.01,k);vec3 c=mix(vec3(1.,.8,.5),vec3(1.,.27,.04),smoothstep(0.,.4,y+b*.25));gl_FragColor=vec4(c*a*2.6,a);}` })); s.add(flamme);
  const g = Array.from({ length: 170 }, () => [r(), r(), r(), r()]); let feu = 0, y = 0;
  const panache = bouffees(170, (i, a) => {
    const [p, q, c, e] = g[i], k = (a * (.2 + e * .12) + p) % 1, v = q * TAU;
    if (i < 105) { const d = .8 + k * 9.5; return [Math.cos(v) * d, .25 + k * k * 2.4 + c * .9 * k, Math.sin(v) * d, 1.1 + k * 4.4, .55 * feu * (1 - k) * doux(k, 0, .08), borne(1 - k * 3.2) * .8]; }
    const h = k * Math.min(y, 26); return [Math.cos(v) * (.25 + k * 1.1), y - 1.8 - h, Math.sin(v) * (.25 + k * 1.1), .7 + k * 3, .5 * feu * (1 - k) * doux(y, .3, 3), borne(1 - k * 3.5)]; }, { couleur: 0xb09a8c, chaud: 0xff9a4a });
  s.add(panache);
  const cam = V(), but = V();
  return {
    scene: s, fov: 40, eclat: .4, decale: [-.17, 0], decaleMobile: [0, .17], recul: 1.35,
    camera(t) { const k = doux(t, 0, .4), suit = Math.max(0, y - .2); cam.set(mele(6.2, 9.2, k), mele(1.5, 1.9, k) + suit * .82, mele(10.4, 12.2, k)); but.set(0, mele(3.3, 3.5, k) + suit * 1.02, 0); return [cam, but]; },
    secousse: () => feu * .035 * borne(1.4 - y / 20),
    bouger(t, a) {
      feu = doux(t, .16, .3); y = Math.pow(borne((t - .27) / .73), 2.1) * 95; const v = feu * .02;
      fusee.position.set((Math.sin(a * 61) + Math.sin(a * 47)) * v * .5, y, Math.sin(a * 53) * v); fusee.rotation.y = y * .02;
      f.t.value = a; f.k.value = feu * (.55 + borne(y / 8) * .7 + Math.sin(a * 40) * .03); flamme.position.set(0, y + .55, 0); flamme.visible = feu > .01;
      lueur.position.set(0, y - .6, 0); lueur.intensity = feu * (170 + 30 * Math.sin(a * 31)); panache.bouger(a);
      const h = doux(y, 8, 78); u.h.value = h; etoiles.material.uniforms.o.value = h; etoiles.material.uniforms.t.value = a; etoiles.position.y = y; s.fog.color.lerpColors(brume, noir, h); s.children[0].position.y = y * .9;
    },
  };
}

/* ------------------------------------------------------------------ La lune */

export async function lune(rendu) {
  const s = new THREE.Scene(), r = hasard(33), crateres = Array.from({ length: 44 }, (_, i) => [r() * 110 - 55, r() * 80 - 62, i < 5 ? 5 + r() * 6 : .6 + r() * 2.6]).filter(([x, z, q]) => Math.hypot(x - .5, z) > q * 1.5 + 3.4);
  const relief = (x, z) => { let y = Math.sin(x * .16) * Math.cos(z * .13) * .28 + Math.max(0, -z - 26) * .13 * (1 + Math.sin(x * .11 + 2)) ; for (const [cx, cz, q] of crateres) { const d = Math.hypot(x - cx, z - cz) / q; if (d < 1.7) y += q * (d < 1 ? (d * d - 1) * .24 + .07 : .07 * Math.pow(1 - (d - 1) / .7, 2)); } return y; };
  const [terre, engin, drapeau] = await Promise.all([sol('lune', 130, 13, relief, 3, 300, 3.5), objet('atterrisseur'), objet('drapeau')]);
  s.background = new THREE.Color(0x010204); s.environment = reflets(rendu, 0x05070c, 0x1a1c22, 0x4a4844, [[-20, 12, 14, 5, 0xffffff, 16], [18, 16, -26, 8, 0x4a90d8, 2.2]]); s.environmentIntensity = .55;
  s.add(terre, engin, drapeau); soleil(s, 0xfff4e4, 5.2, [-13, 8.5, 8], 13); s.add(new THREE.HemisphereLight(0x33486a, 0x3a3836, .35));
  const etoiles = points(1900, () => { const a = r() * TAU, y = r(), q = Math.sqrt(1 - y * y); return [Math.cos(a) * q * 300, y * 300, Math.sin(a) * q * 300]; }, -2.8, 0xffffff, .95); s.add(etoiles);
  // La planète à racheter, au-dessus de l'horizon.
  const pu = { t: { value: 0 } }, planete = new THREE.Mesh(new THREE.SphereGeometry(17, 96, 64), new THREE.ShaderMaterial({ uniforms: pu, vertexShader: 'varying vec3 p,n,v;void main(){p=normalize(position);n=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);v=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: `varying vec3 p,n,v;uniform float t;${BRUIT}float f3(vec3 q){return (fbm(q.xy*2.+q.z)+fbm(q.yz*2.+q.x+7.)+fbm(q.zx*2.+q.y+3.))/3.;}void main(){float a=t*.012;vec3 q=vec3(p.x*cos(a)-p.z*sin(a),p.y,p.x*sin(a)+p.z*cos(a));float h=f3(q*1.5),d=f3(q*5.+h);vec3 c=mix(vec3(.01,.05,.13),vec3(.02,.17,.24),smoothstep(.36,.47,h));vec3 terre=mix(vec3(.36,.20,.11),vec3(.33,.27,.22),d*1.5-.3);terre=mix(terre,vec3(.09,.17,.10),smoothstep(.5,.62,d));c=mix(c,terre,smoothstep(.475,.495,h));c=mix(c,vec3(.75),smoothstep(.70,.9,abs(q.y)+d*.15));float w=smoothstep(.5,.68,f3(q*2.6+vec3(t*.008,0.,4.)));c=mix(c,vec3(.8,.84,.88),w*.75);float l=smoothstep(-.2,.8,dot(n,normalize(vec3(-.75,.42,.5))));float nuit=pow(1.-l,3.)*smoothstep(.475,.5,h)*smoothstep(.5,.62,f3(q*1.9+9.))*smoothstep(.62,.8,bruit(q.xy*130.)*bruit(q.yz*117.)*1.6);float r=pow(1.-max(0.,dot(n,v)),3.);gl_FragColor=vec4(c*l*1.1+vec3(1.,.55,.2)*nuit*.9+vec3(.25,.55,1.)*r*l*1.6,1.);}` })); planete.position.set(24, 25, -92); s.add(planete);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(18.6, 64, 48), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec3 n,v;void main(){n=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);v=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: 'varying vec3 n,v;void main(){float a=pow(max(0.,-dot(n,v)),2.6)*2.2;gl_FragColor=vec4(vec3(.2,.5,1.)*a*smoothstep(-.3,.7,dot(-n,normalize(vec3(.75,-.42,-.5)))),1.);}' })); halo.position.copy(planete.position); s.add(halo);
  const jet = new THREE.PointLight(0xffc890, 0, 12, 1.6); s.add(jet); const g = Array.from({ length: 90 }, () => [r(), r(), r()]); let feu = 0;
  const poussiere = bouffees(90, (i, a) => { const [p, q, c] = g[i], k = (a * .55 + p) % 1, v = q * TAU, d = .5 + k * 6.5; return [Math.cos(v) * d, .12 + k * .5 * c, Math.sin(v) * d, .5 + k * 2, .3 * feu * (1 - k) * doux(k, 0, .1), 0]; }, { couleur: 0x9a9894 }); s.add(poussiere);
  drapeau.position.set(2.6, relief(2.6, 1.1), 1.1); drapeau.scale.setScalar(1.25); drapeau.material.side = THREE.DoubleSide; drapeau.material.normalScale.setScalar(.25);
  const pose_ = relief(0, 0) + .02, voie = trajet([[0, [-5.4, 1.5, 9.6], [.6, 4.6, -2]], [.5, [-3.2, 1.55, 8.4], [.7, 1.75, 0]], [1, [4.6, 1.15, 7.6], [2.4, 2.5, -3]]]);
  return {
    scene: s, fov: 42, eclat: .5, decale: [.17, 0], decaleMobile: [0, .19], recul: 1.7, camera: voie,
    secousse: () => feu * .008,
    bouger(t, a) {
      const k = borne(t / .46), h = Math.pow(1 - k, 2.2) * 13; engin.position.set(0, pose_ + h + (h > .1 ? Math.sin(a * 2) * .05 : 0), 0); engin.rotation.set(Math.sin(a * .9) * .03 * (1 - k), .5 + (1 - k) * .8, Math.sin(a * .7) * .03 * (1 - k));
      feu = doux(h, 5, .6) * doux(h, .01, .3); jet.position.set(0, pose_ + h + .3, 0); jet.intensity = 60 * doux(h, .02, .4); poussiere.bouger(a);
      drapeau.scale.setScalar(1.25 * doux(t, .5, .62)); drapeau.visible = t > .5; pu.t.value = a; etoiles.material.uniforms.t.value = a * .6;
    },
  };
}
