// Chargement des modèles du jeu et petits outils communs aux mondes.
import * as THREE from 'three';

export const borne = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mele = (a, b, k) => a + (b - a) * k;
export const doux = (x, a = 0, b = 1) => { const k = borne((x - a) / (b - a)); return k * k * (3 - 2 * k); };
export const hasard = graine => () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };

export const PETIT = Math.min(screen.width, screen.height) < 700;

// L'image est décodée hors du fil principal : la page reste fluide pendant le chargement.
async function texture(blob, couleur) {
  let b = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  // Téléphone : moitié de définition, quatre fois moins de mémoire.
  if (PETIT && b.width > 512) { const g = b; b = await createImageBitmap(g, { resizeWidth: g.width / 2, resizeHeight: g.height / 2, resizeQuality: 'high', premultiplyAlpha: 'none' }); g.close(); }
  const t = new THREE.Texture(b);
  t.flipY = false; t.colorSpace = couleur ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

async function charge(fichier) {
  const r = await fetch('3d/' + fichier); if (!r.ok) throw new Error(fichier);
  return r;
}
export const image = async nom => texture(await (await charge(nom + '.webp')).blob(), true);

const faits = new Map();

/** Géométrie et matière d'un modèle exporté depuis Blender (voir art du jeu). */
export function modele(nom) {
  if (!faits.has(nom)) faits.set(nom, lire(nom));
  return faits.get(nom);
}

/** Rend la mémoire d'un monde quitté. « gardes » : les mondes encore là, qui peuvent partager des modèles. */
export function liberer(scene, gardes) {
  const pieces = s => { const v = new Set(); s.traverse(o => { if (o.geometry) v.add(o.geometry); for (const m of [o.material].flat()) if (m) { v.add(m); for (const x of [...Object.values(m), ...Object.values(m.uniforms || {}).map(u => u.value)]) if (x?.isTexture) v.add(x); } }); return v; };
  const utiles = new Set(gardes.flatMap(s => [...pieces(s)]));
  for (const x of pieces(scene)) if (!utiles.has(x)) { x.dispose(); if (x.isTexture) x.image?.close?.(); }
  scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); o.skeleton?.dispose(); if (o.isLight) o.shadow?.dispose(); });
  scene.environment?.userData.cible?.dispose();
  faits.clear();
}

async function lire(nom) {
  // Un fichier par modèle : géométrie, couleur, relief, matière, lumière éventuelle.
  const tout = await (await charge(nom + '.bin')).arrayBuffer(), tailles = new Uint32Array(tout, 4, 5);
  let ou = 24; const [b, ...images] = Array.from(tailles, n => tout.slice(ou, ou += n));
  const [map, normalMap, orm, emissiveMap] = await Promise.all(images.map((x, i) => x.byteLength ? texture(new Blob([x], { type: 'image/webp' }), i === 0 || i === 3) : null));
  const [, nv, ni] = new Uint32Array(b, 0, 4), [x, y, z, taille] = new Float32Array(b, 16, 4);
  let o = 32;
  const suite = new Uint32Array(b, o, ni); o += ni * 4;
  const p = new Uint16Array(b, o, nv * 3); o += nv * 6 + (nv % 2 ? 2 : 0);
  const u = new Uint16Array(b, o, nv * 2); o += nv * 4;
  const n = new Int8Array(b, o, nv * 3);
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), coin = [x, y, z];
  for (let i = 0; i < pos.length; i++) { pos[i] = coin[i % 3] + p[i] / 65535 * taille; nor[i] = n[i] / 127; }
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(suite, 1));
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(u, 2, true));
  const m = new THREE.MeshStandardMaterial({ map, normalMap, aoMap: orm, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 });
  if (emissiveMap) { m.emissive.set(0xffffff); m.emissiveMap = emissiveMap; m.emissiveIntensity = 4; }
  return { g, m };
}

export async function objet(nom, ombre = true) {
  const { g, m } = await modele(nom), o = new THREE.Mesh(g, m);
  o.castShadow = o.receiveShadow = ombre;
  return o;
}

/** Plusieurs exemplaires d'un même modèle ; places : [x, y, z, cap, taille]. */
export async function serie(nom, places, ombre = true) {
  const { g, m } = await modele(nom), o = new THREE.InstancedMesh(g, m, places.length), d = new THREE.Object3D();
  places.forEach(([x, y, z, cap = 0, t = 1], i) => { d.position.set(x, y, z); d.rotation.y = cap; d.scale.setScalar(t); d.updateMatrix(); o.setMatrixAt(i, d.matrix); });
  o.castShadow = o.receiveShadow = ombre; o.computeBoundingSphere();
  return o;
}

export const BRUIT = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float bruit(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*bruit(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return v;}`;

/** Dôme de ciel ; « ciel » est une fonction GLSL vec3 ciel(vec3 d). */
export function dome(ciel, uniforms = {}, r = 400) {
  const o = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;${BRUIT}${ciel}void main(){gl_FragColor=vec4(ciel(normalize(d)),1.);}` }));
  o.frustumCulled = false; o.renderOrder = -10;
  return o;
}

/** Reflets : le métal des machines a besoin d'un ciel à refléter. */
export function reflets(rendu, haut, horizon, bas, lampes = []) {
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(rendu), c = h => { const k = new THREE.Color(h); return `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`; };
  s.add(dome(`vec3 ciel(vec3 d){return d.y>0.?mix(${c(horizon)},${c(haut)},pow(d.y,.55)):mix(${c(horizon)}*.6,${c(bas)},pow(-d.y,.4));}`, {}, 50));
  for (const [x, y, z, r, h, k] of lampes) { const l = new THREE.Mesh(new THREE.SphereGeometry(r), new THREE.MeshBasicMaterial({ color: new THREE.Color(h).multiplyScalar(k) })); l.position.set(x, y, z); s.add(l); }
  const cible = pm.fromScene(s, 0.02), t = cible.texture; pm.dispose(); t.userData.cible = cible;
  s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  return t;
}

export function soleil(scene, couleur, force, de, demi = 9, definition = PETIT ? 1024 : 2048) {
  const l = new THREE.DirectionalLight(couleur, force); l.position.set(...de); l.castShadow = true;
  l.shadow.mapSize.setScalar(definition); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.03; l.shadow.radius = 4;
  Object.assign(l.shadow.camera, { left: -demi, right: demi, top: demi, bottom: -demi, near: 1, far: 70 });
  scene.add(l, l.target);
  return l;
}

/** Bouffées rondes toujours tournées vers la caméra. forme(i, t) rend [x, y, z, taille, opacité, chaleur]. */
export function bouffees(nombre, forme, { couleur = 0x8a8078, chaud = 0xffa050, additif = false, rond = false } = {}) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(nombre * 3), q = new Float32Array(nombre * 3);
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('q', new THREE.BufferAttribute(q, 3));
  const o = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: additif ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { c: { value: new THREE.Color(couleur) }, h: { value: new THREE.Color(chaud) }, k: { value: 800 } },
    vertexShader: 'attribute vec3 q;varying vec3 v;varying float g;uniform float k;void main(){v=q;g=position.x*7.+position.z*3.;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(900.,q.x*k/-m.z);}',
    fragmentShader: `varying vec3 v;varying float g;uniform vec3 c,h;${BRUIT}void main(){vec2 p=gl_PointCoord*2.-1.;float r=length(p);float a=smoothstep(1.,.1,r+(fbm(p*1.7+floor(v.x*13.))-.5)*${rond ? '0.' : '.9'});if(a*v.y<.004)discard;gl_FragColor=vec4(mix(c*(.75-.35*p.y),h*2.,v.z),a*v.y);}` }));
  o.frustumCulled = false;
  o.bouger = t => { for (let i = 0; i < nombre; i++) { const f = forme(i, t); p[i * 3] = f[0]; p[i * 3 + 1] = f[1]; p[i * 3 + 2] = f[2]; q[i * 3] = f[3]; q[i * 3 + 1] = f[4]; q[i * 3 + 2] = f[5] || 0; } g.attributes.position.needsUpdate = g.attributes.q.needsUpdate = true; };
  return o;
}

export function points(nombre, place, taille, couleur, opacite = 1) {
  const p = new Float32Array(nombre * 3); for (let i = 0; i < nombre; i++) p.set(place(i), i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const o = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { c: { value: new THREE.Color(couleur) }, s: { value: taille }, o: { value: opacite }, t: { value: 0 } },
    vertexShader: 'uniform float s,t;varying float a;void main(){vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;a=.55+.45*sin(position.x*31.+position.y*17.+t);gl_PointSize=s>0.?s*600./-m.z:-s*(.6+fract(position.x*7.3));}',
    fragmentShader: 'uniform vec3 c;uniform float o;varying float a;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(c,smoothstep(.5,.05,r)*o*a);}' }));
  o.frustumCulled = false;
  return o;
}

export async function sol(nom, taille, carreau, relief, graine = 1, finesse = 160, bosse = 2) {
  const map = await image('sol_' + nom); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.setScalar(taille / carreau);
  const g = new THREE.PlaneGeometry(taille, taille, finesse, finesse); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, relief(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  const o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: bosse, roughness: .95, metalness: 0 })); o.receiveShadow = true;
  return o;
}

export function cible(o, x, y, z) { o.position.set(x, y, z); return o; }
