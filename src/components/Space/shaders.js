// GLSL for the pixel-art space background.

const NOISE = /* glsl */ `
  float hash3(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float a = 0.5;
    float s = 0.0;
    for (int i = 0; i < 4; i++) {
      s += a * vnoise(p);
      p = p * 2.03 + 17.1;
      a *= 0.5;
    }
    return s / 0.9375;
  }
  float bayer4(vec2 p) {
    vec2 q = mod(floor(p), 4.0);
    float x = q.x;
    float y = q.y;
    float v = 0.0;
    // 4x4 ordered-dither matrix built from two 2x2 levels.
    float x1 = mod(x, 2.0); float y1 = mod(y, 2.0);
    float x2 = floor(x / 2.0); float y2 = floor(y / 2.0);
    v += (x1 == y1 ? (x1 == 0.0 ? 0.0 : 1.0) : (x1 == 1.0 ? 2.0 : 3.0)) * 4.0;
    v += (x2 == y2 ? (x2 == 0.0 ? 0.0 : 1.0) : (x2 == 1.0 ? 2.0 : 3.0));
    return (v + 0.5) / 16.0;
  }
`;

// ---------------------------------------------------------------- sky dome
export const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const DOME_FRAG = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uPole;
  uniform vec3 uCenter;
  uniform vec3 uGalY;
  uniform float uGain;
  ${NOISE}
  void main() {
    vec3 d = normalize(vDir);

    // Galactic latitude / longitude of this direction.
    float sb = dot(d, uPole);
    float b = asin(clamp(sb, -1.0, 1.0));
    vec3 ip = normalize(d - uPole * sb);
    float cl = dot(ip, uCenter);
    float l = atan(dot(ip, uGalY), cl);

    // The band of the Milky Way: wide and bright toward the centre.
    float toward = smoothstep(-0.4, 1.0, cl);
    float width = mix(0.085, 0.2, toward);
    float core = exp(-(b * b) / (2.0 * width * width));
    float along = 0.22 + 0.78 * pow(0.5 * (cl + 1.0), 2.0);
    float n = fbm(d * 5.0);
    float n2 = fbm(d * 13.0 + 4.0);
    float glow = core * along * (0.35 + 1.1 * n);
    float bulge = exp(-(l * l) / (2.0 * 0.24 * 0.24) - (b * b) / (2.0 * 0.13 * 0.13));
    glow += bulge * 0.75 * (0.6 + 0.6 * n2);

    // The Great Rift: dust lanes splitting the band.
    float rift = exp(-pow(b - 0.03 * sin(l * 3.0), 2.0) / (2.0 * 0.03 * 0.03));
    float dust = rift * smoothstep(0.38, 0.62, n2) * smoothstep(-0.7, 0.5, cl);
    glow *= 1.0 - 0.85 * dust;

    vec3 col = mix(vec3(0.42, 0.5, 0.78), vec3(1.0, 0.82, 0.6), clamp(bulge * 1.4 + toward * 0.25, 0.0, 1.0)) * glow * 0.3;

    gl_FragColor = vec4(col * uGain, 1.0);
  }
`;

// ------------------------------------------------------------- real stars
export const STAR_VERT = /* glsl */ `
  attribute float aAbs;   // absolute magnitude
  attribute vec3 aColor;
  attribute float aSeed;
  uniform float uTime;
  uniform vec3 uCam;      // camera position in parsecs
  uniform float uShell;
  varying vec3 vColor;
  varying float vSize;
  void main() {
    // Apparent brightness depends on how far the camera is from each star,
    // so the sky changes as you travel.
    vec3 rel = position - uCam;
    float d = length(rel);
    float mag = aAbs + 5.0 * log(max(d, 1e-5)) / 2.302585 - 5.0;
    float size = mag < 0.5 ? 5.0 : (mag < 2.0 ? 3.0 : (mag < 3.4 ? 2.0 : 1.0));
    float f = clamp((8.0 - mag) / 4.6, 0.0, 1.0);
    float inten = mag < 3.4 ? 1.0 : mix(0.13, 0.95, pow(f, 1.5));
    float tw = 1.0 + 0.2 * sin(uTime * (0.7 + aSeed * 2.3) + aSeed * 50.0);
    vColor = aColor * inten * tw;
    vSize = size;
    gl_PointSize = size;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(rel / max(d, 1e-9) * uShell, 1.0);
    // Too faint to see, or the star we are parked beside (drawn as a disc).
    if (mag > 8.2 || d < 0.02) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

export const STAR_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vSize;
  void main() {
    vec2 c = floor(gl_PointCoord * vSize) - floor(vSize * 0.5);
    float ax = abs(c.x);
    float ay = abs(c.y);
    float a = 1.0;
    if (vSize > 4.5) {
      if (ax > 0.5 && ay > 0.5) {
        if (ax > 1.5 || ay > 1.5) discard;
        a = 0.35;
      } else {
        float d = max(ax, ay);
        a = d < 0.5 ? 1.0 : (d < 1.5 ? 0.7 : 0.3);
      }
    } else if (vSize > 2.5) {
      if (ax > 0.5 && ay > 0.5) discard;
      a = (ax + ay) < 0.5 ? 1.0 : 0.45;
    } else if (vSize > 1.5) {
      a = 0.8;
    }
    gl_FragColor = vec4(vColor * a, 1.0);
  }
`;

// ----------------------------------------------------------- galaxy points
export const GALAXY_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  uniform float uPx;
  uniform float uGain;
  varying vec3 vColor;
  void main() {
    vColor = aColor * uGain;
    gl_PointSize = clamp(floor(aSize * uPx + 0.5), 1.0, 7.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const GALAXY_FRAG = /* glsl */ `
  varying vec3 vColor;
  void main() {
    gl_FragColor = vec4(vColor, 1.0);
  }
`;

export const DUST_VERT = /* glsl */ `
  attribute float aAlpha;
  uniform float uPx;
  uniform float uFade;
  uniform float uEdge;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vAlpha = aAlpha * uFade;
    gl_PointSize = clamp(floor(1.4 * uPx + 0.5), 1.0, 9.0);
    gl_Position = projectionMatrix * mv;
    // On edge-on discs only dust in front of the nucleus can hide it.
    if (uEdge > 0.5 && mv.z < c.z) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

export const DUST_FRAG = /* glsl */ `
  varying float vAlpha;
  void main() {
    gl_FragColor = vec4(0.035, 0.02, 0.015, vAlpha);
  }
`;

// Blinking "you are here" marker.
export const MARKER_VERT = /* glsl */ `
  uniform float uTime;
  varying float vBlink;
  void main() {
    vBlink = 0.55 + 0.45 * step(0.0, sin(uTime * 3.0));
    gl_PointSize = 3.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const MARKER_FRAG = /* glsl */ `
  varying float vBlink;
  void main() {
    vec2 c = floor(gl_PointCoord * 3.0) - 1.0;
    if (abs(c.x) > 0.5 && abs(c.y) > 0.5) discard;
    gl_FragColor = vec4(vec3(1.0, 0.95, 0.35) * vBlink, 1.0);
  }
`;

// ------------------------------------------------ comet / meteor particles
export const TRAIL_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  uniform float uScale;
  uniform float uFade;
  varying vec3 vColor;
  void main() {
    vColor = aColor * uFade;
    gl_PointSize = clamp(floor(aSize * max(1.0, uScale * 0.7) + 0.5), 1.0, 8.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// --------------------------------------------------- planets and asteroids
export const SPRITE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const PLANET_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uPix;     // quad edge length in screen pixels
  uniform float uExtent;  // quad half-size in planet radii
  uniform vec3 uLight;    // direction to the Sun in sprite space
  uniform float uType;    // 0 banded, 1 rocky, 2 earth, 3 cratered
  uniform vec3 uColA;
  uniform vec3 uColB;
  uniform float uBands;
  uniform float uSpot;
  uniform float uRing;
  uniform float uCaps;
  uniform float uTime;
  uniform float uSpin;
  uniform float uTilt;
  uniform float uSeed;
  uniform float uFade;
  ${NOISE}
  void main() {
    // Snap to a texel grid matched to the screen so the sprite stays chunky.
    float N = max(8.0, floor(uPix + 0.5));
    vec2 cell = floor(vUv * N);
    vec2 p = ((cell + 0.5) / N * 2.0 - 1.0) * uExtent;
    float r2 = dot(p, p);

    float ct = cos(uTilt);
    float st = sin(uTilt);

    bool onRing = false;
    bool ringFront = false;
    vec3 ringCol = vec3(0.0);
    if (uRing > 0.5) {
      vec2 q = vec2(p.x * ct + p.y * st, -p.x * st + p.y * ct);
      float rr = length(vec2(q.x, q.y / 0.34));
      if (rr > 1.28 && rr < 2.32 && !(rr > 1.9 && rr < 2.0)) {
        onRing = true;
        ringFront = q.y < 0.0;
        float lanes = step(0.5, fract(rr * 7.0));
        ringCol = mix(uColA, uColB, lanes * 0.6) * (rr < 1.52 ? 0.55 : 0.95);
        // Shadow of the planet falling across the far side of the rings.
        if (!ringFront && abs(q.x) < 0.95 && uLight.z > -0.2) ringCol *= 0.45;
      }
    }

    vec3 col;
    if (r2 < 1.0 && !(onRing && ringFront)) {
      vec3 n = vec3(p, sqrt(1.0 - r2));
      vec3 t = vec3(n.x * ct + n.y * st, -n.x * st + n.y * ct, n.z);
      float lat = asin(clamp(t.y, -1.0, 1.0));
      float lon = atan(t.x, t.z) + uTime * uSpin + uSeed;
      vec3 sp = vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon));

      if (uType < 0.5) {
        float w = fbm(sp * vec3(2.0, 7.0, 2.0) + uSeed);
        float band = sin(lat * uBands + w * 2.6);
        float q = floor((band * 0.5 + 0.5) * 3.0 + 0.5) / 3.0;
        col = mix(uColB, uColA, q);
        if (uSpot > 0.5) {
          float dl = mod(lon + 3.14159, 6.28318) - 3.14159;
          vec2 e = vec2(dl / 0.42, (lat + 0.38) / 0.16);
          if (dot(e, e) < 1.0) col = vec3(0.78, 0.3, 0.2);
        }
      } else if (uType < 1.5) {
        float f = fbm(sp * 2.6 + uSeed);
        col = f > 0.62 ? uColB * 0.8 : (f > 0.48 ? uColB : uColA);
        if (uCaps > 0.5 && abs(lat) > 1.27 + 0.08 * f) col = vec3(0.95);
      } else if (uType < 2.5) {
        float f = fbm(sp * 2.3 + uSeed);
        col = f > 0.53 ? (f > 0.64 ? vec3(0.55, 0.45, 0.28) : uColB) : (f < 0.4 ? uColA * 0.75 : uColA);
        if (abs(lat) > 1.2 + 0.1 * f) col = vec3(0.95);
        float cloud = fbm(sp * 3.4 + vec3(uTime * 0.02, 0.0, 9.0));
        if (cloud > 0.62) col = mix(col, vec3(1.0), 0.85);
      } else {
        float f = fbm(sp * 3.0 + uSeed);
        col = f > 0.52 ? uColB : uColA;
        vec3 g = sp * 5.0;
        vec3 gi = floor(g);
        vec3 gf = fract(g) - 0.5;
        float h = hash3(gi + uSeed);
        if (h > 0.6) {
          float cd = length(gf);
          if (cd < 0.3) col *= cd > 0.22 ? 1.15 : 0.72;
        }
      }

      float diff = dot(n, uLight);
      float l = clamp(diff * 1.15 + 0.06, 0.0, 1.0);
      float lv = min(1.0, floor(l * 4.0 + bayer4(cell)) / 4.0);
      col *= 0.06 + 0.94 * lv;
    } else if (onRing) {
      col = ringCol * (0.45 + 0.55 * clamp(uLight.z + 0.6, 0.0, 1.0));
    } else {
      discard;
    }
    gl_FragColor = vec4(col * uFade, 1.0);
  }
`;

export const ASTEROID_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uPix;
  uniform vec3 uLight;
  uniform float uTime;
  uniform float uSpin;
  uniform float uSeed;
  uniform float uFade;
  ${NOISE}
  void main() {
    float N = max(5.0, floor(uPix + 0.5));
    vec2 cell = floor(vUv * N);
    vec2 p = (cell + 0.5) / N * 2.0 - 1.0;
    float a = uTime * uSpin;
    float ca = cos(a);
    float sa = sin(a);
    vec2 q = vec2(p.x * ca + p.y * sa, -p.x * sa + p.y * ca);
    float ang = atan(q.y, q.x);
    float rad = 0.5 + 0.42 * vnoise(vec3(cos(ang) * 1.3, sin(ang) * 1.3, uSeed));
    rad *= 1.0 - 0.25 * abs(sin(ang + uSeed));
    float r = length(q);
    if (r > rad) discard;
    vec2 nn = p / max(rad, 0.001);
    vec3 n = vec3(nn, sqrt(max(0.0, 1.0 - dot(nn, nn))));
    float f = vnoise(vec3(q * 3.5, uSeed * 3.0));
    vec3 col = f > 0.55 ? vec3(0.34, 0.3, 0.27) : vec3(0.5, 0.45, 0.4);
    if (vnoise(vec3(q * 6.0, uSeed + 5.0)) > 0.72) col *= 0.65;
    float l = clamp(dot(n, uLight) * 1.1 + 0.1, 0.0, 1.0);
    float lv = min(1.0, floor(l * 3.0 + bayer4(cell)) / 3.0);
    gl_FragColor = vec4(col * (0.08 + 0.92 * lv) * uFade, 1.0);
  }
`;

// A star seen up close: granulated disc with a stippled corona.
export const SUN_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uPix;
  uniform float uExtent;
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uSeed;
  uniform float uFade;
  ${NOISE}
  void main() {
    float N = max(8.0, floor(uPix + 0.5));
    vec2 cell = floor(vUv * N);
    vec2 p = ((cell + 0.5) / N * 2.0 - 1.0) * uExtent;
    float r = length(p);
    vec3 col;
    if (r < 1.0) {
      vec3 n = vec3(p, sqrt(1.0 - r * r));
      float gran = fbm(n * 5.0 + vec3(uSeed, uTime * 0.04, 0.0));
      float spots = step(0.74, fbm(n * 2.2 + uSeed + 7.0));
      float limb = 0.5 + 0.5 * n.z;
      float l = clamp(limb * (0.78 + 0.5 * gran) - spots * 0.3, 0.0, 1.2);
      float lv = floor(l * 5.0 + bayer4(cell)) / 5.0;
      col = mix(uColor, vec3(1.0), 0.25) * min(lv * 1.1, 1.0);
    } else {
      float ang = atan(p.y, p.x);
      float rays = 0.6 + 0.4 * vnoise(vec3(cos(ang) * 3.0, sin(ang) * 3.0, uSeed + uTime * 0.05));
      float glow = exp(-(r - 1.0) * 2.6) * rays;
      if (glow < bayer4(cell) * 0.9 + 0.08) discard;
      col = uColor * (0.35 + 0.5 * glow);
    }
    gl_FragColor = vec4(col * uFade, 1.0);
  }
`;

// ------------------------------------------------ final pixel-art post pass
export const POST_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const POST_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform float uBright;
  uniform float uLevels;
  ${NOISE}
  void main() {
    vec3 c = texture2D(tScene, vUv).rgb * uBright;
    // Clamp by the brightest channel so saturated cores keep their colour.
    float peak = max(c.r, max(c.g, c.b));
    if (peak > 1.0) c = mix(c / peak, vec3(1.0), clamp((peak - 1.0) * 0.12, 0.0, 0.6));
    // Posterise with ordered dithering so soft glows become stippled pixels.
    float d = bayer4(gl_FragCoord.xy) - 0.5;
    c = floor(c * uLevels + 0.5 + d * 0.95) / uLevels;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }
`;
