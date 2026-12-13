import * as THREE from 'three';
import { GALAXIES, NEBULAE, PLANETS, MOON, ASTEROIDS } from './catalog';
import { buildGalaxy, buildNebula, mulberry32, hashString } from './galaxyModels';
import namedStars from './namedStars.json';
import * as GLSL from './shaders';

// A pixel-art map of real space that the camera flies through.
//
// World units are parsecs with the Sun at the origin. Everything has a true
// 3D position: 41k catalogue stars, nebulae, galaxies, and the planets for
// today's date. Because distances span fourteen orders of magnitude, nothing
// is drawn at its literal coordinates. Each frame every object is projected
// onto a shell around the camera, at the direction and angular size it would
// have from the camera's current position, so the view is always correct for
// where you are. The scene renders at low resolution and is posterised with
// ordered dither.

const DEG = Math.PI / 180;
const AU = 4.84814e-6;   // parsecs
const LY = 0.306601;     // parsecs
const R_DOME = 50;
const R_STAR = 40;
const R_EXT = 30;
const R_SPRITE = 20;
const FULL_PX = 77;      // on-screen radius at which a model is drawn 1:1
const Z_UP = new THREE.Vector3(0, 0, 1);
const ORIGIN = new THREE.Vector3(0, 0, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const OBLIQUITY = 23.439 * DEG;
const ECLIPTIC_NORTH = new THREE.Vector3(0, -Math.sin(OBLIQUITY), Math.cos(OBLIQUITY));

const NO_DRAG_TARGETS = 'a,button,input,textarea,select,label,video,img,svg,canvas,iframe,h1,h2,h3,h4,h5,h6,p,span,li,code,pre,[role="button"],[contenteditable="true"]';

export function dirFromRaDec(raDeg, decDeg, out = new THREE.Vector3()) {
  const a = raDeg * DEG;
  const d = decDeg * DEG;
  return out.set(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d));
}

const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function formatDistance(pc) {
  const ly = pc / LY;
  if (ly < 0.01) return `${(pc / AU).toFixed(pc / AU < 10 ? 2 : 1)} AU`;
  if (ly < 1000) return `${ly.toFixed(ly < 10 ? 1 : 0)} ly`;
  if (ly < 1e6) return `${Math.round(ly).toLocaleString()} ly`;
  return `${(ly / 1e6).toFixed(ly < 1e7 ? 1 : 0)} million ly`;
}

// B-V colour index to a slightly saturated display colour.
const BV_TABLE = [
  [-0.4, 0.56, 0.68, 1.0], [0.0, 0.76, 0.84, 1.0], [0.3, 0.96, 0.96, 1.0], [0.6, 1.0, 0.94, 0.82],
  [1.0, 1.0, 0.8, 0.56], [1.5, 1.0, 0.64, 0.36], [2.0, 1.0, 0.5, 0.26],
];
function bvColor(bv) {
  const t = BV_TABLE;
  if (bv <= t[0][0]) return t[0].slice(1);
  for (let i = 1; i < t.length; i++) {
    if (bv <= t[i][0]) {
      const k = (bv - t[i - 1][0]) / (t[i][0] - t[i - 1][0]);
      return [1, 2, 3].map((j) => t[i - 1][j] + (t[i][j] - t[i - 1][j]) * k);
    }
  }
  return t[t.length - 1].slice(1);
}

const additive = (extra) => ({
  transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, ...extra,
});
const opaque = (extra) => ({ transparent: true, depthTest: false, depthWrite: false, ...extra });

// Reorder star points randomly so drawing only the first N is a fair sample.
function shuffled(s, seed) {
  const n = s.size.length;
  const rng = mulberry32(seed);
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = order[i]; order[i] = order[j]; order[j] = t;
  }
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const size = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = order[i];
    pos.set(s.pos.subarray(k * 3, k * 3 + 3), i * 3);
    col.set(s.col.subarray(k * 3, k * 3 + 3), i * 3);
    size[i] = s.size[k];
  }
  return { pos, col, size };
}

export default class SpaceScene {
  constructor(canvas, { onInfo, onHover, starsUrl, interactive = true, brightness = 1 } = {}) {
    this.canvas = canvas;
    this.onInfo = onInfo || (() => {});
    this.onHover = onHover || (() => {});
    this.hovered = null;
    this.explore = false;
    this.lastHover = 0;
    this.interactive = interactive;
    this.brightness = brightness;
    this.disposed = false;
    this.time = 0;
    this.lastFrame = 0;
    this.reducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setClearColor(0x000000, 1);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);

    this.target = new THREE.WebGLRenderTarget(4, 4, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false,
    });
    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postMaterial = new THREE.ShaderMaterial({
      vertexShader: GLSL.POST_VERT,
      fragmentShader: GLSL.POST_FRAG,
      uniforms: { tScene: { value: this.target.texture }, uBright: { value: 0 }, uLevels: { value: 12 } },
      depthTest: false,
      depthWrite: false,
    });
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMaterial));

    this.shared = { uTime: { value: 0 }, uOne: { value: 1 } };

    // Where the camera is (parsecs) and how it is oriented. The orientation
    // is a free quaternion with no fixed "up", so looking around never hits
    // a pole: keep dragging and the view simply carries on over the top.
    this.cam = new THREE.Vector3(0, 0, 0);
    this.quat = new THREE.Quaternion();
    this.baseFov = 50;
    this.scrollOffset = 0;
    this.tracking = null;
    this.travel = null;
    this.current = null;
    this.started = false;
    this.pendingId = null;

    this.places = new Map();
    this.placeList = [];
    this.sprites = [];
    this.extended = [];

    this.resize();
    this.buildDome();
    this.buildBackdrop();
    this.buildSolarSystem();
    this.buildDeepSky();
    this.buildDots();
    this.buildMeteor();
    this.loadStars(starsUrl);
    this.bind();

    this.frame = this.frame.bind(this);
    this.raf = requestAnimationFrame(this.frame);
  }

  setExplore(on) {
    this.explore = !!on;
    if (!on && this.drag && this.onUp) this.drag = null;
  }

  addPlace(place) {
    this.places.set(place.id, place);
    this.placeList.push(place);
    return place;
  }

  // ------------------------------------------------------------ static sky
  // The Milky Way as a band across the sky: how it looks from inside it.
  buildDome() {
    const pole = dirFromRaDec(192.85948, 27.12825);
    const center = dirFromRaDec(266.40499, -28.93617);
    this.galacticPole = pole;
    this.galacticCenter = center;
    this.domeUniforms = {
      uPole: { value: pole },
      uCenter: { value: center },
      uGalY: { value: new THREE.Vector3().crossVectors(pole, center).normalize() },
      uGain: { value: 0.8 },
    };
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(R_DOME, 48, 24),
      new THREE.ShaderMaterial({
        vertexShader: GLSL.DOME_VERT,
        fragmentShader: GLSL.DOME_FRAG,
        uniforms: this.domeUniforms,
        side: THREE.BackSide,
        depthTest: false,
        depthWrite: false,
      }),
    );
    dome.renderOrder = 0;
    dome.frustumCulled = false;
    this.scene.add(dome);
    this.dome = dome;
  }

  // Faint, anonymous distant galaxies so intergalactic space is not pure
  // black. These are generated, not catalogued, and are effectively at infinity.
  buildBackdrop() {
    const n = 1500;
    const rng = mulberry32(99);
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const z = rng() * 2 - 1;
      const a = rng() * Math.PI * 2;
      const s = Math.sqrt(1 - z * z);
      pos.set([s * Math.cos(a) * R_DOME * 0.98, s * Math.sin(a) * R_DOME * 0.98, z * R_DOME * 0.98], i * 3);
      const k = 0.07 + Math.pow(rng(), 3) * 0.16;
      const warm = rng();
      col.set([k * (0.8 + 0.2 * warm), k * 0.85, k * (1.0 - 0.3 * warm)], i * 3);
      size[i] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const pts = new THREE.Points(geo, new THREE.ShaderMaterial(additive({
      vertexShader: GLSL.TRAIL_VERT,
      fragmentShader: GLSL.GALAXY_FRAG,
      uniforms: { uScale: this.shared.uOne, uFade: this.shared.uOne },
    })));
    pts.frustumCulled = false;
    pts.renderOrder = 0.5;
    this.scene.add(pts);
  }

  loadStars(url) {
    fetch(url)
      .then((r) => { if (!r.ok) throw new Error(`stars ${r.status}`); return r.arrayBuffer(); })
      .then((buf) => {
        if (this.disposed) return;
        const n = new DataView(buf).getUint32(0, true);
        const ra = new Uint16Array(buf.slice(4, 4 + n * 2));
        const dec = new Int16Array(buf.slice(4 + n * 2, 4 + n * 4));
        const dist = new Uint16Array(buf.slice(4 + n * 4, 4 + n * 6));
        const abs = new Uint8Array(buf, 4 + n * 6, n);
        const ci = new Uint8Array(buf, 4 + n * 7, n);
        const pos = new Float32Array(n * 3);
        const col = new Float32Array(n * 3);
        const mags = new Float32Array(n);
        const seeds = new Float32Array(n);
        const rng = mulberry32(7);
        for (let i = 0; i < n; i++) {
          const a = (ra[i] / 65536) * Math.PI * 2;
          const d = (dec[i] / 32767) * Math.PI * 0.5;
          const r = Math.pow(10, dist[i] / 5000 - 6);
          pos[i * 3] = Math.cos(d) * Math.cos(a) * r;
          pos[i * 3 + 1] = Math.cos(d) * Math.sin(a) * r;
          pos[i * 3 + 2] = Math.sin(d) * r;
          const c = bvColor(ci[i] / 100 - 0.5);
          const grey = (c[0] + c[1] + c[2]) / 3;
          for (let j = 0; j < 3; j++) col[i * 3 + j] = Math.max(0, Math.min(1, grey + (c[j] - grey) * 1.5));
          mags[i] = abs[i] / 10 - 12;
          seeds[i] = rng();
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
        geo.setAttribute('aAbs', new THREE.BufferAttribute(mags, 1));
        geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
        this.starUniforms = { uTime: this.shared.uTime, uCam: { value: new THREE.Vector3() }, uShell: { value: R_STAR } };
        const stars = new THREE.Points(geo, new THREE.ShaderMaterial(additive({
          vertexShader: GLSL.STAR_VERT,
          fragmentShader: GLSL.STAR_FRAG,
          uniforms: this.starUniforms,
        })));
        stars.frustumCulled = false;
        stars.renderOrder = 1;
        this.scene.add(stars);
        this.stars = stars;

        // Named stars become places you can fly to, at exactly the position
        // of their catalogue point.
        namedStars.forEach((s) => {
          if (!s.pc || s.i == null || s.i >= n) return;
          const bits = [s.spect ? `Class ${s.spect} star` : 'Star', s.con || null];
          this.addPlace({
            id: `star:${s.name}`,
            name: s.name,
            kind: 'star',
            info: bits.filter(Boolean).join(' · '),
            pos: new THREE.Vector3(pos[s.i * 3], pos[s.i * 3 + 1], pos[s.i * 3 + 2]),
            radius: 0.0006,
            viewAngle: 6,
            abs: s.abs,
            color: bvColor(s.ci),
          });
        });
        if (this.pendingId) {
          const id = this.pendingId;
          this.pendingId = null;
          this.goTo(id);
        }
      })
      .catch((err) => {
        // The scene still works without the catalogue, just with fewer stars.
        console.warn('Space background: star catalogue failed to load', err);
        if (this.pendingId) { this.pendingId = null; this.goTo('earth'); }
      });
  }

  // ------------------------------------------------------- the solar system
  buildSolarSystem() {
    const days = Date.now() / 86400000 + 2440587.5 - 2451545.0;
    const ecliptic = (a, lonDeg, zAU = 0) => {
      const L = lonDeg * DEG;
      const x = a * Math.cos(L);
      const y = a * Math.sin(L);
      return new THREE.Vector3(
        x,
        y * Math.cos(OBLIQUITY) - zAU * Math.sin(OBLIQUITY),
        y * Math.sin(OBLIQUITY) + zAU * Math.cos(OBLIQUITY),
      ).multiplyScalar(AU);
    };
    // Park on the sunlit side of a body, off to one side, so it shows a phase.
    const litSide = (pos) => () => {
      const toSun = pos.clone().negate().normalize();
      const side = new THREE.Vector3().crossVectors(toSun, ECLIPTIC_NORTH).normalize();
      return toSun.multiplyScalar(0.55).addScaledVector(side, 0.75).addScaledVector(ECLIPTIC_NORTH, 0.25).normalize();
    };
    this.spriteGeometry = new THREE.PlaneGeometry(2, 2);

    const sun = this.addPlace({
      id: 'sun', name: 'The Sun', kind: 'star', info: 'Class G2V star · 1.39 million km across',
      pos: new THREE.Vector3(0, 0, 0), radius: 0.02 * AU, viewAngle: 7, abs: 4.85, color: [1.0, 0.9, 0.62], local: true,
    });
    this.sunSprite = this.addStarSprite(sun);

    const planetSprite = (p, place) => {
      const extent = p.ring ? 2.45 : 1.0;
      const material = new THREE.ShaderMaterial(opaque({
        vertexShader: GLSL.SPRITE_VERT,
        fragmentShader: GLSL.PLANET_FRAG,
        uniforms: {
          uPix: { value: 16 },
          uExtent: { value: extent },
          uLight: { value: new THREE.Vector3(0, 0, 1) },
          uType: { value: p.type },
          uColA: { value: new THREE.Vector3(...p.colA) },
          uColB: { value: new THREE.Vector3(...p.colB) },
          uBands: { value: p.bands || 0 },
          uSpot: { value: p.spot || 0 },
          uRing: { value: p.ring || 0 },
          uCaps: { value: p.caps || 0 },
          uTime: this.shared.uTime,
          uSpin: { value: p.spin },
          uTilt: { value: p.tilt },
          uSeed: { value: (hashString(p.id) % 1000) / 50 },
          uFade: this.shared.uOne,
        },
      }));
      this.addSprite(place, material, extent, true);
    };

    PLANETS.forEach((p) => {
      const pos = ecliptic(p.a, p.L0 + p.n * days);
      const place = this.addPlace({
        id: p.id, name: p.name, kind: 'body', info: p.info, pos, radius: p.r * AU, viewAngle: p.ring ? 5 : 8, local: true,
        standoff: litSide(pos),
      });
      planetSprite(p, place);
    });

    const earth = this.places.get('earth');
    const moonPos = earth.pos.clone().add(ecliptic(0.06, 218.32 + 13.176396 * days, 0.004));
    planetSprite(MOON, this.addPlace({
      id: MOON.id, name: MOON.name, kind: 'body', info: MOON.info, pos: moonPos, radius: MOON.r * AU, viewAngle: 7, local: true,
      standoff: litSide(moonPos),
    }));

    ASTEROIDS.forEach((a) => {
      const h = hashString(a.id);
      const pos = ecliptic(a.a, (h % 360) + (0.9856 / Math.pow(a.a, 1.5)) * days, ((h >> 9) % 100) / 100 * 0.2 - 0.1);
      const place = this.addPlace({
        id: a.id, name: a.name, kind: 'body', info: a.info, pos, radius: 0.012 * AU, viewAngle: 6, local: true,
        standoff: litSide(pos),
      });
      const material = new THREE.ShaderMaterial(opaque({
        vertexShader: GLSL.SPRITE_VERT,
        fragmentShader: GLSL.ASTEROID_FRAG,
        uniforms: {
          uPix: { value: 6 },
          uLight: { value: new THREE.Vector3(0, 0, 1) },
          uTime: this.shared.uTime,
          uSpin: { value: 0.15 + (h % 7) * 0.05 },
          uSeed: { value: (h % 500) / 10 },
          uFade: this.shared.uOne,
        },
      }));
      this.addSprite(place, material, 1, true);
    });

    // A comet inbound past Mars. Its tails point straight away from the Sun.
    const cometPos = ecliptic(1.75, PLANETS[1].L0 + PLANETS[1].n * days + 50, 0.3);
    const comet = this.addPlace({
      id: 'comet', name: 'Comet', kind: 'comet', info: 'Blue ion tail and curved dust tail, both pointing away from the Sun',
      pos: cometPos, radius: 0.32 * AU, viewAngle: 10, local: true, standoff: litSide(cometPos),
    });
    this.addExtended({
      place: comet,
      unit: AU,
      quat: new THREE.Quaternion(),
      dotColor: null,
      build: () => this.cometData(cometPos),
    });

    // A reusable close-up disc for whichever other star we are visiting.
    this.guestSprite = this.addStarSprite(null);
  }

  addSprite(place, material, extent, lit) {
    const mesh = new THREE.Mesh(this.spriteGeometry, material);
    mesh.up.copy(Z_UP);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    mesh.visible = false;
    this.scene.add(mesh);
    const sprite = { place, mesh, material, extent, lit };
    this.sprites.push(sprite);
    return sprite;
  }

  addStarSprite(place) {
    const material = new THREE.ShaderMaterial(opaque({
      vertexShader: GLSL.SPRITE_VERT,
      fragmentShader: GLSL.SUN_FRAG,
      uniforms: {
        uPix: { value: 16 },
        uExtent: { value: 3 },
        uColor: { value: new THREE.Vector3(...(place ? place.color : [1, 1, 1])) },
        uTime: this.shared.uTime,
        uSeed: { value: 3 },
        uFade: this.shared.uOne,
      },
    }));
    return this.addSprite(place, material, 3, false);
  }

  cometData(cometPos) {
    const rng = mulberry32(4242);
    const away = cometPos.clone().normalize();
    const side = new THREE.Vector3().crossVectors(away, ECLIPTIC_NORTH).normalize();
    const up = new THREE.Vector3().crossVectors(side, away).normalize();
    const pos = [];
    const col = [];
    const size = [];
    const g = () => {
      const u = Math.max(1e-9, rng());
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(Math.PI * 2 * rng());
    };
    const add = (along, across, lift, c, k, s = 1) => {
      const v = away.clone().multiplyScalar(along).addScaledVector(side, across).addScaledVector(up, lift);
      pos.push(v.x, v.y, v.z);
      col.push(c[0] * k, c[1] * k, c[2] * k);
      size.push(s);
    };
    for (let i = 0; i < 110; i++) add(g() * 0.01, g() * 0.01, g() * 0.01, [0.7, 1.0, 0.85], 0.5); // coma
    add(0, 0, 0, [1, 1, 1], 1.0, 2);
    for (let i = 0; i < 480; i++) { // straight blue ion tail
      const t = Math.pow(rng(), 0.8);
      add(t * 0.3, g() * 0.006 * (1 + 2 * t), g() * 0.006 * (1 + 2 * t), [0.4, 0.62, 1.0], 0.42 * (1 - t));
    }
    for (let i = 0; i < 700; i++) { // broad dust tail, curving back along the orbit
      const t = Math.pow(rng(), 0.75);
      add(t * 0.22, 0.1 * t * t + g() * 0.025 * t, g() * 0.012 * t, [1.0, 0.9, 0.68], 0.34 * (1 - t));
    }
    return {
      stars: { pos: new Float32Array(pos), col: new Float32Array(col), size: new Float32Array(size) },
      dust: { pos: new Float32Array(0), alpha: new Float32Array(0) },
      companions: null, edgeOn: false, markers: [],
    };
  }

  // ------------------------------------------------- galaxies and nebulae
  buildDeepSky() {
    const small = this.lowW * this.lowH < 120000;
    const count = small ? 22000 : 34000;
    const dotFor = { spiral: [0.8, 0.86, 1.0], elliptical: [1.0, 0.85, 0.6], ring: [0.7, 0.8, 1.0], merger: [0.8, 0.85, 1.0], starburst: [1.0, 0.8, 0.75], irregular: [0.75, 0.82, 1.0], globular: [1.0, 0.92, 0.75] };

    GALAXIES.forEach((def) => {
      const dir = dirFromRaDec(def.ra, def.dec);
      let pos = dir.clone().multiplyScalar(def.ly * LY);
      // Orientation as measured from Earth: face us, then position angle, then tilt.
      const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(ORIGIN, dir, Z_UP));
      let pa = def.pa * DEG;
      let tilt = def.tilt * DEG;
      let standoff;
      let unit = def.radiusLy * LY;
      const isMW = def.id === 'milky_way';
      let data = null;
      if (isMW) {
        // Fit the model so its "Sun" marker lands exactly on the real Sun.
        data = buildGalaxy(def, count);
        const m = data.markers[0];
        const phi = Math.atan2(m.y, m.x);
        const pole = this.galacticPole;
        const toSun = this.galacticCenter.clone().negate();
        toSun.addScaledVector(pole, -toSun.dot(pole)).normalize();
        const X = toSun.clone().multiplyScalar(Math.cos(phi)).addScaledVector(new THREE.Vector3().crossVectors(pole, toSun), -Math.sin(phi));
        const Y = new THREE.Vector3().crossVectors(pole, X);
        quat.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, pole));
        pa = 0;
        tilt = 0;
        const sunR = 8200;
        unit = sunR / Math.hypot(m.x, m.y);
        pos = toSun.clone().multiplyScalar(-sunR);
        standoff = () => pole.clone().multiplyScalar(0.78).addScaledVector(toSun, 0.62).normalize();
      }
      const place = this.addPlace({
        id: def.id, name: def.name, kind: 'galaxy', pos, radius: unit, viewAngle: def.view, standoff,
        info: isMW ? `${def.kind} · our galaxy, about 100,000 ly across` : `${def.kind} · ${def.constellation}`,
        fixedInfo: isMW,
      });
      this.addExtended({
        place, unit, quat, pa, tilt, isMW,
        tiltGain: isMW ? 1 : 1 - 0.45 * Math.sin(def.tilt * DEG) ** 2,
        dotColor: dotFor[def.model.type] || dotFor.spiral,
        build: () => data || buildGalaxy(def, count),
      });
    });

    NEBULAE.forEach((def) => {
      const dir = dirFromRaDec(def.ra, def.dec);
      const place = this.addPlace({
        id: def.id, name: def.name, kind: 'nebula', info: `${def.kind} · ${def.constellation}`,
        pos: dir.clone().multiplyScalar(def.ly * LY), radius: def.radiusLy * LY, viewAngle: 11,
      });
      this.addExtended({
        place,
        unit: def.radiusLy * LY,
        quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(ORIGIN, dir, Z_UP)),
        tiltGain: 2.4,
        dotColor: def.colA,
        build: () => buildNebula(def),
      });
    });
  }

  addExtended(e) {
    this.extended.push({ pa: 0, tilt: 0, tiltGain: 1, isMW: false, root: null, ...e });
  }

  // Build the particle model for an extended object the first time it is needed.
  realise(e) {
    const data = e.build();
    const root = new THREE.Group();
    root.quaternion.copy(e.quat);
    const paGroup = new THREE.Group();
    paGroup.rotation.z = e.pa;
    const tiltGroup = new THREE.Group();
    tiltGroup.rotation.y = e.tilt;
    root.add(paGroup);
    paGroup.add(tiltGroup);

    e.uniforms = { uPx: { value: 1 }, uGain: { value: 1 } };
    const starMat = new THREE.ShaderMaterial(additive({
      vertexShader: GLSL.GALAXY_VERT,
      fragmentShader: GLSL.GALAXY_FRAG,
      uniforms: e.uniforms,
    }));
    e.points = [];
    const pointsFrom = (src) => {
      const s = shuffled(src, hashString(e.place.id));
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(s.col, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(s.size, 1));
      const pts = new THREE.Points(geo, starMat);
      pts.frustumCulled = false;
      pts.renderOrder = 2;
      e.points.push(pts);
      return pts;
    };
    tiltGroup.add(pointsFrom(data.stars));
    if (data.companions) paGroup.add(pointsFrom(data.companions));

    e.dust = null;
    if (data.dust.pos.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(data.dust.pos, 3));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(data.dust.alpha, 1));
      e.dustUniforms = { uPx: e.uniforms.uPx, uFade: { value: 1 }, uEdge: { value: data.edgeOn ? 1 : 0 } };
      e.dust = new THREE.Points(geo, new THREE.ShaderMaterial(opaque({
        vertexShader: GLSL.DUST_VERT,
        fragmentShader: GLSL.DUST_FRAG,
        uniforms: e.dustUniforms,
      })));
      e.dust.frustumCulled = false;
      e.dust.renderOrder = 3;
      tiltGroup.add(e.dust);
    }

    // The Sun's blinking "you are here" marker inside the Milky Way model.
    (data.markers || []).forEach((m) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([m.x, m.y, m.z]), 3));
      const marker = new THREE.Points(geo, new THREE.ShaderMaterial(additive({
        vertexShader: GLSL.MARKER_VERT,
        fragmentShader: GLSL.MARKER_FRAG,
        uniforms: { uTime: this.shared.uTime },
      })));
      marker.frustumCulled = false;
      marker.renderOrder = 4;
      tiltGroup.add(marker);
    });

    root.visible = false;
    this.scene.add(root);
    e.root = root;
  }

  // One point per distant galaxy or nebula, for when it is too small to model.
  buildDots() {
    const n = this.extended.length;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
    this.dots = new THREE.Points(geo, new THREE.ShaderMaterial(additive({
      vertexShader: GLSL.TRAIL_VERT,
      fragmentShader: GLSL.GALAXY_FRAG,
      uniforms: { uScale: this.shared.uOne, uFade: this.shared.uOne },
    })));
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 1.5;
    this.scene.add(this.dots);
  }

  buildMeteor() {
    const n = 14;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
    this.meteor = new THREE.Points(geo, new THREE.ShaderMaterial(additive({
      vertexShader: GLSL.TRAIL_VERT,
      fragmentShader: GLSL.GALAXY_FRAG,
      uniforms: { uScale: this.shared.uOne, uFade: this.shared.uOne },
    })));
    this.meteor.frustumCulled = false;
    this.meteor.renderOrder = 6;
    this.meteor.visible = false;
    this.scene.add(this.meteor);
    this.meteorState = { next: 4 + Math.random() * 6, t: 0, active: false, from: new THREE.Vector3(), to: new THREE.Vector3() };
  }

  // ---------------------------------------------------------------- travel
  // Fly to a place by id. The first call jumps there; later calls travel.
  goTo(id) {
    const place = this.places.get(id);
    if (!place) {
      // Named stars only exist once the catalogue has loaded.
      if (typeof id === 'string' && id.startsWith('star:') && !this.stars) this.pendingId = id;
      else if (!this.started) this.goTo('earth');
      return;
    }
    if (place === this.current) {
      // Clicking where we already are (or are headed) re-centres it.
      this.tracking = place;
      return;
    }

    if (place.kind === 'star' && place.id !== 'sun') {
      this.guestSprite.place = place;
      this.guestSprite.material.uniforms.uColor.value.set(...place.color);
      this.guestSprite.material.uniforms.uSeed.value = (hashString(place.id) % 100) / 10;
    }

    const offset = new THREE.Vector3().subVectors(this.cam, place.pos);
    let d0 = offset.length();
    const u0 = d0 > 1e-12 ? offset.divideScalar(d0) : new THREE.Vector3(0.8, 0.5, 0.33).normalize();
    // Arrive from the side we came from, unless the place has a better angle.
    const u1 = place.standoff ? place.standoff() : u0.clone();
    const d1 = place.radius / Math.tan(place.viewAngle * DEG);
    if (d0 < 1e-12) d0 = d1;

    this.current = place;
    this.tracking = place;
    this.faceDir = null;
    if (!this.started) {
      this.started = true;
      this.cam.copy(place.pos).addScaledVector(u1, d1);
      this.travel = null;
      // Start level with the celestial equator, then settle on the target.
      const toPlace = new THREE.Vector3().subVectors(place.pos, this.cam).normalize();
      this.quat.setFromRotationMatrix(new THREE.Matrix4().lookAt(ORIGIN, toPlace, Z_UP));
      this.turnToward(this.aimAt(place), 1);
    } else {
      const span = Math.abs(Math.log10(d0 / d1));
      this.travel = {
        place, u0, u1, l0: Math.log(d0), l1: Math.log(d1), t: 0,
        duration: Math.min(6.5, 2.6 + 0.28 * span + 1.2 * u0.angleTo(u1)),
      };
    }
    this.announce();
  }

  // Clicking empty sky: fly that way. The step is sized by what lies in that
  // direction (most of the way to the nearest catalogued thing near the line
  // of sight), so the same click works between planets or between galaxies,
  // and repeated clicks reach objects too far away to pick out at first.
  flyToward(x, y) {
    if (!this.started) return;
    const dir = new THREE.Vector3((x / window.innerWidth) * 2 - 1, 1 - (y / window.innerHeight) * 2, 0.5)
      .unproject(this.camera).normalize();
    const rel = new THREE.Vector3();
    const cone = Math.cos(20 * DEG);
    let ahead = Infinity;
    let nearest = Infinity;
    this.placeList.forEach((place) => {
      rel.subVectors(place.pos, this.cam);
      const d = rel.length();
      if (d < place.radius * 1.5) return;
      nearest = Math.min(nearest, d);
      if (rel.dot(dir) / d > cone) ahead = Math.min(ahead, d);
    });
    const step = Math.max(2 * AU, ahead < Infinity ? ahead * 0.7 : nearest * 4);
    this.current = null;
    this.tracking = null;
    this.faceDir = dir;
    this.travel = {
      free: true, from: this.cam.clone(), to: this.cam.clone().addScaledVector(dir, step), t: 0, duration: 2.4,
    };
    const earth = this.places.get('earth');
    this.onInfo({
      id: null, title: 'Open space', home: false,
      subtitle: `${formatDistance(this.travel.to.distanceTo(earth ? earth.pos : ORIGIN))} from Earth`,
    });
  }

  forward(q = this.quat) {
    return new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  }

  // The direction to face so that a place sits right of centre on wide
  // screens (clear of the page's main column), allowing for scroll tilt.
  aimAt(place) {
    const dir = new THREE.Vector3().subVectors(place.pos, this.cam);
    if (dir.lengthSq() < 1e-30) return this.forward();
    dir.normalize();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat);
    const wide = Math.min(1, Math.max(0, this.camera.aspect - 0.9));
    return this.offsetDir(dir, -10 * wide, -1.5 - this.scrollOffset / DEG, up);
  }

  // Turn the camera a fraction of the way toward facing `dir`, by the
  // shortest rotation from wherever it is looking now.
  turnToward(dir, amount) {
    const q = this.tmpTurn || (this.tmpTurn = new THREE.Quaternion());
    q.setFromUnitVectors(this.forward(), dir).multiply(this.quat);
    this.quat.slerp(q, amount).normalize();
  }

  // Direction `ax` degrees to the right and `ay` degrees up from `dir`.
  offsetDir(dir, ax, ay, upRef = Z_UP) {
    const right = new THREE.Vector3().crossVectors(dir, upRef);
    if (right.lengthSq() < 1e-8) right.crossVectors(dir, Math.abs(dir.x) < 0.9 ? X_AXIS : Y_AXIS);
    right.normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    return dir.clone()
      .addScaledVector(right, Math.tan(ax * DEG))
      .addScaledVector(up, Math.tan(ay * DEG))
      .normalize();
  }

  announce() {
    const p = this.current;
    if (!p) return;
    const earth = this.places.get('earth');
    const far = earth ? p.pos.distanceTo(earth.pos) : p.pos.length();
    const bits = [p.info];
    if (p.id !== 'earth' && !p.fixedInfo) bits.splice(1, 0, `${formatDistance(far)} from Earth`);
    this.onInfo({ id: p.id, title: p.name, subtitle: bits.join(' · '), home: p.id === 'earth' });
  }

  // ----------------------------------------------------------------- sizing
  resize() {
    const W = Math.max(1, window.innerWidth);
    const H = Math.max(1, window.innerHeight);
    this.pixel = Math.max(2, Math.min(4, Math.round(H / 360)));
    this.lowW = Math.ceil(W / this.pixel);
    this.lowH = Math.ceil(H / this.pixel);
    this.renderer.setSize(this.lowW, this.lowH, false);
    this.target.setSize(this.lowW, this.lowH);
    this.camera.aspect = this.lowW / this.lowH;
    // Keep a sensible horizontal field on tall phone screens.
    this.baseFov = this.camera.aspect >= 1
      ? 50
      : Math.min(76, (2 * Math.atan(Math.tan(18 * DEG) / this.camera.aspect)) / DEG);
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  pxPerRad() {
    return (this.lowH / 2) / Math.tan((this.baseFov * DEG) / 2);
  }

  // ------------------------------------------------------------ interaction
  bind() {
    this.onResize = () => this.resize();
    this.onScroll = () => {
      const y = window.scrollY || 0;
      // Scrolling down tips the camera down a little: slow parallax.
      this.scrollTarget = -Math.min(22, (y / Math.max(1, window.innerHeight)) * 2.6) * DEG;
    };
    this.scrollTarget = 0;
    window.addEventListener('resize', this.onResize);
    window.addEventListener('scroll', this.onScroll, { passive: true });
    this.onScroll();
    this.scrollOffset = this.scrollTarget;
    if (!this.interactive) return;

    this.drag = null;
    this.onDown = (e) => {
      // A mouse always works; touch only steers while the page is hidden.
      if (e.pointerType === 'mouse' ? e.button !== 0 : !this.explore || !e.isPrimary) return;
      if (!this.isSky(e.target)) return;
      this.drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
    };
    this.onMove = (e) => {
      const d = this.drag;
      if (!d) {
        this.hover(e);
        return;
      }
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return;
        d.moved = true;
        this.tracking = null;
        this.setHovered(null);
        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
        const sel = window.getSelection && window.getSelection();
        if (sel && sel.removeAllRanges) sel.removeAllRanges();
      }
      d.x = e.clientX;
      d.y = e.clientY;
      // Grab-and-pull: the sky follows the cursor, so the camera turns the
      // opposite way, about its own current axes. Nothing is clamped.
      const k = 1 / (this.pixel * this.pxPerRad());
      const tilt = new THREE.Quaternion().setFromAxisAngle(X_AXIS, this.scrollOffset);
      const turn = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, dx * k)
        .multiply(new THREE.Quaternion().setFromAxisAngle(X_AXIS, dy * k));
      this.quat.multiply(tilt).multiply(turn).multiply(tilt.invert()).normalize();
    };
    this.onUp = (e) => {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      if (d.moved) {
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        return;
      }
      const place = this.pick(e.clientX, e.clientY);
      this.setHovered(null);
      if (place) this.goTo(place.id);
      else this.flyToward(e.clientX, e.clientY);
    };
    this.onKey = (e) => {
      if (e.key === 'Escape') this.goTo('earth');
    };
    window.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    window.addEventListener('keydown', this.onKey);
  }

  // True when a pointer target is bare background: not a control, not text,
  // and not sitting on a panel that hides the sky.
  isSky(t) {
    if (!t || !t.closest || t.closest(NO_DRAG_TARGETS)) return false;
    const root = this.canvas.parentElement;
    for (let el = t; el && el !== document.documentElement; el = el.parentElement) {
      if (root && el.contains(root)) break;
      const cs = window.getComputedStyle(el);
      const m = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor || '');
      if (m) {
        const parts = m[1].split(',').map(parseFloat);
        if ((parts.length > 3 ? parts[3] : 1) > 0.35) return false;
      }
      if (cs.backdropFilter && cs.backdropFilter !== 'none') return false;
    }
    return true;
  }

  // Screen position (CSS px) of a direction, or null if behind the camera.
  project(dir) {
    const v = this.tmpProject || (this.tmpProject = new THREE.Vector3());
    v.copy(dir).multiplyScalar(10).project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  }

  // Show what a click would travel to while the mouse moves over the sky.
  hover(e) {
    if (e.pointerType !== 'mouse') return;
    const now = performance.now();
    if (now - this.lastHover < 70) return;
    this.lastHover = now;
    this.setHovered(this.started && this.isSky(e.target) ? this.pick(e.clientX, e.clientY) : null);
  }

  setHovered(place) {
    if (place === this.hovered) return;
    this.hovered = place;
    document.body.style.cursor = place ? 'pointer' : '';
    this.onHover(place ? place.name : null);
  }

  // Find what is under the cursor, judged from where the camera is right now.
  pick(x, y) {
    const pxPerRad = this.pxPerRad();
    const cssPerRad = this.pixel * pxPerRad;
    const rel = new THREE.Vector3();
    let brightStar = null;
    let faintStar = null;
    let object = null;

    this.placeList.forEach((place) => {
      if (place === this.current && this.tracking === place) return;
      rel.subVectors(place.pos, this.cam);
      const d = rel.length();
      // Nothing to click on if we are at, or inside, the object.
      if (d < 1e-15 || d < place.radius) return;
      const ang = Math.atan(place.radius / d);
      const p = this.project(rel.divideScalar(d));
      if (!p) return;
      const dist = Math.hypot(p.x - x, p.y - y);
      const rpx = ang * pxPerRad;

      if (place.kind === 'star' && rpx < 1.5) {
        // A star seen as a point: clickable if it is visible from here.
        const mag = place.abs + 5 * Math.log10(d) - 5;
        if (mag > 6.5 || dist > 12) return;
        if (mag < 3 && (!brightStar || mag < brightStar.mag)) brightStar = { place, mag };
        else if (!faintStar || mag < faintStar.mag) faintStar = { place, mag };
        return;
      }
      // Solar-system bodies and nebulae vanish once they are sub-pixel.
      if ((place.local || place.kind === 'nebula') && rpx < 0.4) return;
      if (dist > Math.max(ang * cssPerRad, 16)) return;
      if (!object || ang < object.ang) object = { place, ang };
    });

    const hit = brightStar || object || faintStar;
    return hit ? hit.place : null;
  }

  // ------------------------------------------------------------------ frame
  frame(now) {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const elapsed = (now - this.lastFrame) / 1000;
    if (elapsed < 1 / 34) return; // ~30 fps is plenty for pixel art
    const dt = Math.min(0.1, elapsed);
    this.lastFrame = now;
    if (!this.started) return;
    if (!this.reducedMotion) this.time += dt;
    const t = this.time;
    this.shared.uTime.value = t;
    const bright = this.postMaterial.uniforms.uBright;
    bright.value = Math.min(this.brightness, bright.value + Math.min(0.5, elapsed) / 1.2);

    // Travel: close the distance to the destination exponentially, so the
    // same motion works across a few AU or a hundred million light years.
    if (this.travel) {
      const tr = this.travel;
      tr.t = Math.min(1, tr.t + dt / (this.reducedMotion ? 0.01 : tr.duration));
      const e = tr.t * tr.t * tr.t * (tr.t * (tr.t * 6 - 15) + 10);
      if (tr.free) {
        this.cam.copy(tr.from).lerp(tr.to, e);
      } else {
        const u = tr.u0.clone().lerp(tr.u1, e).normalize();
        this.cam.copy(tr.place.pos).addScaledVector(u, Math.exp(tr.l0 + (tr.l1 - tr.l0) * e));
      }
      if (tr.t >= 1) this.travel = null;
    }

    // Camera direction.
    this.scrollOffset += (this.scrollTarget - this.scrollOffset) * (1 - Math.exp(-dt * 6));
    if (this.tracking && !(this.drag && this.drag.moved)) {
      this.turnToward(this.aimAt(this.tracking), 1 - Math.exp(-dt * (this.travel ? 3.2 : 2.4)));
    }
    if (this.faceDir && !this.tracking) {
      if (this.drag && this.drag.moved) this.faceDir = null;
      else this.turnToward(this.faceDir, 1 - Math.exp(-dt * 2.4));
    }
    // Scroll tilt and a very slow drift (so the view is never completely
    // still) are layered on top of the orientation, in the camera's own frame.
    const q = this.tmpQ || (this.tmpQ = new THREE.Quaternion());
    const drift = !this.reducedMotion && !this.travel;
    this.camera.quaternion.copy(this.quat)
      .multiply(q.setFromAxisAngle(X_AXIS, this.scrollOffset + (drift ? 0.3 * DEG * Math.sin(t / 29 + 1) : 0)))
      .multiply(q.setFromAxisAngle(Y_AXIS, drift ? 0.5 * DEG * Math.sin(t / 37) : 0));
    this.camera.updateMatrixWorld();
    const look = this.forward(this.camera.quaternion);

    const pxPerRad = this.pxPerRad();
    const fromSun = this.cam.length();
    if (this.starUniforms) this.starUniforms.uCam.value.copy(this.cam);
    // The band of the Milky Way is only the right picture from inside it.
    this.domeUniforms.uGain.value = 0.8 * (1 - smoothstep(300, 2500, fromSun));
    this.dome.visible = this.domeUniforms.uGain.value > 0.003;

    this.updateSprites(pxPerRad);
    this.updateExtended(pxPerRad, fromSun);
    this.updateMeteor(dt, look, fromSun);

    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }

  // Planets, asteroids and close-up stars: billboards at their true direction
  // and angular size, lit from the real direction of the Sun.
  updateSprites(pxPerRad) {
    const rel = this.tmpRel || (this.tmpRel = new THREE.Vector3());
    const inv = this.tmpInv || (this.tmpInv = new THREE.Quaternion());
    this.sprites.forEach((s) => {
      const m = s.mesh;
      if (!s.place) { m.visible = false; return; }
      rel.subVectors(s.place.pos, this.cam);
      const d = rel.length();
      const ang = Math.atan(s.place.radius / Math.max(d, 1e-18));
      const quadPx = 2 * ang * s.extent * pxPerRad;
      if (d < s.place.radius * 1.05 || quadPx < 1.2) { m.visible = false; return; }
      m.visible = true;
      m.position.copy(rel).multiplyScalar(R_SPRITE / d);
      m.lookAt(ORIGIN);
      m.scale.setScalar(R_SPRITE * Math.tan(ang) * s.extent);
      s.material.uniforms.uPix.value = quadPx;
      if (s.lit) {
        inv.copy(m.quaternion).invert();
        const light = s.material.uniforms.uLight.value;
        light.copy(s.place.pos).negate();
        if (light.lengthSq() < 1e-30) light.set(0, 0, 1);
        light.normalize().applyQuaternion(inv);
      }
    });
  }

  // Galaxies, nebulae and the comet: a particle model when large enough on
  // screen, a single dot otherwise.
  updateExtended(pxPerRad, fromSun) {
    const rel = this.tmpRel2 || (this.tmpRel2 = new THREE.Vector3());
    const dotPos = this.dots.geometry.attributes.position;
    const dotCol = this.dots.geometry.attributes.aColor;
    const dotSize = this.dots.geometry.attributes.aSize;
    let built = false;

    this.extended.forEach((e, i) => {
      rel.subVectors(e.place.pos, this.cam);
      const d = rel.length();
      const R = e.place.radius;
      const rpx = Math.atan(R / Math.max(d, 1e-18)) * pxPerRad;
      // Our own galaxy is drawn as the sky band until we are well outside it.
      const presence = e.isMW ? smoothstep(4000, 12000, fromSun) : 1;
      const inside = d < R * 0.7;
      let showModel = !inside && presence > 0 && rpx > 3;
      let dot = 0;

      if (showModel && !e.root) {
        if (!built) { this.realise(e); built = true; } else showModel = false;
      }
      if (showModel) {
        const f = Math.min(1, (rpx / FULL_PX) ** 2);
        // Far away, draw a sample of the points and keep surface brightness.
        const frac = Math.max(0.03, Math.min(1, f * 4));
        e.root.visible = true;
        e.root.position.copy(rel).multiplyScalar(R_EXT / d);
        e.root.scale.setScalar((R_EXT * e.unit) / d);
        e.uniforms.uPx.value = Math.max(1, rpx / FULL_PX);
        e.uniforms.uGain.value = (e.tiltGain * presence * f) / frac;
        e.points.forEach((pts) => {
          pts.geometry.setDrawRange(0, Math.ceil(pts.geometry.attributes.position.count * frac));
        });
        if (e.dust) {
          e.dust.visible = rpx > 30;
          e.dustUniforms.uFade.value = Math.min(1, (rpx - 30) / 30) * presence;
        }
      } else {
        if (e.root) e.root.visible = false;
        const visible = e.dotColor && !inside && presence > 0 && (e.place.kind === 'galaxy' || rpx > 0.3);
        if (visible) dot = Math.max(0.5, Math.min(0.95, 0.5 + rpx * 0.15)) * presence;
      }

      const c = e.dotColor || [0, 0, 0];
      const k = R_STAR / Math.max(d, 1e-18);
      dotPos.setXYZ(i, rel.x * k, rel.y * k, rel.z * k);
      dotCol.setXYZ(i, c[0] * dot, c[1] * dot, c[2] * dot);
      dotSize.setX(i, e.place.kind === 'galaxy' || rpx > 1.2 ? 2 : 1);
    });
    dotPos.needsUpdate = true;
    dotCol.needsUpdate = true;
    dotSize.needsUpdate = true;
  }

  // Shooting stars only make sense in a sky seen from near Earth.
  updateMeteor(dt, look, fromSun) {
    const m = this.meteorState;
    if (this.reducedMotion || (fromSun > 40 * AU && !m.active)) return;
    if (!m.active) {
      m.next -= dt;
      if (m.next > 0) return;
      const half = this.baseFov / 2;
      m.from.copy(this.offsetDir(look, (Math.random() * 2 - 1) * half * this.camera.aspect * 0.8, (Math.random() * 2 - 1) * half * 0.8));
      const a = Math.random() * Math.PI * 2;
      const len = 5 + Math.random() * 7;
      m.to.copy(this.offsetDir(m.from, Math.cos(a) * len, Math.sin(a) * len));
      m.t = 0;
      m.duration = 0.45 + Math.random() * 0.4;
      m.active = true;
      this.meteor.visible = true;
    }
    m.t += dt / m.duration;
    const pos = this.meteor.geometry.attributes.position;
    const col = this.meteor.geometry.attributes.aColor;
    const n = pos.count;
    const v = this.tmpM || (this.tmpM = new THREE.Vector3());
    for (let i = 0; i < n; i++) {
      const u = m.t - i * 0.022;
      const k = u < 0 || u > 1 ? 0 : (1 - i / n) * Math.sin(Math.PI * Math.min(1, m.t)) * 0.9;
      v.copy(m.from).lerp(m.to, Math.max(0, Math.min(1, u))).normalize().multiplyScalar(R_SPRITE);
      pos.setXYZ(i, v.x, v.y, v.z);
      col.setXYZ(i, k, k, k * 0.9);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    if (m.t > 1.35) {
      m.active = false;
      this.meteor.visible = false;
      m.next = 5 + Math.random() * 11;
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('scroll', this.onScroll);
    if (this.interactive) {
      window.removeEventListener('pointerdown', this.onDown);
      window.removeEventListener('pointermove', this.onMove);
      window.removeEventListener('pointerup', this.onUp);
      window.removeEventListener('pointercancel', this.onUp);
      window.removeEventListener('keydown', this.onKey);
      this.onHover(null);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
    const seen = new Set();
    const free = (o) => {
      if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
      if (o.material && !seen.has(o.material)) { seen.add(o.material); o.material.dispose(); }
    };
    this.scene.traverse(free);
    this.postScene.traverse(free);
    this.target.dispose();
    this.renderer.dispose();
  }
}
