// Real objects used by the space background.
//
// Sky positions are J2000 right ascension / declination in degrees as seen
// from the Sun; `ly` is the distance and `radiusLy` the physical radius in
// light years, so each object sits at its true place and size in 3D.
// `tilt` is the inclination of a disc to our line of sight (0 = face-on) and
// `pa` the position angle of its long axis, measured from north through east.
// `view` is the angular radius in degrees an object fills when you fly to it.
// The individual stars inside each galaxy are generated from `model`.

export const GALAXIES = [
  {
    id: 'milky_way',
    ly: 26700, radiusLy: 51400,
    name: 'Milky Way',
    kind: 'Barred spiral · SBbc',
    distance: 'seen from outside',
    constellation: 'toward Sagittarius',
    ra: 266.405, dec: -28.936, tilt: 48, pa: 30, view: 12,
    model: {
      type: 'spiral', arms: 4, pitch: 13, armStart: 0.25, armWidth: 0.045,
      bar: 0.24, barAngle: 28, bulge: 0.16, bulgeR: 0.13, spurs: 3, sun: 0.52,
    },
  },
  {
    id: 'm31',
    ly: 2500000, radiusLy: 110000,
    name: 'Andromeda Galaxy · M31',
    kind: 'Spiral · SA(s)b',
    distance: '2.5 million ly',
    constellation: 'Andromeda',
    ra: 10.685, dec: 41.269, tilt: 74, pa: 38, view: 13,
    model: {
      type: 'spiral', arms: 2, pitch: 8, armStart: 0.2, armWidth: 0.04,
      bulge: 0.3, bulgeR: 0.2, ring: 0.55, spurs: 4, dust: 1.5,
    },
    companions: [
      { x: 0.04, y: -0.3, r: 0.035, n: 500, color: [1.0, 0.85, 0.6] },  // M32
      { x: -0.3, y: 0.42, r: 0.11, n: 900, color: [0.95, 0.85, 0.7], squash: 0.55 }, // M110
    ],
  },
  {
    id: 'm33',
    ly: 2730000, radiusLy: 30000,
    name: 'Triangulum Galaxy · M33',
    kind: 'Spiral · SA(s)cd',
    distance: '2.7 million ly',
    constellation: 'Triangulum',
    ra: 23.462, dec: 30.66, tilt: 54, pa: 23, view: 10,
    model: {
      type: 'spiral', arms: 2, pitch: 28, armStart: 0.08, armWidth: 0.09,
      bulge: 0.04, bulgeR: 0.07, spurs: 14, hii: 2.2, armShare: 0.5,
    },
  },
  {
    id: 'm51',
    ly: 23000000, radiusLy: 38000,
    name: 'Whirlpool Galaxy · M51',
    kind: 'Grand-design spiral · SA(s)bc',
    distance: '23 million ly',
    constellation: 'Canes Venatici',
    ra: 202.47, dec: 47.195, tilt: 22, pa: 172, view: 10,
    model: {
      type: 'spiral', arms: 2, pitch: 20, armStart: 0.16, armWidth: 0.055,
      bulge: 0.1, bulgeR: 0.09, hii: 1.6, armShare: 0.7, armCompanion: true,
    },
  },
  {
    id: 'm81',
    ly: 12000000, radiusLy: 45000,
    name: "Bode's Galaxy · M81",
    kind: 'Grand-design spiral · SA(s)ab',
    distance: '12 million ly',
    constellation: 'Ursa Major',
    ra: 148.888, dec: 69.065, tilt: 59, pa: 157, view: 11,
    model: {
      type: 'spiral', arms: 2, pitch: 14, armStart: 0.3, armWidth: 0.045,
      bulge: 0.3, bulgeR: 0.2, armShare: 0.55,
    },
  },
  {
    id: 'm101',
    ly: 21000000, radiusLy: 85000,
    name: 'Pinwheel Galaxy · M101',
    kind: 'Spiral · SAB(rs)cd',
    distance: '21 million ly',
    constellation: 'Ursa Major',
    ra: 210.802, dec: 54.349, tilt: 18, pa: 39, view: 11,
    model: {
      type: 'spiral', arms: 3, pitch: 24, armStart: 0.07, armWidth: 0.05,
      bulge: 0.05, bulgeR: 0.06, spurs: 8, hii: 1.8, asym: 0.22, armShare: 0.62,
    },
  },
  {
    id: 'm104',
    ly: 31000000, radiusLy: 35000,
    name: 'Sombrero Galaxy · M104',
    kind: 'Edge-on spiral · SA(s)a',
    distance: '31 million ly',
    constellation: 'Virgo',
    ra: 189.998, dec: -11.623, tilt: 84, pa: 90, view: 11,
    model: {
      type: 'spiral', arms: 0, bulge: 0.6, bulgeR: 0.42, dustRing: 0.86,
    },
  },
  {
    id: 'ngc1300',
    ly: 61000000, radiusLy: 55000,
    name: 'NGC 1300',
    kind: 'Barred spiral · SB(rs)bc',
    distance: '61 million ly',
    constellation: 'Eridanus',
    ra: 49.921, dec: -19.411, tilt: 35, pa: 106, view: 10,
    model: {
      type: 'spiral', arms: 2, pitch: 9, armStart: 0.42, armWidth: 0.04,
      bar: 0.42, barAngle: 0, bulge: 0.12, bulgeR: 0.08, armShare: 0.7, diskShare: 0.5,
    },
  },
  {
    id: 'm87',
    ly: 54000000, radiusLy: 60000,
    name: 'Virgo A · M87',
    kind: 'Giant elliptical · E0 with relativistic jet',
    distance: '54 million ly',
    constellation: 'Virgo',
    ra: 187.706, dec: 12.391, tilt: 0, pa: 0, view: 9,
    model: { type: 'elliptical', ratio: 0.92, jet: 290, globulars: 220 },
  },
  {
    id: 'cen_a',
    ly: 12000000, radiusLy: 40000,
    name: 'Centaurus A · NGC 5128',
    kind: 'Elliptical with dust lane · S0 pec',
    distance: '12 million ly',
    constellation: 'Centaurus',
    ra: 201.365, dec: -43.019, tilt: 0, pa: 35, view: 9,
    model: { type: 'elliptical', ratio: 0.85, dustBand: true, globulars: 60 },
  },
  {
    id: 'cartwheel',
    ly: 500000000, radiusLy: 75000,
    name: 'Cartwheel Galaxy',
    kind: 'Collisional ring galaxy',
    distance: '500 million ly',
    constellation: 'Sculptor',
    ra: 9.421, dec: -33.716, tilt: 38, pa: 130, view: 9,
    model: { type: 'ring', spokes: 9, innerRing: 0.28, ringR: 0.9 },
    companions: [
      { x: 1.25, y: 0.75, r: 0.12, n: 900, color: [0.6, 0.75, 1.0], squash: 0.6 },
      { x: 1.55, y: 0.15, r: 0.09, n: 700, color: [1.0, 0.85, 0.6] },
    ],
  },
  {
    id: 'hoag',
    ly: 600000000, radiusLy: 60000,
    name: "Hoag's Object",
    kind: 'Ring galaxy',
    distance: '600 million ly',
    constellation: 'Serpens',
    ra: 229.342, dec: 21.585, tilt: 12, pa: 45, view: 8,
    model: { type: 'ring', spokes: 0, innerRing: 0, ringR: 0.8, smooth: true },
  },
  {
    id: 'antennae',
    ly: 65000000, radiusLy: 150000,
    name: 'Antennae Galaxies · NGC 4038/4039',
    kind: 'Colliding spirals with tidal tails',
    distance: '65 million ly',
    constellation: 'Corvus',
    ra: 180.471, dec: -18.868, tilt: 0, pa: 20, view: 12,
    model: { type: 'merger' },
  },
  {
    id: 'm82',
    ly: 12000000, radiusLy: 20000,
    name: 'Cigar Galaxy · M82',
    kind: 'Starburst galaxy · I0, edge-on',
    distance: '12 million ly',
    constellation: 'Ursa Major',
    ra: 148.968, dec: 69.68, tilt: 80, pa: 65, view: 10,
    model: { type: 'starburst' },
  },
  {
    id: 'lmc',
    ly: 163000, radiusLy: 16000,
    name: 'Large Magellanic Cloud',
    kind: 'Irregular dwarf · SB(s)m',
    distance: '163,000 ly',
    constellation: 'Dorado',
    ra: 80.894, dec: -69.756, tilt: 30, pa: 170, view: 11,
    model: { type: 'irregular' },
  },
  {
    id: 'smc',
    ly: 200e3, radiusLy: 9e3,
    name: 'Small Magellanic Cloud',
    kind: 'Irregular dwarf · SB(s)m pec',
    distance: '200,000 ly',
    constellation: 'Tucana',
    ra: 13.187, dec: -72.829, tilt: 60, pa: 45, view: 10,
    model: { type: 'irregular' },
  },
  {
    id: 'omega_cen',
    ly: 17090, radiusLy: 86,
    name: 'Omega Centauri · NGC 5139',
    kind: 'Globular cluster',
    distance: '17,000 ly',
    constellation: 'Centaurus',
    ra: 201.697, dec: -47.48, tilt: 0, pa: 0, view: 8,
    model: { type: 'globular' },
  },
];

export const GALAXY_IDS = GALAXIES.map((g) => g.id);

export function getGalaxy(id) {
  return GALAXIES.find((g) => g.id === id) || GALAXIES[0];
}

// Nebulae and clusters, drawn as particle clouds at their real positions.
export const NEBULAE = [
  { id: 'm42', name: 'Orion Nebula · M42', kind: 'Emission nebula · stellar nursery', constellation: 'Orion', ra: 83.822, dec: -5.391, ly: 1344, radiusLy: 12, style: 'emission', colA: [1.0, 0.32, 0.5], colB: [0.45, 0.6, 1.0] },
  { id: 'carina', name: 'Carina Nebula · NGC 3372', kind: 'Emission nebula · home of Eta Carinae', constellation: 'Carina', ra: 161.265, dec: -59.866, ly: 8500, radiusLy: 115, style: 'emission', colA: [1.0, 0.36, 0.3], colB: [1.0, 0.7, 0.4] },
  { id: 'lagoon', name: 'Lagoon Nebula · M8', kind: 'Emission nebula', constellation: 'Sagittarius', ra: 270.904, dec: -24.387, ly: 4100, radiusLy: 55, style: 'emission', colA: [1.0, 0.34, 0.55], colB: [0.6, 0.5, 1.0] },
  { id: 'eagle', name: 'Eagle Nebula · M16', kind: 'Emission nebula · the Pillars of Creation', constellation: 'Serpens', ra: 274.7, dec: -13.807, ly: 5700, radiusLy: 35, style: 'emission', colA: [0.95, 0.5, 0.3], colB: [0.35, 0.8, 0.75] },
  { id: 'north_america', name: 'North America Nebula · NGC 7000', kind: 'Emission nebula', constellation: 'Cygnus', ra: 314.75, dec: 44.37, ly: 2590, radiusLy: 50, style: 'emission', colA: [1.0, 0.28, 0.36], colB: [0.9, 0.4, 0.6] },
  { id: 'crab', name: 'Crab Nebula · M1', kind: 'Supernova remnant from the year 1054', constellation: 'Taurus', ra: 83.633, dec: 22.015, ly: 6500, radiusLy: 5.5, style: 'remnant', colA: [1.0, 0.5, 0.25], colB: [0.45, 0.7, 1.0] },
  { id: 'ring', name: 'Ring Nebula · M57', kind: 'Planetary nebula · shell of a dying star', constellation: 'Lyra', ra: 283.396, dec: 33.029, ly: 2570, radiusLy: 1.3, style: 'planetary', colA: [1.0, 0.4, 0.3], colB: [0.3, 0.85, 0.8] },
  { id: 'helix', name: 'Helix Nebula · NGC 7293', kind: 'Planetary nebula', constellation: 'Aquarius', ra: 337.411, dec: -20.837, ly: 655, radiusLy: 2.9, style: 'planetary', colA: [1.0, 0.45, 0.3], colB: [0.35, 0.75, 0.95] },
  { id: 'pleiades', name: 'Pleiades · M45', kind: 'Open cluster wrapped in blue reflection haze', constellation: 'Taurus', ra: 56.871, dec: 24.105, ly: 444, radiusLy: 8, style: 'haze', colA: [0.4, 0.58, 1.0], colB: [0.7, 0.8, 1.0] },
];

// Solar-system bodies drawn as pixel-art sprites. `a` is the orbit radius in
// AU, `L0` the mean longitude at J2000 and `n` its rate in degrees per day,
// which place each planet to within a few degrees for any date. `r` is the
// drawn radius in AU, exaggerated hundreds of times so planets can be seen.
export const PLANETS = [
  { id: 'venus', name: 'Venus', info: 'Rocky planet · 0.95 Earth diameters · permanent cloud cover', a: 0.7233, L0: 181.98, n: 1.6021302, r: 0.03, type: 0, bands: 3, colA: [0.95, 0.86, 0.62], colB: [0.88, 0.76, 0.5], tilt: 0.05, spin: 0.02 },
  { id: 'earth', name: 'Earth', info: 'Home · 12,742 km across', a: 1.0, L0: 100.46, n: 0.9856091, r: 0.02, type: 2, colA: [0.16, 0.36, 0.78], colB: [0.3, 0.55, 0.26], caps: 1, tilt: 0.41, spin: 0.05 },
  { id: 'mars', name: 'Mars', info: 'Rocky planet · 0.53 Earth diameters · polar ice caps', a: 1.5237, L0: 355.43, n: 0.5240208, r: 0.04, type: 1, colA: [0.8, 0.42, 0.24], colB: [0.5, 0.24, 0.16], caps: 1, tilt: 0.4, spin: 0.05 },
  { id: 'jupiter', name: 'Jupiter', info: 'Gas giant · 11.2 Earth diameters · 95 known moons', a: 5.2026, L0: 34.4, n: 0.0830853, r: 0.25, type: 0, bands: 9, colA: [0.86, 0.74, 0.58], colB: [0.62, 0.42, 0.3], spot: 1, tilt: 0.05, spin: 0.09 },
  { id: 'saturn', name: 'Saturn', info: 'Ringed gas giant · 9.4 Earth diameters', a: 9.5549, L0: 49.95, n: 0.0334442, r: 0.2, type: 0, bands: 6, colA: [0.92, 0.82, 0.6], colB: [0.76, 0.64, 0.44], ring: 1, tilt: 0.45, spin: 0.08 },
  { id: 'uranus', name: 'Uranus', info: 'Ice giant · 4 Earth diameters · rotates on its side', a: 19.2184, L0: 313.23, n: 0.0117258, r: 0.3, type: 0, bands: 2, colA: [0.6, 0.88, 0.9], colB: [0.5, 0.8, 0.86], tilt: 1.45, spin: 0.05 },
  { id: 'neptune', name: 'Neptune', info: 'Ice giant · 3.9 Earth diameters', a: 30.1104, L0: 304.88, n: 0.005981, r: 0.4, type: 0, bands: 4, colA: [0.28, 0.45, 0.95], colB: [0.2, 0.32, 0.8], tilt: 0.4, spin: 0.06 },
];

export const MOON = { id: 'moon', name: 'The Moon', info: "Earth's satellite · 3,474 km across", r: 0.004, type: 3, colA: [0.74, 0.73, 0.7], colB: [0.42, 0.42, 0.44], tilt: 0.1, spin: 0.012 };

// Asteroids: real orbit sizes; where they are along the orbit is not tracked.
export const ASTEROIDS = [
  { id: 'eros', name: '433 Eros', info: 'Near-Earth asteroid · 34 km long', a: 1.46 },
  { id: 'vesta', name: '4 Vesta', info: 'Main-belt protoplanet · 525 km across', a: 2.36 },
  { id: 'ida', name: '243 Ida', info: 'Main-belt asteroid with its own moon · 60 km long', a: 2.86 },
  { id: 'bennu', name: '101955 Bennu', info: 'Carbonaceous asteroid sampled by OSIRIS-REx · 490 m across', a: 1.13 },
];

// Stars worth a visit when picking a random destination.
export const FAMOUS_STARS = ['Sirius', 'Betelgeuse', 'Rigel', 'Vega', 'Antares', 'Polaris', 'Arcturus', 'Aldebaran', 'Deneb', 'Canopus', 'Rigil Kentaurus', 'Altair'];

// Everything the "travel somewhere" button can pick.
export const TOUR_IDS = [
  ...GALAXY_IDS,
  ...NEBULAE.map((n) => n.id),
  ...PLANETS.map((pl) => pl.id),
  'moon', 'sun', 'comet',
  ...FAMOUS_STARS.map((name) => `star:${name}`),
];
