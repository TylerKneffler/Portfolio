// Procedural star distributions for each galaxy type.
//
// Every model is built in a unit frame: the visible body has radius ~1, a disc
// lies in the XY plane and +Z is its rotation axis. Output is a set of additive
// star points (position, colour, size) and a set of dark dust points.

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

const OLD = [1.0, 0.8, 0.52];
const MID = [1.0, 0.92, 0.78];
const WHITE = [0.88, 0.92, 1.0];
const YOUNG = [0.55, 0.72, 1.0];
const HII = [1.0, 0.3, 0.5];
const GIANT = [1.0, 0.58, 0.32];
const GAIN = 0.62;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

class Builder {
  constructor(seed) {
    this.rng = mulberry32(seed);
    this.p = [];
    this.c = [];
    this.s = [];
    this.dp = [];
    this.da = [];
    this.markers = [];
  }

  gauss() {
    const u = Math.max(1e-9, this.rng());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * this.rng());
  }

  star(x, y, z, col, k = 0.2, size = 1) {
    const j = 0.85 + this.rng() * 0.3;
    this.p.push(x, y, z);
    this.c.push(col[0] * k * j * GAIN, col[1] * k * j * GAIN, col[2] * k * j * GAIN);
    this.s.push(size);
  }

  dust(x, y, z, alpha = 0.3) {
    this.dp.push(x, y, z);
    this.da.push(alpha);
  }

  mix(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }

  // Centrally concentrated spheroid (Hernquist profile), optionally flattened.
  spheroid(n, cx, cy, cz, a, maxR, col, k, flatZ = 1, flatY = 1) {
    for (let i = 0; i < n; i++) {
      let r = Infinity;
      while (r > maxR) {
        const s = Math.sqrt(this.rng());
        r = (a * s) / (1 - s + 1e-6);
      }
      const ct = this.rng() * 2 - 1;
      const st = Math.sqrt(1 - ct * ct);
      const ph = this.rng() * TAU;
      this.star(
        cx + r * st * Math.cos(ph),
        cy + r * st * Math.sin(ph) * flatY,
        cz + r * ct * flatZ,
        col, k,
      );
    }
  }

  blob(n, cx, cy, cz, sigma, col, k, size = 1) {
    for (let i = 0; i < n; i++) {
      this.star(cx + this.gauss() * sigma, cy + this.gauss() * sigma, cz + this.gauss() * sigma * 0.5, col, k, size);
    }
  }

  // Radius drawn from an exponential disc (gamma, k = 2), truncated at maxR.
  expRadius(h, maxR) {
    let r = Infinity;
    while (r > maxR) r = -h * (Math.log(this.rng() + 1e-9) + Math.log(this.rng() + 1e-9));
    return r;
  }

  finish(scale = 1) {
    const pos = new Float32Array(this.p);
    const dpos = new Float32Array(this.dp);
    if (scale !== 1) {
      for (let i = 0; i < pos.length; i++) pos[i] *= scale;
      for (let i = 0; i < dpos.length; i++) dpos[i] *= scale;
    }
    return {
      stars: { pos, col: new Float32Array(this.c), size: new Float32Array(this.s) },
      dust: { pos: dpos, alpha: new Float32Array(this.da) },
      markers: this.markers.map((m) => ({ ...m, x: m.x * scale, y: m.y * scale, z: m.z * scale })),
    };
  }
}

function spiral(b, m, N) {
  const arms = m.arms || 0;
  const tanp = Math.tan((m.pitch || 15) * DEG);
  const r0 = m.armStart || 0.15;
  const barAngle = (m.barAngle || 0) * DEG;
  const armW = m.armWidth || 0.05;
  const hii = m.hii || 1;
  const asym = m.asym || 0;
  const armTheta = (k, r) => barAngle + (k * TAU) / Math.max(1, arms) + Math.log(r / r0) / tanp;
  const put = (r, th, z, col, k, size) => {
    let x = r * Math.cos(th);
    const y = r * Math.sin(th);
    if (asym) x += asym * r * r;
    b.star(x, y, z, col, k, size);
  };

  // Bulge: old, yellow, densest at the centre.
  const bulgeR = m.bulgeR || 0.12;
  b.spheroid(Math.floor(N * (m.bulge || 0.1)), 0, 0, 0, bulgeR * 0.42, bulgeR * 3.2, OLD, 0.2, 0.72);
  b.spheroid(Math.floor(N * (m.bulge || 0.1) * 0.25), 0, 0, 0, bulgeR * 0.2, bulgeR, MID, 0.24, 0.8);

  // Bar: old stars along a line through the nucleus.
  if (m.bar) {
    const n = Math.floor(N * 0.13);
    const ca = Math.cos(barAngle);
    const sa = Math.sin(barAngle);
    for (let i = 0; i < n; i++) {
      const t = (b.rng() + b.rng() - 1) * m.bar;
      const w = b.gauss() * m.bar * 0.15 * (1 - 0.5 * Math.abs(t) / m.bar);
      b.star(t * ca - w * sa, t * sa + w * ca, b.gauss() * 0.02, OLD, 0.2);
    }
  }

  // Smooth disc of older stars between the arms.
  const diskN = Math.floor(N * (m.diskShare || (arms ? 0.3 : 0.4)));
  for (let i = 0; i < diskN; i++) {
    const r = b.expRadius(0.19, 1.05);
    put(r, b.rng() * TAU, b.gauss() * 0.014, b.mix(MID, WHITE, b.rng() * 0.6), 0.085, 1);
  }

  // Star-forming ring (Andromeda's 10 kpc ring).
  if (m.ring) {
    const n = Math.floor(N * 0.14);
    for (let i = 0; i < n; i++) {
      const r = m.ring + b.gauss() * 0.035;
      const pink = b.rng() < 0.05;
      put(r, b.rng() * TAU, b.gauss() * 0.01, pink ? HII : YOUNG, pink ? 0.45 : 0.17, pink ? 2 : 1);
    }
    for (let i = 0; i < n * 0.25; i++) {
      const r = m.ring - 0.06 + b.gauss() * 0.02;
      const th = b.rng() * TAU;
      b.dust(r * Math.cos(th), r * Math.sin(th), 0, 0.25);
    }
  }

  // Arms: young blue stars, pink H II knots, dust on the inner edge.
  if (arms) {
    const armN = Math.floor(N * (m.armShare || 0.58));
    const clumps = [];
    for (let k = 0; k < arms; k++) {
      for (let j = 0; j < 16; j++) clumps.push({ k, r: r0 + (1 - r0) * b.rng() });
    }
    for (let i = 0; i < armN; i++) {
      const k = Math.floor(b.rng() * arms);
      let r = r0 + (1 - r0) * (1 - Math.sqrt(1 - b.rng()));
      const w = armW * (0.8 + 1.2 * r);
      let col = b.rng() < 0.72 ? b.mix(YOUNG, WHITE, b.rng() * 0.7) : MID;
      let kk = 0.24 * (1.15 - 0.5 * r);
      let size = 1;
      let spread = 1;
      const roll = b.rng();
      if (roll < 0.34) {
        const c = clumps[Math.floor(b.rng() * clumps.length)];
        if (c.k === k) {
          r = c.r + b.gauss() * 0.02;
          spread = 0.35;
          if (b.rng() < 0.11 * hii) { col = HII; kk = 0.42; size = b.rng() < 0.5 ? 2 : 1; }
          else { col = YOUNG; kk = 0.3; size = b.rng() < 0.12 ? 2 : 1; }
        }
      }
      // Scatter across the arm (radially) and a little along it.
      const th = armTheta(k, Math.max(r, 0.02)) + (b.gauss() * w * 0.4 * spread) / Math.max(r, 0.1);
      r = Math.max(0.02, r + b.gauss() * w * spread);
      put(r, th, b.gauss() * 0.012, col, kk, size);
    }
    const dustN = Math.floor(armN * 0.3 * (m.dust || 1));
    for (let i = 0; i < dustN; i++) {
      const k = Math.floor(b.rng() * arms);
      const r = r0 + (1 - r0) * b.rng() * 0.92;
      const w = armW * (0.8 + 1.2 * r);
      const th = armTheta(k, r) + (w * 1.0) / r + (b.gauss() * w * 0.5) / r;
      const rd = r + b.gauss() * w * 0.45;
      let x = rd * Math.cos(th);
      if (asym) x += asym * rd * rd;
      b.dust(x, rd * Math.sin(th), 0, 0.22);
    }

    // Short spurs and feathers between the main arms.
    for (let s = 0; s < (m.spurs || 0); s++) {
      const rs = 0.25 + b.rng() * 0.55;
      const len = 0.12 + b.rng() * 0.2;
      const th0 = b.rng() * TAU;
      const n = Math.floor(armN * 0.035);
      for (let i = 0; i < n; i++) {
        const r = rs + b.rng() * len;
        const th = th0 + Math.log(r / rs) / (tanp * 1.25) + (b.gauss() * armW * 0.5) / r;
        const pink = b.rng() < 0.04 * hii;
        put(r + b.gauss() * armW * 0.5, th, b.gauss() * 0.012, pink ? HII : YOUNG, pink ? 0.4 : 0.17, 1);
      }
    }

    // M51: the arm that reaches out to the companion NGC 5195.
    if (m.armCompanion) {
      const thEnd = armTheta(0, 1.0);
      for (let i = 0; i < armN * 0.05; i++) {
        const r = 1 + b.rng() * 0.16;
        const th = armTheta(0, r) + (b.gauss() * armW) / r;
        put(r + b.gauss() * armW * 1.4, th, b.gauss() * 0.012, b.mix(YOUNG, WHITE, 0.5), 0.1, 1);
      }
      const cx = 1.2 * Math.cos(thEnd + 0.12);
      const cy = 1.2 * Math.sin(thEnd + 0.12);
      b.spheroid(Math.floor(N * 0.07), cx, cy, 0, 0.05, 0.26, OLD, 0.22, 0.8);
      for (let i = 0; i < 260; i++) b.dust(cx - 0.05 + b.gauss() * 0.02, cy + b.gauss() * 0.09, 0, 0.4);
    }
  }

  // Sombrero: thin disc with a dense dust ring near its rim.
  if (m.dustRing) {
    const n = 11000;
    for (let i = 0; i < n; i++) {
      const r = m.dustRing + b.gauss() * 0.07;
      const th = b.rng() * TAU;
      b.dust(r * Math.cos(th), r * Math.sin(th), b.gauss() * 0.02, 0.8);
    }
    for (let i = 0; i < N * 0.06; i++) {
      const r = m.dustRing + 0.09 + b.gauss() * 0.03;
      const th = b.rng() * TAU;
      b.star(r * Math.cos(th), r * Math.sin(th), b.gauss() * 0.008, WHITE, 0.14);
    }
  }

  // The Sun's position in the Milky Way model.
  if (m.sun) {
    const th = armTheta(1, m.sun) + (0.5 * TAU) / arms / 2;
    b.markers.push({ x: m.sun * Math.cos(th), y: m.sun * Math.sin(th), z: 0, name: 'The Sun', info: 'You are here · 26,700 ly from the galactic centre' });
  }
}

function elliptical(b, m, N) {
  const ratio = m.ratio || 0.8;
  b.spheroid(Math.floor(N * 0.8), 0, 0, 0, 0.17, 1.25, OLD, 0.16, ratio, ratio);
  b.spheroid(Math.floor(N * 0.2), 0, 0, 0, 0.05, 0.3, MID, 0.2, ratio, ratio);

  // Globular clusters: discrete points swarming in the halo.
  for (let i = 0; i < (m.globulars || 0); i++) {
    const r = 0.25 + Math.pow(b.rng(), 0.7) * 1.0;
    const th = b.rng() * TAU;
    b.star(r * Math.cos(th), r * Math.sin(th) * ratio, b.gauss() * 0.3, MID, 0.55, 1);
  }

  // M87's one-sided synchrotron jet.
  if (m.jet != null) {
    const a = m.jet * DEG;
    const dx = -Math.sin(a);
    const dy = Math.cos(a);
    const knots = [0.12, 0.2, 0.28, 0.38];
    for (let i = 0; i < 900; i++) {
      let t = 0.03 + Math.pow(b.rng(), 1.3) * 0.5;
      let k = 0.6 * (1 - t * 1.3);
      if (b.rng() < 0.3) { t = knots[Math.floor(b.rng() * knots.length)] + b.gauss() * 0.008; k = 1.0; }
      const w = b.gauss() * 0.006 * (1 + 5 * t);
      b.star(dx * t - dy * w, dy * t + dx * w, 0.05, [0.5, 0.75, 1.0], k, b.rng() < 0.25 ? 2 : 1);
    }
  }

  // Centaurus A's warped dust lane with star formation along its edges.
  if (m.dustBand) {
    for (let i = 0; i < 7000; i++) {
      const x = (b.rng() * 2 - 1) * 0.62;
      const env = 1 - Math.abs(x) / 0.75;
      const y = 0.06 * Math.sin(x * 4.2) + b.gauss() * 0.05 * env;
      b.dust(x, y, 0.2, 0.55);
    }
    for (let i = 0; i < 420; i++) {
      const x = (b.rng() * 2 - 1) * 0.58;
      const side = b.rng() < 0.5 ? 1 : -1;
      const y = 0.06 * Math.sin(x * 4.2) + side * (0.05 + b.rng() * 0.02) * (1 - Math.abs(x) / 0.75);
      const pink = b.rng() < 0.35;
      b.star(x, y, 0.25, pink ? HII : YOUNG, pink ? 0.4 : 0.3, 1);
    }
  }
}

function ring(b, m, N) {
  const R = m.ringR || 0.85;
  const smooth = !!m.smooth;
  const off = smooth ? 0 : 0.07;

  // Nucleus.
  b.spheroid(Math.floor(N * (smooth ? 0.34 : 0.16)), 0, 0, 0, smooth ? 0.06 : 0.04, smooth ? 0.34 : 0.22, OLD, 0.2, 0.85);

  if (m.innerRing) {
    for (let i = 0; i < N * 0.1; i++) {
      const r = m.innerRing + b.gauss() * 0.03;
      const th = b.rng() * TAU;
      b.star(r * Math.cos(th), r * Math.sin(th), b.gauss() * 0.01, MID, 0.14);
    }
  }

  for (let s = 0; s < (m.spokes || 0); s++) {
    const th0 = (s / m.spokes) * TAU + b.rng() * 0.3;
    const n = Math.floor(N * 0.022);
    for (let i = 0; i < n; i++) {
      const r = m.innerRing + b.rng() * (R - m.innerRing);
      const th = th0 + 0.9 * (r - m.innerRing) + (b.gauss() * 0.025) / r;
      b.star(off * (r / R) + r * Math.cos(th), r * Math.sin(th), b.gauss() * 0.01, WHITE, 0.1);
    }
  }

  // Outer ring: a wave of star formation moving outward.
  const clumps = [];
  for (let i = 0; i < 34; i++) clumps.push(b.rng() * TAU);
  const ringN = Math.floor(N * (smooth ? 0.6 : 0.5));
  for (let i = 0; i < ringN; i++) {
    let th = b.rng() * TAU;
    let col = b.mix(YOUNG, WHITE, b.rng() * 0.5);
    let k = smooth ? 0.13 : 0.19;
    let size = 1;
    if (!smooth && b.rng() < 0.5) {
      th = clumps[Math.floor(b.rng() * clumps.length)] + b.gauss() * 0.045;
      if (b.rng() < 0.16) { col = HII; k = 0.42; size = b.rng() < 0.4 ? 2 : 1; }
      else { col = YOUNG; k = 0.27; }
    }
    const lop = smooth ? 1 : 1 + 0.12 * Math.cos(th - 0.6);
    const r = R * lop + b.gauss() * (smooth ? 0.085 : 0.045);
    b.star(off + r * Math.cos(th), r * Math.sin(th), b.gauss() * 0.012, col, k, size);
  }
}

function merger(b, N) {
  const c1 = [-0.14, 0.11];
  const c2 = [0.13, -0.13];
  b.spheroid(Math.floor(N * 0.12), c1[0], c1[1], 0, 0.035, 0.2, OLD, 0.22, 0.8);
  b.spheroid(Math.floor(N * 0.1), c2[0], c2[1], 0, 0.03, 0.18, OLD, 0.22, 0.8);

  // Starburst clumps wrapped around both nuclei.
  [c1, c2].forEach((c, ci) => {
    for (let j = 0; j < 26; j++) {
      const a = b.rng() * TAU;
      const d = 0.08 + b.rng() * 0.2;
      const cx = c[0] + d * Math.cos(a) * (ci ? 1 : 1.25);
      const cy = c[1] + d * Math.sin(a);
      const pink = b.rng() < 0.38;
      b.blob(Math.floor(N * 0.0055), cx, cy, 0, 0.018 + b.rng() * 0.025, pink ? HII : YOUNG, pink ? 0.24 : 0.15, b.rng() < 0.2 ? 2 : 1);
    }
  });

  // Dust in the overlap region between the two discs.
  for (let i = 0; i < 2200; i++) {
    const t = b.rng();
    b.dust(c1[0] + (c2[0] - c1[0]) * t + b.gauss() * 0.05, c1[1] + (c2[1] - c1[1]) * t + b.gauss() * 0.035, 0.1, 0.25);
  }

  // Two long tidal tails thrown out by the encounter.
  const tails = [
    [[-0.1, 0.22], [0.25, 1.15], [1.35, 1.45]],
    [[0.12, -0.24], [0.95, -0.75], [1.15, -1.75]],
  ];
  tails.forEach((p, ti) => {
    const n = Math.floor(N * 0.17);
    for (let i = 0; i < n; i++) {
      const t = Math.pow(b.rng(), 0.85);
      const u = 1 - t;
      const x = u * u * p[0][0] + 2 * u * t * p[1][0] + t * t * p[2][0];
      const y = u * u * p[0][1] + 2 * u * t * p[1][1] + t * t * p[2][1];
      const w = 0.018 + 0.06 * t;
      b.star(x + b.gauss() * w, y + b.gauss() * w, b.gauss() * 0.02, b.mix(WHITE, YOUNG, t), (ti ? 0.17 : 0.15) * (1 - 0.6 * t), 1);
    }
  });
}

function starburst(b, N) {
  // Thick, clumpy edge-on disc.
  for (let i = 0; i < N * 0.5; i++) {
    const r = b.expRadius(0.2, 1.0);
    const th = b.rng() * TAU;
    b.star(r * Math.cos(th), r * Math.sin(th), b.gauss() * 0.045, b.mix(MID, WHITE, b.rng()), 0.12, 1);
  }
  for (let j = 0; j < 30; j++) {
    const r = b.rng() * 0.7;
    const th = b.rng() * TAU;
    b.blob(Math.floor(N * 0.006), r * Math.cos(th), r * Math.sin(th), b.gauss() * 0.03, 0.03, YOUNG, 0.15, 1);
  }
  b.spheroid(Math.floor(N * 0.08), 0, 0, 0, 0.04, 0.2, MID, 0.24, 0.6);

  for (let j = 0; j < 30; j++) {
    const r = 0.1 + b.rng() * 0.75;
    const th = b.rng() * TAU;
    for (let i = 0; i < 170; i++) {
      b.dust(r * Math.cos(th) + b.gauss() * 0.035, r * Math.sin(th) + b.gauss() * 0.035, b.gauss() * 0.05, 0.5);
    }
  }

  // Hydrogen superwind blown out of both poles by the starburst.
  const filaments = [];
  for (let j = 0; j < 16; j++) filaments.push(b.rng() * TAU);
  for (let i = 0; i < N * 0.24; i++) {
    const sign = b.rng() < 0.5 ? 1 : -1;
    const h = 0.03 + Math.pow(b.rng(), 0.8) * 0.72;
    const ph = filaments[Math.floor(b.rng() * filaments.length)] + b.gauss() * 0.16;
    const rho = (0.05 + h * 0.4) * (0.45 + 0.55 * b.rng());
    b.star(rho * Math.cos(ph), rho * Math.sin(ph), sign * h, [1.0, 0.24, 0.2], 0.2 * (1 - h * 0.9), 1);
  }
}

function irregular(b, N) {
  const ca = Math.cos(20 * DEG);
  const sa = Math.sin(20 * DEG);
  for (let i = 0; i < N * 0.26; i++) {
    const t = (b.rng() + b.rng() - 1) * 0.44;
    const w = b.gauss() * 0.07;
    b.star(-0.06 + t * ca - w * sa, -0.05 + t * sa + w * ca, b.gauss() * 0.03, MID, 0.15);
  }
  for (let i = 0; i < N * 0.3; i++) {
    const r = b.expRadius(0.3, 1.0);
    const th = b.rng() * TAU;
    b.star(r * Math.cos(th), r * Math.sin(th) * 0.9, b.gauss() * 0.03, WHITE, 0.075);
  }
  for (let j = 0; j < 46; j++) {
    const r = Math.sqrt(b.rng()) * 0.88;
    const th = b.rng() * TAU;
    const n = 60 + Math.floor(b.rng() * 240);
    const pink = b.rng() < 0.22;
    b.blob(n, r * Math.cos(th), r * Math.sin(th) * 0.9, 0, 0.025 + b.rng() * 0.045, pink ? HII : YOUNG, pink ? 0.32 : 0.2, 1);
  }
  // A single ragged arm curling out of the bar's end.
  for (let i = 0; i < N * 0.08; i++) {
    const r = 0.4 + b.rng() * 0.52;
    const th = 20 * DEG + Math.log(r / 0.4) / Math.tan(32 * DEG) + (b.gauss() * 0.07) / r;
    b.star(r * Math.cos(th), r * Math.sin(th), b.gauss() * 0.02, YOUNG, 0.17);
  }
  // 30 Doradus, the Tarantula Nebula.
  b.blob(320, 0.4, 0.3, 0, 0.04, HII, 0.5, 2);
  b.blob(60, 0.4, 0.3, 0, 0.012, WHITE, 0.6, 2);
  for (let i = 0; i < 1200; i++) b.dust(-0.06 + b.gauss() * 0.3, -0.15 + b.gauss() * 0.04, 0, 0.25);
}

function globular(b, N) {
  const a = 0.17;
  for (let i = 0; i < N; i++) {
    let r = Infinity;
    while (r > 1.25) r = a / Math.sqrt(Math.pow(b.rng() + 1e-6, -2 / 3) - 1);
    const ct = b.rng() * 2 - 1;
    const st = Math.sqrt(1 - ct * ct);
    const ph = b.rng() * TAU;
    const roll = b.rng();
    let col = b.mix(MID, WHITE, b.rng() * 0.4);
    let k = 0.2;
    let size = 1;
    if (roll < 0.2) { col = GIANT; k = 0.3; size = b.rng() < 0.12 ? 2 : 1; }
    else if (roll < 0.27) { col = YOUNG; k = 0.3; }
    b.star(r * st * Math.cos(ph), r * st * Math.sin(ph), r * ct, col, k, size);
  }
}

function addCompanions(b, list, N) {
  // Companions sit in the plane of the sky, so they are returned separately
  // and are not tilted or spun with the main disc.
  const cb = new Builder(Math.floor(b.rng() * 1e9));
  list.forEach((c) => {
    cb.spheroid(Math.floor((c.n / 34000) * N), c.x, c.y, 0, c.r * 0.35, c.r * 2.4, c.color, 0.2, 1, c.squash || 1);
  });
  return cb.finish().stars;
}

export function buildGalaxy(def, particleCount = 34000) {
  const m = def.model;
  const b = new Builder(hashString(def.id));
  let scale = 1;
  switch (m.type) {
    case 'spiral': spiral(b, m, particleCount); break;
    case 'elliptical': elliptical(b, m, particleCount); scale = 0.8; break;
    case 'ring': ring(b, m, particleCount); break;
    case 'merger': merger(b, particleCount); scale = 0.6; break;
    case 'starburst': starburst(b, particleCount); break;
    case 'irregular': irregular(b, particleCount); break;
    case 'globular': globular(b, Math.floor(particleCount * 0.55)); scale = 0.85; break;
    default: spiral(b, m, particleCount);
  }
  const out = b.finish(scale);
  out.companions = def.companions ? addCompanions(b, def.companions, particleCount) : null;
  out.edgeOn = (def.tilt || 0) > 62;
  return out;
}

// Particle cloud for a nebula or cluster, radius ~1.
export function buildNebula(def) {
  const b = new Builder(hashString(def.id));
  const A = def.colA;
  const B = def.colB;
  if (def.style === 'planetary') {
    // A ring: we look down the barrel of an expanding shell.
    for (let i = 0; i < 9000; i++) {
      const th = b.rng() * TAU;
      const r = 0.72 + b.gauss() * 0.11;
      b.star(r * Math.cos(th), r * Math.sin(th) * 0.82, b.gauss() * 0.1, r > 0.74 ? A : b.mix(A, B, 0.6), 0.3);
    }
    for (let i = 0; i < 4000; i++) {
      const th = b.rng() * TAU;
      const r = Math.sqrt(b.rng()) * 0.6;
      b.star(r * Math.cos(th), r * Math.sin(th) * 0.82, b.gauss() * 0.1, B, 0.16);
    }
    b.star(0, 0, 0, [0.9, 0.95, 1.0], 1.4, 2); // the white dwarf
  } else if (def.style === 'remnant') {
    // Tangled filaments around a soft synchrotron glow.
    for (let i = 0; i < 6000; i++) {
      const r = Math.pow(b.rng(), 0.6) * 0.75;
      const th = b.rng() * TAU;
      b.star(r * Math.cos(th), r * Math.sin(th) * 0.75, b.gauss() * 0.2, B, 0.16);
    }
    for (let f = 0; f < 34; f++) {
      let th = b.rng() * TAU;
      let r = 0.15 + b.rng() * 0.3;
      for (let i = 0; i < 60; i++) {
        th += b.gauss() * 0.07;
        r += 0.012 + b.gauss() * 0.01;
        if (r > 1) break;
        b.star(r * Math.cos(th), r * Math.sin(th) * 0.75, b.gauss() * 0.1, A, 0.5);
      }
    }
    b.star(0.03, -0.02, 0, [0.85, 0.92, 1.0], 1.2, 2); // the pulsar
  } else if (def.style === 'haze') {
    for (let j = 0; j < 9; j++) {
      const cx = b.gauss() * 0.35;
      const cy = b.gauss() * 0.3;
      for (let i = 0; i < 900; i++) {
        const s = 0.1 + b.rng() * 0.12;
        b.star(cx + b.gauss() * s, cy + b.gauss() * s + (b.rng() - 0.5) * 0.05, b.gauss() * 0.2, A, 0.12);
      }
    }
  } else {
    // Emission nebula: glowing clumps, a bright hollowed core, dark lanes.
    for (let j = 0; j < 22; j++) {
      const r = Math.sqrt(b.rng()) * 0.7;
      const th = b.rng() * TAU;
      const cx = r * Math.cos(th);
      const cy = r * Math.sin(th) * 0.8;
      const s = 0.09 + b.rng() * 0.2;
      const col = b.rng() < 0.7 ? A : b.mix(A, B, 0.7);
      for (let i = 0; i < 700; i++) b.star(cx + b.gauss() * s, cy + b.gauss() * s, b.gauss() * s, col, 0.2);
    }
    for (let i = 0; i < 1800; i++) b.star(b.gauss() * 0.1, b.gauss() * 0.09, b.gauss() * 0.1, b.mix(B, [1, 1, 1], 0.4), 0.3);
    for (let i = 0; i < 26; i++) b.star(b.gauss() * 0.25, b.gauss() * 0.25, b.gauss() * 0.2, [0.85, 0.92, 1.0], 0.9, 2); // newborn stars
    for (let l = 0; l < 4; l++) {
      let x = b.gauss() * 0.3;
      let y = b.gauss() * 0.3;
      let th = b.rng() * TAU;
      for (let i = 0; i < 260; i++) {
        th += b.gauss() * 0.12;
        x += Math.cos(th) * 0.006;
        y += Math.sin(th) * 0.006;
        b.dust(x + b.gauss() * 0.03, y + b.gauss() * 0.03, 0.3, 0.4);
      }
    }
  }
  const out = b.finish(1);
  out.companions = null;
  out.edgeOn = false;
  return out;
}
