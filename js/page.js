// Scène 3D de fond : choisit le monde à montrer selon le défilement, et règle la qualité selon la machine.
import * as THREE from 'three';
import { EffectComposer } from '../lib/postprocessing/EffectComposer.js';
import { RenderPass } from '../lib/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../lib/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../lib/postprocessing/OutputPass.js';
import { ShaderPass } from '../lib/postprocessing/ShaderPass.js';
import * as mondes from './mondes.js';
import { borne, doux, liberer, PETIT } from './outils.js';

const racine = document.documentElement, toile = document.getElementById('toile');
const calme = matchMedia('(prefers-reduced-motion:reduce)');
const chapitres = [...document.querySelectorAll('[data-monde]')].map(el => ({ el, nom: el.dataset.monde, monde: null, t: 0, charge: null }));

let rendu;
try { rendu = new THREE.WebGLRenderer({ canvas: toile, powerPreference: 'high-performance', antialias: false }); }
catch { racine.classList.add('plat'); }

if (rendu) demarrer();

function demarrer() {
  const petit = () => innerWidth < 861;
  let finesse = Math.min(devicePixelRatio, PETIT ? 1.25 : petit() ? 1.6 : 1.75);
  rendu.toneMapping = THREE.ACESFilmicToneMapping; rendu.toneMappingExposure = 1.12;
  rendu.shadowMap.enabled = true; rendu.shadowMap.type = THREE.PCFSoftShadowMap;
  const camera = new THREE.PerspectiveCamera(40, 1, .1, 600);
  const suite = new EffectComposer(rendu, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: PETIT ? 2 : 4 }));
  const passe = new RenderPass(new THREE.Scene(), camera), eclat = new UnrealBloomPass(new THREE.Vector2(256, 256), .5, .55, 1);
  const finition = new ShaderPass({ uniforms: { tDiffuse: { value: null }, voile: { value: 1 }, t: { value: 0 } },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform sampler2D tDiffuse;uniform float voile,t;varying vec2 u;void main(){vec3 c=texture2D(tDiffuse,u).rgb;vec2 q=u-.5;c*=1.-dot(q,q)*.75;c+=(fract(sin(dot(u*vec2(913.,717.)+t,vec2(12.9898,78.233)))*43758.5)-.5)*.022;gl_FragColor=vec4(mix(c,vec3(.008,.012,.024),voile),1.);}' });
  suite.addPass(passe); suite.addPass(eclat); suite.addPass(new OutputPass()); suite.addPass(finition);

  // Changer la taille efface la toile : on ne le fait qu'au début d'une image, juste avant de la repeindre.
  let L = 0, H = 0, aTailler = true;
  const flou = PETIT ? .25 : .5;
  const tailler = () => { aTailler = false; if (!toile.clientWidth) return; L = toile.clientWidth; H = toile.clientHeight; rendu.setPixelRatio(finesse); rendu.setSize(L, H, false); suite.setPixelRatio(finesse); suite.setSize(L, H); eclat.setSize(L * finesse * flou, H * finesse * flou); camera.aspect = L / H; for (const c of chapitres) if (c.monde) grains(c.monde); };
  const grains = m => m.scene.traverse(o => { if (o.material?.uniforms?.k && o.isPoints) o.material.uniforms.k.value = H * finesse; });

  const pause = () => new Promise(r => setTimeout(r, 12));
  const charger = c => c.charge ??= mondes[c.nom](rendu).then(async m => {
    c.monde = m; c.ne = 0; grains(m); m.camera(0); m.bouger(0, 0, 0);
    // Programmes puis textures, une par image, pour ne jamais bloquer le défilement.
    rendu.setRenderTarget(suite.renderTarget1); const compile = rendu.compileAsync(m.scene, camera).catch(() => {}); rendu.setRenderTarget(null); await compile;
    const textures = new Set(); m.scene.traverse(o => { for (const v of Object.values(o.material || {})) if (v?.isTexture) textures.add(v); });
    for (const x of textures) { rendu.initTexture(x); await pause(); }
    c.el.classList.add('pret');
  }).catch(e => { console.error('Monde', c.nom, e); c.el.classList.add('plat'); });

  // Le premier monde d'abord, les autres ensuite, un par un.
  // Sur téléphone, un monde n'est chargé qu'à l'approche, puis oublié une fois loin : la mémoire n'en contient jamais plus de deux ou trois.
  const attendre = ms => new Promise(r => setTimeout(r, ms));
  const ecart = c => { const r = c.el.getBoundingClientRect(); return Math.max(r.top - innerHeight, -r.bottom, 0) / innerHeight; };
  const oublier = c => { const m = c.monde; c.monde = c.charge = null; c.el.classList.remove('pret'); liberer(m.scene, chapitres.filter(k => k.monde).map(k => k.monde.scene)); };
  charger(chapitres[0]).then(async () => {
    racine.classList.add('pret3d');
    if (!PETIT) { for (const c of chapitres.slice(1)) { do await attendre(900); while (petit() && ecart(c) > 2); await charger(c); } return; }
    for (;;) {
      await attendre(400);
      if (document.hidden || racine.classList.contains('perdu')) continue;
      for (const c of chapitres) if (c.monde && c !== courant && ecart(c) > 2.5) oublier(c);
      const c = chapitres.filter(k => !k.charge && ecart(k) < 1.2).sort((a, b) => ecart(a) - ecart(b))[0];
      if (c) await charger(c);
    }
  });
  // Mémoire reprise par le téléphone : les images fixes prennent le relais, sans changer la hauteur de la page.
  toile.addEventListener('webglcontextlost', () => racine.classList.add('perdu'));
  toile.addEventListener('webglcontextrestored', () => { aTailler = true; racine.classList.remove('perdu'); });

  const souris = { x: 0, y: 0, u: 0, v: 0 };
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { souris.x = e.clientX / innerWidth * 2 - 1; souris.y = e.clientY / innerHeight * 2 - 1; } }, { passive: true });

  const lent = PETIT ? 38 : 24;
  const droite = new THREE.Vector3(), haut = new THREE.Vector3(), recul = new THREE.Vector3();
  let avant = performance.now(), temps = 0, cadence = 16, mesures = 0, courant = null, peint = -1;

  function image(maintenant) {
    requestAnimationFrame(image);
    if (aTailler) tailler();
    const dt = Math.min(.05, (maintenant - avant) / 1000), brut = maintenant - avant; avant = maintenant;
    const h = innerHeight; let c = null, mieux = 0;
    for (const k of chapitres) { const r = k.el.getBoundingClientRect(), vu = Math.min(r.bottom, h) - Math.max(r.top, 0); k.cible = borne(-r.top / Math.max(1, r.height - h)); k.r = r; if (vu > mieux) { mieux = vu; c = k; } }
    if (!c || document.hidden || !L || racine.classList.contains('plat') || racine.classList.contains('perdu')) return;
    if (c !== courant) { courant = c; c.t = c.cible; }
    if (!c.monde) { toile.style.opacity = 0; return; }
    toile.style.opacity = 1;
    if (calme.matches) { c.t = .42; const cle = chapitres.indexOf(c) + L / 1e4 + finition.uniforms.voile.value; if (cle === peint) return; peint = cle; temps = 5; }
    else { temps += dt; c.t += (c.cible - c.t) * (1 - Math.exp(-dt * 7)); }

    const m = c.monde, t = c.t; m.bouger(t, temps, dt);
    const [p, but] = m.camera(t), mobile = petit();
    // Écran étroit : on recule pour garder le sujet entier.
    const loin = mobile ? 1 + (m.recul - 1) * borne((1.25 - L / H) / .7) : 1;
    recul.copy(p).sub(but).multiplyScalar(loin); camera.position.copy(but).add(recul);
    camera.fov = m.fov; const [dx, dy] = mobile ? m.decaleMobile : m.decale; camera.setViewOffset(L, H, dx * L, dy * H, L, H);
    camera.lookAt(but);
    if (!calme.matches) {
      souris.u += (souris.x - souris.u) * dt * 3; souris.v += (souris.y - souris.v) * dt * 3;
      const d = recul.length(); droite.setFromMatrixColumn(camera.matrixWorld, 0); haut.set(0, 1, 0); const s = m.secousse?.() || 0;
      camera.position.addScaledVector(droite, (souris.u * .035 + Math.sin(temps * .31) * .008) * d + (Math.random() - .5) * s).addScaledVector(haut, (-souris.v * .018 + Math.sin(temps * .43) * .005) * d + (Math.random() - .5) * s);
      camera.position.y = Math.max(camera.position.y, .5); camera.lookAt(but);
    }
    // Fondu au noir quand deux mondes se suivent.
    const i = chapitres.indexOf(c), r = c.r, suivant = chapitres[i + 1]?.el === c.el.nextElementSibling, precedent = chapitres[i - 1]?.el === c.el.previousElementSibling && i > 0;
    let voile = 0; if (suivant) voile = Math.max(voile, doux(h - r.bottom, 0, h * .5)); if (precedent) voile = Math.max(voile, doux(r.top, 0, h * .5));
    if (!c.ne) c.ne = maintenant; voile = Math.max(voile, 1 - doux((maintenant - c.ne) / 900));
    finition.uniforms.voile.value = voile; finition.uniforms.t.value = calme.matches ? 0 : temps % 10;
    passe.scene = m.scene; eclat.strength = m.eclat; suite.render(dt); window.foundry.apres?.();

    // Trop lent : on baisse la finesse, jamais le contenu. Un téléphone en économie d'énergie se limite à 30 images par seconde : ce n'est pas de la lenteur.
    if (brut < 200) { cadence += (brut - cadence) * .05; if (++mesures > 70) { mesures = 0; if (cadence > lent && finesse > .8) { finesse = Math.max(.8, finesse * .82); aTailler = true; } } }
  }
  new ResizeObserver(() => { if (toile.clientWidth !== L || toile.clientHeight !== H) aTailler = true; }).observe(toile); requestAnimationFrame(image);
  // Pour les captures : aller à un chapitre et y figer l'avancée.
  window.foundry = { chapitres, charger, rendu, get finesse() { return finesse; }, get cadence() { return cadence; } };
}
