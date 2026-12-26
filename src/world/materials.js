import * as THREE from 'three';
import { LOOK } from '#look';
import { watchRings } from './rings.js';
import { oneSun, RINGS } from './sun.js';
import { lowBeam } from './headlights.js';
import { turned } from './slivers.js';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import { LampLight, LAMP_GLSL } from './lamplight.js';
import { noises, facadeTextures, surfaceTextures, propTextures, leafTexture, noiseTexture, SURF_SCALE, SHOP, FOLK } from './textures.js';
import { NEW } from '../look.js';
import { layer } from './grounds.js';
import { loadPhotos, photographed, streetSheet, leafPhotos, FACED, GROUND_SIZE, WALL_SIZE } from './photo.js';
import { LEVEL, LEVELS, SMALL } from '../level.js';
import { ambient, AMBIENT_GLSL } from './ambient.js';
import { roads, ROAD_GLSL } from './roads.js';
import { SHELTERS, STEP } from './posters.js';
import { FRONTS, HOMELY, OLD, PIC } from './quarters.js';
import { adverts, hangAdverts } from './ads.js';
import { PLATE } from './plates.js';
import { COLD } from './rooms.js';
import { roundU, ROUND_GLSL } from './round.js';
import { SANE } from '../picture/quad.js';
import { grain, grainTexture, BARK, CAST, METAL, PEEL, STONE } from './grain.js';

/** Uniforms shared by every material; the sky updates them. */
export const U = {
  night: { value: 0 },
  time: { value: 0 },
  noise: { value: null },
  wet: { value: 0 }, // how wet surfaces are, 0..1
  rain: { value: 0 }, // how hard it is raining now, 0..1
  sun: { value: new THREE.Vector3(0, 1, 0) }, // towards the sun (or moon)
  day: { value: 1 },
  awake: { value: 0.4 }, // how many people at home have a light on, 0..1
  // last frame, for reflections in wet streets
  prevColor: { value: null },
  prevDepth: { value: null },
  prevVP: { value: new THREE.Matrix4() },
  clip: { value: new THREE.Vector2(0.35, 40000) },
  reach: { value: 0 }, // 1 while the last picture can tell where small things stand in the sun
  fine: { value: new THREE.Vector2(1, 0) }, // see finer()
  eyes: { value: null }, // how far the driver's eyes are open: see EYES in picture/quad.js
  crown: { value: new THREE.Vector4(0, 0, 25, 57) }, // where the cab is, and from how many metres to how many the crown of a tree goes over into its form from afar
  edge: { value: new THREE.Vector4(0, 0, 600, 800) }, // where the cab is, and from how many metres to how many a tree and whatever stands along the street fades away: see EDGE
  trunk: { value: new THREE.Vector4(0, 0, 290, 380) }, // the same for trunks
  fresh: { value: [0, 1, 2].map(() => new THREE.Vector3(0, 0, 1)) }, // the pieces of the city whose details came last: where they are, and how much of them is there already: see FRESH
  turn: { value: 0 }, // grain that changes with every picture, where pictures are put together; 0 elsewhere
};

export const lamplight = new LampLight();

const GLSL_HASH = /* glsl */ `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;

const { contact = 0, round = 0 } = NEW ? LEVELS[LEVEL] : {};
const LAST = 'uniform sampler2D prevDepth; uniform mat4 prevVP; uniform vec2 clip; uniform float uTurn;\n';
/** The last few centimetres of every shadow, too fine for the shadow maps: a short walk towards the sun through the depth of the last picture. */
const CONTACT_GLSL = /* glsl */ `
#define CONTACT
uniform float uReach; uniform vec3 uSunAt;
float sunContact(vec3 p, vec3 n){
  float l = length(p - cameraPosition); if (uReach <= 0. || l > 55. || dot(n, uSunAt) <= 0.) return 1.;
  float len = min(.14 + l * .035, 1.2), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uTurn + 3.7, vec2(.06711056, .00583715))));
  vec4 a = prevVP * vec4(p + n * (.006 + l * .0016), 1.), d = prevVP * vec4(uSunAt * len, 0.);
  for (int i = 0; i < ${contact}; i++) {
    float t = (float(i) + j) / ${contact}.; vec4 c = a + d * t * (.35 + .65 * t); vec2 q = c.xy / c.w * .5 + .5;
    if (c.w <= .4 || min(q.x, q.y) < 0. || max(q.x, q.y) > 1.) break;
    float z = textureLod(prevDepth, q, 0.).r, over = c.w - clip.x * clip.y / (clip.y - z * (clip.y - clip.x));
    if (over > .006 + .0012 * c.w && over < .16 + .012 * l) return smoothstep(38., 55., l) + .12 * t;
  }
  return 1.;
}
`;

// Asphalt: how bright it is, of its photographs (with less, side streets at night are a black hole), and how much of the sun and the sky it throws back while it is dry.
// With all of it a road towards the sun is as pale as the pavement beside it.
const TAR = 0.56, GLARE = 0.35;

/** How far a tree has gone over into its form from afar, 0 to 1: see Both in props.js. By where the cab is and not the lens, so that shadows and the mirror agree. */
const NEARER = 'attribute vec4 aFar; uniform vec4 uCrown;\nfloat faraway() { return smoothstep(uCrown.z, uCrown.w, distance((modelMatrix * instanceMatrix[3]).xz, uCrown.xy)); }';

/** The city comes in squares of 250 m. So that nobody sees a whole row of trees turn up at once, each comes in by itself, from how far it is: 0 not there yet, 1 there. */
const EDGE = 'uniform vec4 uEdge;\nfloat here() { return smoothstep(uEdge.w, uEdge.z, distance((modelMatrix * instanceMatrix[3]).xz, uEdge.xy)); }';
/** A dot after the other instead of see-through, in another order in every picture where pictures are put together. */
const DOTS = (share) => `if (${share} < .996 && ${share} < fract(52.9829189 * fract(dot(gl_FragCoord.xy + uTurn, vec2(.06711056, .00583715))))) discard;`;
/** What hangs on the houses of a piece comes in all together, but not from one picture to the next. */
export const FRESH = 'uniform vec3 uFresh[3];\nfloat shown() { float s = 1.; for (int i = 0; i < 3; i++) if (distance(uFresh[i].xy, modelMatrix[3].xz) < 1.) s = uFresh[i].z; return s; }';

/** Where the picture is put together from several smaller ones, every texture and drawn edge may be as fine as the whole will be. */
function finer(shader) {
  shader.uniforms.uFine = U.fine;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment)
    .replace(/\btexture(2D)?\(\s*(?=t[A-Z]|map\b)/g, 'fineTex(')
    .replace('#include <common>', `
      uniform vec2 uFine; // share of the width, and the same as steps between the sizes of a texture
      vec4 fineTex(sampler2D t, vec2 p){ return texture(t, p, uFine.y); }
      vec4 fineTex(highp sampler2DArray t, vec3 p){ return texture(t, p, uFine.y); }
      vec4 fineTex(highp sampler2DArray t, vec3 p, float more){ return texture(t, p, uFine.y + more); }
      #define dFdx(what) (dFdx(what) * uFine.x)
      #define dFdy(what) (dFdy(what) * uFine.x)
      #define fwidth(what) (fwidth(what) * uFine.x)
      #include <common>`);
}

/** White in every corner, for a shape that shares its shader with others that are painted corner by corner. */
export const white = (g) => g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));

export async function makeMaterials(scene, camera, shadowMapSize) {
  const csm = new CSM({
    parent: scene, camera, cascades: 3, maxFar: 420, mode: 'custom', shadowMapSize,
    customSplitsCallback: (n, near, far, out) => out.push(26 / far, 110 / far, 1),
    lightDirection: new THREE.Vector3(-1, -1, 0).normalize(), lightMargin: 260, lightFar: 1200, shadowBias: -0.0002,
  });
  csm.fade = true;
  THREE.ShaderChunk.lights_fragment_begin = oneSun(THREE.ShaderChunk.lights_fragment_begin); // where CSM has put its own
  THREE.ShaderChunk.lights_pars_begin = lowBeam(THREE.ShaderChunk.lights_pars_begin);
  THREE.ShaderChunk.defaultnormal_vertex = turned(THREE.ShaderChunk.defaultnormal_vertex);
  watchRings(csm);
  for (const l of csm.lights) l.shadow.normalBias = 0.06;

  await noises();
  const grains = NEW && await grainTexture();
  /** Registers a lit material: cascaded shadows plus an optional shader patch. relief: fine bumps for what has no photograph, see grain.js.
      moves: it does not stand where the last picture had it, so it cannot look itself up there. */
  function lit(name, material, patch, { relief, moves } = {}) {
    csm.setupMaterial(material);
    const base = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      base(shader, renderer);
      shader.uniforms.uNight = U.night;
      shader.uniforms.uTime = U.time;
      shader.uniforms.tNoise = U.noise;
      shader.uniforms.uWet = U.wet;
      shader.uniforms.uRain = U.rain;
      shader.uniforms.uSun = U.sun;
      shader.uniforms.uDay = U.day;
      for (const k of ['prevDepth', 'prevVP', 'clip']) shader.uniforms[k] = U[k];
      shader.uniforms.uTurn = U.turn;
      patch?.(shader);
      if (relief && grains) grain(shader, grains, relief);
      shader.uniforms.tLamp = lamplight.map;
      shader.uniforms.uLampAt = lamplight.at;
      shader.uniforms.uLampFar = lamplight.far;
      shader.uniforms.uLampEye = lamplight.eye;
      shader.uniforms.uLampOn = U.night;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + (NEW ? '#define PHOTO\n' : '') + LAMP_GLSL + (NEW ? AMBIENT_GLSL : '') + LAST + SANE + (contact && !moves ? CONTACT_GLSL : '') + (round ? ROUND_GLSL : ''))
        // the grain in soft shadows changes from picture to picture, and is gone once they are put together
        .replace('#include <shadowmap_pars_fragment>', THREE.ShaderChunk.shadowmap_pars_fragment.replaceAll('interleavedGradientNoise( gl_FragCoord.xy )', 'interleavedGradientNoise( gl_FragCoord.xy + uTurn )') + RINGS)
        .replace('#include <opaque_fragment>', `
          if (uLampOn > .01) outgoingLight += diffuseColor.rgb * fLampK${NEW ? ' * (1. - aBore)' : ''} * lampLight(cameraPosition - (vec4(vViewPosition, 0.) * viewMatrix).xyz, normalize((vec4(normal, 0.) * viewMatrix).xyz));
          #include <opaque_fragment>`)
        // the brightest glints are more than a dot of the picture can hold. And what is not a number gets the colour of the air, darker: on a Samsung a driver saw a black road
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          #ifdef USE_FOG
            if (wild(gl_FragColor.rgb + gl_FragColor.a))
              #ifdef OPAQUE
                gl_FragColor.rgb = fogColor * .3;
              #else
                gl_FragColor = vec4(0.); // see-through things are not there then
              #endif
          #endif
          gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1e3));`);
      if (round) Object.assign(shader.uniforms, roundU);
      if (contact && !moves) {
        shader.uniforms.uReach = U.reach;
        shader.uniforms.uSunAt = U.sun;
        shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin
          .replace('IncidentLight directLight;', 'IncidentLight directLight;\nfloat sunlit = sunContact(cameraPosition - (vec4(vViewPosition, 0.) * viewMatrix).xyz, normalize((vec4(geometryNormal, 0.) * viewMatrix).xyz));')
          .replaceAll('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunlit;'));
      }
      if (NEW) {
        Object.assign(shader.uniforms, ambient.uniforms);
        // sky light and light bounced off the houses, instead of the same grey everywhere
        shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', `
          #include <lights_fragment_maps>
          #ifdef RE_IndirectDiffuse
          {
            vec3 wN = normalize((vec4(normal, 0.) * viewMatrix).xyz), wP = cameraPosition - (vec4(vViewPosition, 0.) * viewMatrix).xyz;
            #ifndef AMBIENT_READ
              ambientAt(wP, wN);
            #endif
            irradiance = mix(irradiance * .8, ambientE(wN), ambK);
            #ifdef RE_IndirectSpecular
              vec3 wR = reflect(normalize(wP - cameraPosition), wN);
              vec3 around = mix(ambientL(wR), radiance * 2.2, ambientOpen(wR));
              #ifdef ROUND
                // polished things mirror the street itself; on dull ones the grid's own light is the better guess
                float trust = roundTrust(wP), dull = smoothstep(.45, .72, material.roughness);
                if (trust * (1. - dull) > 0.) { vec4 q = roundAt(wP, wR, material.roughness); around = mix(around, q.rgb + max(1. - q.a, 0.) * radiance * 2.2, trust * (1. - dull)); }
              #endif
              radiance = mix(radiance, around, ambK);
              #ifdef USE_CLEARCOAT
                // lacquer mirrors the houses too, not only the sky
                vec3 wC = reflect(normalize(wP - cameraPosition), normalize((vec4(geometryClearcoatNormal, 0.) * viewMatrix).xyz));
                vec3 coat = mix(ambientL(vec3(wC.x, max(wC.y, -.2), wC.z)) * (wC.y < 0. ? .45 : 1.), clearcoatRadiance * 1.35, ambientOpen(wC));
                #ifdef ROUND
                  if (trust > 0.) { vec4 q = roundAt(wP, wC, max(material.clearcoatRoughness, .09)); coat = mix(coat, q.rgb + max(1. - q.a, 0.) * clearcoatRadiance * 1.8, trust); }
                #endif
                clearcoatRadiance = mix(clearcoatRadiance, coat, ambK);
              #endif
            #endif
          }
          #endif`);
      }
      if (LEVELS[LEVEL].fine && NEW) finer(shader);
    };
    material.customProgramCacheKey = () => name;
    material.userData.moves = !!moves;
    return material;
  }

  U.noise.value = noiseTexture();
  const surface = await surfaceTextures(NEW ? photographed : undefined);
  const [facade, photo, sheet, sprays] = await Promise.all([facadeTextures(), ...(NEW ? [loadPhotos({ ...surface }), streetSheet(), leafPhotos()] : [])]);
  if (photo) Object.assign(surface, photo.ground);
  const props = await propTextures();
  hangAdverts();

  const wallUniforms = photo && { tWall: { value: photo.wall.map }, tWallMat: { value: photo.wall.mat }, uWall: { value: WALL_SIZE.map((v) => 1 / v) } };

  // ------------------------------------------------------------ building facades and roofs
  const building = lit('building', new THREE.MeshStandardMaterial({ envMapIntensity: 1, shadowSide: NEW ? THREE.DoubleSide : null, defines: NEW ? { STANDARD: '', AMBIENT_READ: '' } : { STANDARD: '' } }), (s) => {
    s.uniforms.uAwake = U.awake;
    s.uniforms.tFacade = { value: facade.map };
    s.uniforms.tFacadeMat = { value: facade.mat };
    if (photo) Object.assign(s.uniforms, wallUniforms, { tSheet: { value: sheet } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 info; attribute vec4 bal; attribute vec4 tint; attribute vec4 ware;
        varying vec2 vB; varying vec3 vWP; varying vec3 vWN;
        flat varying vec4 vInfo; flat varying vec4 vBal, vTint, vWare;
        float round_(vec2 p, float x, float z, float r) { return smoothstep(r, r * .4, distance(p, vec2(x, z))); }
        /** How little is spent on the walls here, 0 to 1: least in Kolonaki, by the gardens and along Kifisias, most round Omonia, Metaxourgio, Exarchia and Acharnon. */
        float rough_(vec2 p) {
          float poor = max(max(round_(p, -650., -1000., 700.), round_(p, -1250., -700., 800.)), max(round_(p, 60., -1300., 600.), round_(p, -500., -2300., 1000.)));
          float rich = max(max(round_(p, 700., -250., 800.), round_(p, 1500., -150., 800.)), max(round_(p, 3300., -3300., 2200.), round_(p, -50., 250., 700.)));
          return clamp(.45 + .55 * poor - .45 * rich, 0., 1.);
        }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vB = uv; vInfo = info; vBal = bal; vWare = ware; vTint = vec4(pow(tint.rgb, vec3(2.2)), 0.);
        vWP = (modelMatrix * vec4(position, 1.)).xyz; vWN = normal;
        float part = tint.w > .5 ? 0. : floor(tint.w * 255. + .5); // of town, see quarters.js
        vTint.w = part * 4. + 1. + (part < .5 ? rough_(vWP.xz) : part < 1.5 ? 1.2 : part < 2.5 ? -.8 : part < 3.5 ? .15 : part < 4.5 ? .75 : part < 8.5 ? .1 : part < 9.5 ? -.55 : .2);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        precision highp sampler2DArray;
        uniform sampler2DArray tFacade, tFacadeMat; uniform sampler2D tNoise; uniform float uNight, uWet, uDay, uAwake; uniform vec3 uSun;
        varying vec2 vB; varying vec3 vWP; varying vec3 vWN;
        flat varying vec4 vInfo; flat varying vec4 vBal, vTint, vWare;
        ${GLSL_HASH}
        vec3 fNormal; float fRough; vec3 fGlow; float fPane = 0., fCave = 1., fLit = 1., fId = 0.;
        #ifdef PHOTO
          uniform sampler2DArray tWall, tWallMat; uniform float uWall[${WALL_SIZE.length}];
          /** One photographed surface: colour, and a mat with normal xy as -1..1. */
          vec3 shot(int l, vec2 p, vec2 gx, vec2 gy, out vec4 mm) {
            float k = uWall[l]; vec3 q = vec3(p * k, float(l));
            mm = textureGrad(tWallMat, q, gx * k, gy * k); mm.xy = mm.xy * 2. - 1.;
            return textureGrad(tWall, q, gx * k, gy * k).rgb;
          }
          uniform sampler2D tSheet;
          /** A picture from the sheet, size in metres; d is the place on the wall seen from its middle. */
          vec4 stuck(vec2 d, vec2 size, vec4 box, vec2 gx, vec2 gy) {
            vec2 u = d / size + .5; if (min(u.x, u.y) < 0. || max(u.x, u.y) > 1.) return vec4(0.);
            vec2 k = box.zw / size / 8.; u.y = 1. - u.y;
            return textureGrad(tSheet, (box.xy + u * box.zw) / 8., gx * k, gy * k);
          }
        #endif
        ${LOOK.folk ? 'int wareAt(float x);\n        ' : ''}int pickLayer(vec2 c, float seed, int style, int flag, float levels, int part) {
          if (flag == 0 || c.y < 0. || c.y >= levels) return 0;
          float col = h21(vec2(c.x * 1.37 + seed, seed * .73 + 3.));
          float cell = h21(c * 1.31 + seed * 1.7);
          float bld = h21(vec2(seed * 1.91, 7.));
          bool ground = c.y < .5 && levels > 1.;
          if (style == 4) return mod(c.x + c.y, 2.) < 1. ? 13 : 0;
          if (style == 3) return ground ? (cell < .4 ? 14 : 12) : 12;
          if (style == 7) return ground ? (abs(c.x - floor(vBal.z * .5)) < .5 ? 9 : 17) : (flag == 1 || cell < .5 ? 16 : 0);
          if (style == 1) {${LOOK.folk ? LOOK.folk.choose(FOLK) : ''}
            if (vBal.w > 1.5 && flag == 1 && abs(c.x - floor(vBal.z * .5)) < .5) return 11; // a single storey, and its door: lowly.js
            if (vBal.w > .5 && vBal.w < 1.5 && (!ground || flag == 1 && abs(c.x - floor(vBal.z * .5)) > .5)) return flag == 1 || cell < .6 ? 23 : 0; // nobody lives here: \`forsaken\` in houses.js
            if (ground && flag == 1 && (${OLD.in.map((k) => `part == ${k}`).join(' || ')}) && abs(c.x - floor(vBal.z * .5)) > .5 && mod(seed * 13. + .5, 10.) < ${OLD.houses}.) {
              float k = mod(c.x * 29. + seed * 17. + mod(c.x * seed + .5, 13.) * 7., 100.) / 100.;
              if (k < ${OLD.window}) return k < ${OLD.timber} ? 15 : 7;
            }
            if (ground && flag == 1) return abs(c.x - floor(vBal.z * .5)) < .5 ? 11 : (cell < .75 ? 10 : 11);
            return flag == 1 || cell < .6 ? (bld < .45 ? 19 : 10) : 0;
          }
          if (ground && flag == 1) {
            // whole numbers only, so that bayOf in signs.js comes to the same shops on every graphics card
            cell = mod(c.x * 29. + seed * 17. + mod(c.x * seed + .5, 13.) * 7., 100.) / 100.;
            bld = mod(seed * 37. + .5, 100.) / 100.;
            #ifdef PHOTO
              float front = mod(vBal.w, ${HOMELY}.);
              if (style == 0 && abs(c.x + 1. - front) < .5) return mod(seed * 7. + .5, 10.) < 5. ? 9 : 22;
              if (style == 0 && front > .5) bld = min(bld, .7); // a house with a front door keeps shops beside it
            #else
              if (style == 0 && abs(c.x - floor(bld * vBal.z)) < .5) return 9;
            #endif
            if (style == 0 && vBal.w > ${HOMELY - 0.5}) return cell < .62 ? 20 : cell < .85 ? 1 : 0; // flats: \`homely\` in houses.js
            if (style == 5 && vBal.w > ${HOMELY - 0.5}) return 2; // classrooms: yards.js
            if (style == 2 || style == 5) return bld < .5 || cell < .4 ? 21 : 7;
            vec4 F = ${FRONTS.map((f, k) => (k && `${f}` !== `${FRONTS[0]}` ? `part == ${k} ? vec4(${f}) : ` : '')).join('')}vec4(${FRONTS[0]});
            if (bld < .76) return cell < F.x ? 7 : cell < F.y ? 15 : cell < F.z ? 8 : cell < F.w ? 14 : 21;
            return cell < .5 ? 20 : 0;
          }
          if (style == 0 && levels < 1.5 && flag == 1 && vBal.w > .5 && abs(c.x + 1. - vBal.w) < .5) return 11;
          if (style == 2) return bld < .42 ? 6 : 18;
          if (style == 5) return bld < .5 ? 16 : 2;
          if (c.x >= vBal.x && c.x < vBal.y && !ground) return cell < .58 ? 3 : 4;
          if (flag == 2 && col < .3) return 5;
          if (col > .9) return 0;
          if (bld > .74) return 20;
          return cell < .42 ? 1 : 2;
        }
        /** What you see through a window: a box of a room, traced per pixel. */
        vec4 room(vec2 f, vec3 v, float id, bool office, bool lobby) {
          float D = lobby ? 1.6 : office ? 2.4 : 1.15;
          vec2 side = step(0., v.xy);
          vec2 txy = (side - f) / (v.xy + (side * 2. - 1.) * 1e-4);
          float tz = D / max(v.z, .02), t = min(tz, min(txy.x, txy.y));
          vec3 p = vec3(f, 0.) + v * t;
          vec3 wall = mix(mix(vec3(.66, .58, .46), vec3(.62, .64, .62), h21(vec2(id, 3.))), vec3(.60, .44, .36), step(.8, h21(vec2(id, 4.))));
          vec3 c = wall;
          vec2 q = t >= tz ? p.xy : p.zy;
          if (lobby) {
            // a bank, a showroom, a foyer: panelling washed with light from above, a desk with somebody's lamp on it, a plant, a polished floor
            vec3 clad = h21(vec2(id, 14.)) < .5 ? vec3(.36, .22, .13) : vec3(.50, .46, .40), spots = 2.6 * vec3(smoothstep(.26, .12, length(fract(p.xz * vec2(5., 3.)) - .5)));
            float wide = fract(q.x * 6.), wash = .35 + .9 * smoothstep(.1, 1., q.y) * (.55 + .45 * cos((q.x * 5. - .5) * 6.283));
            c = clad * wash * (.55 + .45 * smoothstep(.0, .05, wide) * smoothstep(1., .95, wide));
            if (t >= txy.y) c = side.y > .5 ? vec3(.62, .60, .56) + spots : vec3(.20, .18, .16) + .22 * spots;
            else if (t >= tz) {
              float at = .34 + .32 * h21(vec2(id, 15.)); vec2 d = abs(q - vec2(at, .56));
              c = mix(c, vec3(.86, .84, .78) * 1.3, step(d.x, .15) * step(d.y, .035)); // the name on the wall
              c = mix(c, vec3(.10, .08, .07) + .5 * step(.245, q.y), step(abs(q.x - at), .23) * step(q.y, .26));
              float leaf = length((q - vec2(at > .5 ? .13 : .87, .32)) * vec2(1.5, 1.) + .035 * sin(q.yx * 90.));
              c = mix(c, vec3(.07, .15, .05) * (.7 + 2. * q.y), step(leaf, .15)); c = mix(c, vec3(.55, .5, .44), step(abs(q.x - (at > .5 ? .13 : .87)), .05) * step(q.y, .17));
            }
            return vec4(c, p.z);
          }
          if (t >= txy.y) c = side.y > .5 ? vec3(.8, .78, .74) + (office ? 1.6 * step(.72, fract(p.x * 3.)) * step(.3, fract(p.z * 2.)) : 0.) : mix(vec3(.30, .2, .13), vec3(.5, .47, .42), step(.5, h21(vec2(id, 6.))));
          else if (t >= tz) {
            float a = h21(vec2(id, 5.));
            c = mix(c, vec3(h21(vec2(id, 11.)), h21(vec2(id, 12.)), h21(vec2(id, 13.))) * .55, step(abs(q.x - .25 - .45 * a), .1) * step(abs(q.y - .64), .09));
            c = mix(c, vec3(.17, .11, .075), step(q.y, .30 + .4 * step(.6, a)) * step(abs(q.x - .68 + .4 * a), .17));
          }
          return vec4(c, p.z);
        }
        /** Which shop is in bay x of this wall: rooms.js. */
        int wareAt(float x) {
          int k = int(x + .5) & 7, two = int((k < 2 ? vWare.x : k < 4 ? vWare.y : k < 6 ? vWare.z : vWare.w) + .5);
          return (k & 1) == 0 ? two & 15 : two >> 4;
        }
        /** Its picture at q, from the floor up. first: of the four layers it is in. */
        vec4 wares(int w, int first, vec2 q, vec2 gx, vec2 gy) {
          return textureGrad(tFacade, vec3((vec2(w & 1, (w >> 1) & 1) + clamp(q, .012, .988)) * .5, float(first + (w >> 2))), gx * .5, gy * .5);
        }
        /** The same for a shop. What it has hangs and stands along its walls, and in the window before them. away: how far off the wall is, in bays. A shop of several bays is one room. */
        vec4 shopRoom(vec2 f, vec3 v, float x, int w, float away, vec2 gx, vec2 gy) {
          const float D = 1.45, TOP = .8, FOOT = .035, SHOW = .17;
          v.y *= .76; // a bay is less wide than high
          int k = int(x + .5) & 7; bool some = w > 0;
          float lo = some && k > 0 && wareAt(x - 1.) == w ? -1. : 0., hi = some && k < 7 && wareAt(x + 1.) == w ? 2. : 1.;
          float tx = ((v.x > 0. ? hi : lo) - f.x) / (v.x + (v.x > 0. ? 1e-4 : -1e-4)), ty = max(((v.y > 0. ? TOP : FOOT) - f.y) / (v.y + (v.y > 0. ? 1e-4 : -1e-4)), 0.), tz = D / v.z, t = min(tz, min(tx, ty)); // the pane begins a little below the floor: without the 0 whoever has that strip at eye level sees something without end there, and its black spreads over the picture
          vec3 p = vec3(f, 0.) + v * t, c; vec2 hang = vec2(1., 1. / (TOP - FOOT));
          if (t == ty) {
            vec2 g = vec2(p.x + x, p.z) * vec2(3., 4.);
            c = v.y > 0. ? vec3(.74, .73, .70) * (1. + 1.4 * step(abs(fract(g.x * .5) - .5), .12) * step(.3, fract(g.y * .5)))
              : mix(mix(vec3(.30, .19, .11), vec3(.42, .40, .36), step(.5, h21(vec2(float(w), 6.)))) * (.86 + .22 * h21(floor(g))), vec3(.12), step(.94, max(fract(g.x), fract(g.y))) * .5);
          } else {
            // every second bay the other way round, so that one shelf goes on into the next
            float u = t == tx ? p.z / D : p.x, n = floor(u + x); u = fract(u + x); if (mod(n, 2.) > .5) u = 1. - u;
            float far = (1. + p.z / away);
            c = wares(w, ${SHOP}, (vec2(u, p.y - FOOT)) * hang, gx * far * hang, gy * far * hang).rgb * (t == tx ? .72 : 1.);
          }
          float ts = SHOW / v.z; vec2 s = f + v.xy * ts;
          if (ts < t && s.y > FOOT && s.y < TOP) {
            float n = floor(s.x + x), u = fract(s.x + x); if (mod(n, 2.) > .5) u = 1. - u;
            float far = 1. + SHOW / away;
            vec4 a = wares(w, ${SHOP + 4}, vec2(u, s.y - FOOT) * hang, gx * far * hang, gy * far * hang);
            c = mix(c, a.rgb, a.a); p.z = mix(p.z, SHOW, a.a);
          }
          return vec4(c, p.z);
        }`)
      .replace('#include <map_fragment>', `
        fGlow = vec3(0.);
        #ifdef PHOTO
          ambientAt(vWP, vWN);
        #endif
        int style = int(vInfo.y + .5), flag = int(vInfo.z + .5);
        float seed = vInfo.x;
        vec4 big = texture2D(tNoise, vec2(vWP.x + vWP.z, vWP.y * .6) * .031 + seed * .17);
        #ifdef PHOTO
          vec3 dpx = dFdx(vWP), dpy = dFdy(vWP);
          vec2 dbx = dFdx(vB), dby = dFdy(vB);
        #endif
        if (flag >= 3) {
          vec4 n1 = texture2D(tNoise, vWP.xz * .09), n2 = texture2D(tNoise, vWP.xz * .013 + seed);
          if (flag == 4) {
            float rows = fract(vB.y * 3.4), cols = abs(fract(vB.x * 4.5) - .5) * 2.;
            diffuseColor.rgb = mix(vec3(.38, .135, .065), vec3(.52, .24, .13), n1.g) * (.55 + .45 * smoothstep(0., .25, rows)) * (.62 + .38 * cols);
            fRough = .9;
            #ifdef PHOTO
              vec4 tm; diffuseColor.rgb = shot(13, vB, dbx, dby, tm) * (.8 + .4 * n1.g);
              vec3 tU = normalize(vec3(vWN.z, 0., -vWN.x) + 1e-5); fRough = tm.z;
              fNormal = normalize(vWN + tU * tm.x * 1.2 + cross(vWN, tU) * tm.y * 1.2);
            #endif
          } else {
            float kind = h21(vec2(seed, 9.));
            vec3 roof = kind < .3 ? vec3(.62, .6, .56) : kind < .75 ? vec3(.36, .35, .33) : vec3(.42, .3, .24);
            diffuseColor.rgb = roof * (.62 + .5 * n2.r + .25 * n1.b);
            fRough = mix(.95, .2, uWet * smoothstep(.35, .65, n2.r));
            diffuseColor.rgb *= 1. - .4 * uWet;
            #ifdef PHOTO
              vec4 tm; diffuseColor.rgb *= mix(vec3(1.), shot(14, vWP.xz, dpx.xz, dpy.xz, tm) * 2., .8);
            #endif
          }
          #ifdef PHOTO
            if (flag != 4)
          #endif
          fNormal = vWN;
        } else {
          vec2 cell = floor(vB), f = fract(vB);
          int part = int(vTint.w * .25), layer = pickLayer(cell, seed, style, flag, vInfo.w, part);
          vec2 gx = dFdx(vB), gy = dFdy(vB);
          vec3 T = vec3(vWN.z, 0., -vWN.x), toP = vWP - cameraPosition, Vw = normalize(toP);
          vec3 v = vec3(dot(Vw, T), Vw.y, max(-dot(Vw, vWN), .02)); // z points into the wall
          float near = layer == 0 ? 0. : 1. - smoothstep(48., 72., length(toP)), hgt = .6;
          fId = h21(cell * 1.7 + seed); vec2 flat0 = f;
          if (near > 0.) {
            // walk the view ray down into the relief, so frames and glass really sit back in the wall
            if (layer == 14 || layer == 8) near *= .3; // slats are shallow, and what is sprayed on them has to stay readable
            vec2 dive = v.xy / max(v.z, .5) * .16 * near;
            vec2 q = f - dive * .3; float hh = .9, th = .6; vec2 wx = gx + dive * .014, wy = gy + dive.yx * .014; // wide steps look at a softer picture, or they would miss thin bars
            flat0 = f + dive * .3;
            float inc = mix(.0175, .0385, smoothstep(6., 26., length(toP))); // finer steps close by
            for (int i = 0; i < 40; i++) {
              th = textureGrad(tFacadeMat, vec3(clamp(q, .004, .996), float(layer)), wx, wy).a;
              if (th >= hh || hh < .2) break;
              hh -= inc; q += dive * inc;
            }
            float st = inc * .5; // close in on the exact edge
            for (int i = 0; i < 5; i++) {
              float sg = th >= hh ? 1. : -1.;
              hh += st * sg; q -= dive * st * sg; st *= .5;
              th = textureGrad(tFacadeMat, vec3(clamp(q, .004, .996), float(layer)), gx, gy).a;
            }
            f = clamp(q, .004, .996);
            hgt = th;
            // the opening's own edges shade it from the sun
            vec3 s = vec3(dot(uSun, T), uSun.y, dot(uSun, vWN));
            if (s.z > .03 && hgt < .8) {
              vec2 rise = s.xy / max(s.z, .16) * .16; float dark = 0.;
              for (int i = 1; i < 7; i++) {
                float u = (float(i) - .35 * h21(gl_FragCoord.xy)) / 6. * (.88 - hgt);
                dark = max(dark, smoothstep(.01, .06, textureGrad(tFacadeMat, vec3(clamp(f + rise * u, .004, .996), float(layer)), gx, gy).a - hgt - u));
              }
              fLit = 1. - .94 * dark * near;
            }
          }
          vec4 t = textureGrad(tFacade, vec3(f, float(layer)), gx, gy);
          vec4 m = textureGrad(tFacadeMat, vec3(f, float(layer)), gx, gy);
          fCave = 1. - clamp((textureLod(tFacadeMat, vec3(f, float(layer)), 5.6).a - m.a) * 2.4, 0., .6);
          float plaster = smoothstep(.6, .9, t.a), clear = 1. - smoothstep(.06, .2, t.a);
          fPane = 1. - smoothstep(.3, .42, t.a);
          if (layer != 0 && plaster < .5 && fPane < .5) {
            // every building has its own colour of shutters and blinds
            float w = h21(vec2(seed, 5.));
            if (layer == 10 || layer >= 19 && layer <= 20) t.rgb = (w < .35 ? vec3(.30, .42, .35) : w < .6 ? vec3(.44, .29, .19) : w < .8 ? vec3(.42, .48, .53) : vec3(.74, .70, .62)) * dot(t.rgb, vec3(.8));
            else if (layer < 6) t.rgb *= w < .4 ? vec3(1.) : w < .6 ? vec3(.74, .6, .46) : w < .75 ? vec3(.66, .78, .70) : vec3(1.14, 1.15, 1.16);${LOOK.folk ? LOOK.folk.colour(FOLK) : ''}
          }
          vec3 tint = vTint.rgb;
          // street level is often clad in stone or painted darker
          if (vB.y < 1. && flag == 1 && style != 1 && vInfo.w > 1.) tint *= mix(vec3(.74, .70, .66), vec3(1.), h21(vec2(seed, 21.)));
          float rough = vTint.w - float(part) * 4. - 1.; // how little money there is: from -.8 in Κολωνάκι to 1.2 in Εξάρχεια
          // a block is painted when all the owners pay. In this one only one did, and has a floor in the colour that he likes
          float alone = h21(vec2(seed, 37.)) / clamp(.07 + .07 * rough, .001, .13);
          if (style == 0 && flag > 0 && alone < 1. && vInfo.w > 2. && cell.y == 1. + floor(alone * (vInfo.w - 1.))) {
            float h = h21(vec2(seed, 38.));
            tint = h < .3 ? vec3(.72, .34, .19) : h < .5 ? vec3(.93, .91, .86) : h < .75 ? vec3(.36, .52, .47) : vec3(.83, .60, .26);
          }
          vec3 col = t.rgb * mix(vec3(1.), tint, plaster);
          // most walls are only a little dirty; what is left to rot is mostly found where nobody has the money
          float age = layer == 23 ? 1. : clamp(pow(h21(vec2(seed, 31.)), 4.2 - 2.3 * rough) * mix(.66, 1.18, rough), 0., 1.);
          if (style == 1 && vBal.w > .5 && vBal.w < 1.5) age = 1.;
          if (style == 4) age *= .3; // the parish sees to it
          #ifdef PHOTO
            // the wall itself: photographed render, concrete or stone, in the building's own colour
            vec4 wm = vec4(0., 0., .8, .5); float own = 0.;
            {
              vec2 q = vec2(dot(vWP, T), vWP.y), qx = vec2(dot(dpx, T), dpx.y), qy = vec2(dot(dpy, T), dpy.y);
              float pick = h21(vec2(seed, 71.));
              if (plaster > .02) {
                int face = style == 1 || style == 4 ? (pick < .6 ? 3 : 2) : style == 3 || style == 5 ? 6 : pick < .44 ? 0 : pick < .66 ? 1 : pick < .86 ? 2 : 3;
                if (flag == 0 && style != 1 && style != 4 && h21(vec2(seed, 23.)) < .45) face = 6;
                bool clad = style == 7 || vB.y < 1. && flag == 1 && style != 1 && style != 4 && vInfo.w > 1. && h21(vec2(seed, 22.)) < (part == 2 || part == 9 ? .95 : .42);
                ${FACED ? `
                // faced from the street up: offices in stone, blocks of the seventies in brick or mosaic, ministries in bare concrete. The numbers go on from WALL in photo.js
                float z = h21(vec2(seed, 25.)); int faced = -1;
                if (flag == 1) {
                  if (style == 2) faced = z < .26 ? 7 : z < .36 ? 17 : z < .44 ? 15 : z < .54 ? 18 : -1;
                  else if (style == 5) faced = z < .35 ? 18 : z < .45 ? 16 : -1;
                  else if (style == 3) faced = z < .2 ? 16 : z < .35 ? 17 : -1;
                  else if (style == 0) faced = clad ? (z < .16 ? 19 : z < .3 ? 15 : -1) : z < .03 ? 16 : z < .06 ? 17 : z < .1 ? 15 : z < .14 ? 7 : -1;
                }
                if (face < 2 && pick < .2) face = 20;
                if (faced >= 0) {
                  col = mix(col, shot(faced, q, qx, qy, wm) * (faced == 18 ? .62 : .8 + .35 * h21(vec2(seed, 26.))) * mix(vec3(1.), vTint.rgb / max(dot(vTint.rgb, vec3(.33)), .1), .25), plaster); own = plaster;
                } else` : ''}
                if (clad) {
                  // entrance floors in sawn stone, each slab turned its own way
                  float c = h21(vec2(seed, 24.)); int l = style == 7 ? 7 : c < .08 ? 9 : c < .52 ? 8 : c < .6 ? 10 : 7;
                  vec2 size = l == 7 ? vec2(1e4) : l == 10 ? vec2(.6, .4) : vec2(.62, .9), id = floor(q / size), e = (.5 - abs(fract(q / size) - .5)) * size;
                  float w = max(length(qx), length(qy)), joint = 1. - smoothstep(.0025, .0025 + max(w, .002), min(e.x, e.y)), h = h21(id + seed);
                  float sg = h < .5 ? 1. : -1.; vec2 o = q * sg + (l == 7 ? vec2(0.) : vec2(h21(id + 3.), h21(id + 7.)) * 5.);
                  vec3 ph = shot(l, o, qx * sg, qy * sg, wm) * (l == 7 ? 1. : .84 + .3 * h);
                  if (style == 7) ph *= vTint.rgb / .62;
                  col = mix(col, ph * (1. - .6 * joint * (l == 7 ? 0. : 1.)), plaster); own = plaster;
                  wm.xy *= sg; wm.z = max(wm.z, .3) + .3 * joint;
                } else {
                  vec3 ph = shot(face, q, qx, qy, wm) * 2.;
                  vec3 base = col * (.93 + .14 * big.b);
                  col = mix(col, base * mix(vec3(1.), ph, .92), plaster);
                  // old render: damp, bare patches, and brick showing on the ones nobody looks after
                  float n = texture2D(tNoise, q * .037 + seed * .31).g * .6 + texture2D(tNoise, q * .16 + seed).r * .4;
                  float bad = plaster * smoothstep(.62 - .22 * age, .72 - .16 * age, n) * smoothstep(.4, .85, age);
                  if (bad > .01) {
                    vec4 m2; vec3 w2 = style == 1 && age > .7 ? shot(5, q, qx, qy, m2) : tint * shot(4, q, qx, qy, m2) / .44;
                    col = mix(col, w2, bad * .85); wm = mix(wm, m2, bad);
                  }
                  // side walls that were never rendered, because the house next door was going to hide them: hollow bricks in a frame of concrete
                  if (flag == 0 && (style == 0 || style == 2) && vB.y > 0. && h21(vec2(seed, 29.)) < .44 * pow(clamp(rough, 0., 1.), 2.)) {
                    float w = max(length(qx), length(qy)), frame = max(step(abs(mod(vB.x * 3.1 + .16, 4.6) - .16), .17), step(.86, f.y));
                    vec2 br = q / vec2(.21, .115); br.x += .5 * mod(floor(br.y), 2.);
                    vec2 id = floor(br), e = (.5 - abs(fract(br) - .5)) * vec2(.21, .115);
                    float joint = (1. - smoothstep(.004, .012 + w, min(e.x, e.y))) * clamp(1.4 - w * 14., .25, 1.); // from afar the joints are only a paler wall
                    vec4 m3; vec3 frm = shot(6, q, qx, qy, m3) * vec3(.60, .58, .54), clay = mix(vec3(.40, .145, .075), vec3(.52, .23, .12), h21(id + seed)) * (.8 + .4 * big.g);
                    col = mix(mix(clay, vec3(.36, .34, .31), joint * .8), frm, frame); wm = mix(vec4(0., 0., .92, .5), m3, frame); own = 1.;
                  }
                }
              } else if (fPane < .5) {
                // roller shutters and timber keep their paint, with the photograph's dents, rust and grain
                if (layer == 14 || layer == 8) {
                  vec3 ph = shot(11, q, qx, qy, wm) * 2.; float tone = h21(vec2(seed, 33.));
                  col = layer == 14 ? ph * mix(vec3(.36, .37, .37), tone < .5 ? vec3(.50, .49, .45) : tone < .75 ? vec3(.30, .34, .30) : vec3(.44, .36, .27), .7) : t.rgb * mix(vec3(1.), ph, .85);
                  own = layer == 14 ? 1. : .5;
                } else if (layer == 9 || layer == 11 || layer == 15 || layer == 20 || layer == 10 || layer == 19${LOOK.folk ? ` || layer >= ${FOLK}` : ''}) {
                  vec3 ph = shot(12, q, qx, qy, wm); col *= mix(1., dot(ph, vec3(.35, .5, .15)) / .13, .45); wm.xy *= .5;
                }
              }
            }
          #endif
          #ifdef PHOTO
            // tags, pieces and posters, thickest round Exarchia
            float hood = part == 1 ? 2.3 : part == 2 ? .04 : part == 3 ? .16 : part == 4 ? .62 : part == 9 ? .05 : part == 10 ? .34 : part > 4 ? .15 : mix(.28, 1., smoothstep(1300., 350., length(vWP.xz - vec2(250., -950.)))), inky = 0.;
            if (vB.y > 0. && vB.y < 1. && vInfo.w > 1. && style != 7 && style != 3 && style != 4 && fPane < .5 && (layer == 14 || layer == 8 || layer == 0 || flag == 0 || part == 1)) {
              vec2 wx = vec2(dot(dpx, T), dpx.y), wy = vec2(dot(dpy, T), dpy.y);
              float wide = clamp((length(vec2(wx.x, wy.x)) + 1e-6) / (length(vec2(dbx.x, dby.x)) + 1e-6), 1.5, 6.);
              vec2 at = vec2((flat0.x - .5) * wide, vB.y * 4.1);
              for (int i = 0; i < 5; i++) {
                float h = h21(vec2(cell.x * 3.1 + float(i) * 17.3, seed + float(i) * 5.7)), p = hood * (i == 0 ? .34 : i == 1 ? .74 : i == 2 ? .6 : i == 3 ? .5 : .42);
                if (h > p) continue;
                float a = fract(h * 317.), b = fract(h * 1713.), c = fract(h * 5531.), e = fract(h * 9173.), col4 = floor(a * 3.999), w; vec4 box; vec2 o;
                if (i == 0) { box = vec4(col4 * 2., 2., 2., 1.); w = min(wide * .92, 2.9); o = vec2((b - .5) * .3, 1.2); }
                else if (i < 3) { box = vec4(col4 * 2., c < .4 ? 0. : c < .75 ? 1. : 3., 2., 1.); w = i == 1 ? 1. + .9 * b : .5 + .5 * b; o = vec2((e - .5) * max(wide - w, 0.), i == 1 ? .8 + .9 * fract(e * 7.) : .6 + 1.5 * fract(e * 7.)); }
                else { if (layer == 8) continue; box = vec4(floor(a * 7.999), c < .5 ? 4. : 5., 1., 1.); w = 1. + .15 * b; o = vec2((e - .5) * max(wide - .8, 0.), 1.45 + .3 * b); }
                vec4 k = stuck(at - o, i < 3 ? vec2(w, w * .5) : vec2(w), box, wx, wy);
                k.a *= i < 3 ? .74 + .22 * b : .97;
                col = mix(col, k.rgb * .92, k.a); inky = max(inky, k.a * (i < 3 ? .5 : 1.));
              }
            }
          #endif
          // rain streaks, soot near the street and blank party walls
          float streak = texture2D(tNoise, vec2(vWP.x + vWP.z, vWP.y * .06) * .11 + seed).g;
          float old = age;
          float grime = 1. + .12 * big.r - .2 * old - (.02 + .3 * old) * smoothstep(.5, .8, streak) * plaster;
          // peeling and patched render, worst on neglected buildings
          float scab = smoothstep(.60, .64, texture2D(tNoise, vec2(vWP.x + vWP.z, vWP.y) * .043 + seed * .37).g) * step(.62, old) * plaster;
          grime *= 1. - .2 * scab;
          if (flag == 0) grime *= .94 + .1 * big.g;
          grime *= mix(.72, 1., smoothstep(-.02, .35, vB.y));
          #ifdef PHOTO
            {
              // what the rain washes down from every sill and slab, and the splashed foot of the wall
              float along = dot(vWP, T), run = texture2D(tNoise, vec2(along * .31, vWP.y * .011) + seed * .13).g * .65 + texture2D(tNoise, vec2(along * 1.1, vWP.y * .017) + seed * .7).r * .35;
              float stone = plaster * (.1 + .8 * old);
              grime *= 1. - .34 * stone * smoothstep(.5, .72, run) * smoothstep(.0, .9, f.y);
              if (vB.y < 1.) { float hy = vB.y * 4.1; grime *= 1. - .42 * (1. - .5 * inky) * smoothstep(.75, -.05, hy - .7 * texture2D(tNoise, vec2(along * .17, vWP.y * .1)).b); }
            }
          #endif
          // soft occlusion under balconies and slabs
          bool balc = cell.x >= vBal.x && cell.x < vBal.y && cell.y >= 1.;
          bool below = cell.x >= vBal.x && cell.x < vBal.y && vBal.y > vBal.x && cell.y + 1. < vInfo.w;
          if (below) grime *= 1. - .4 * smoothstep(.35, 1., f.y);
          if (balc) grime *= .92;
          // rain soaks in from the top of blank walls and splashes up from the pavement
          float damp = uWet * clamp(.35 + .9 * streak - .5 * f.y + .5 * smoothstep(.3, 0., vB.y), 0., 1.) * plaster;
          if (layer == 8) { float hue = h21(cell + seed * 5.1); col = hue < .3 ? col : hue < .55 ? col.brg : hue < .8 ? col.gbr : col.bgr; }
          diffuseColor.rgb = col * grime * (1. - .42 * damp);
          fRough = mix(m.b, m.b * .55, damp);
          vec2 nn = (m.xy * 2. - 1.);
          #ifdef PHOTO
            fRough = mix(fRough, wm.z * (1. - .45 * damp), max(plaster, own));
            nn = (nn * mix(1., .3, own) + wm.xy * mix(plaster, 1., own) * .85) * (1. - .4 * inky);
            fRough = mix(fRough, .62, inky);
          #endif
          fNormal = normalize(vWN + T * nn.x * 1.2 + vec3(0., 1., 0.) * nn.y * 1.2);
          float lit = h21(cell * 3.17 + seed * 2.3);
          int ware = vB.y < 1. && flag == 1 ? wareAt(cell.x) : 0;
          bool shop = layer == 7 || layer == 15 || layer == 21 && ware > 0, hall = layer == 9 || layer == 22, office = layer == 6 || layer == 18 || layer == 21 && !shop || layer == 12, lobby = layer == 17 || layer == 21 && !shop;
          vec2 whose = shop ? vec2(seed, float(ware) + .5) : cell; // all the windows of one shop have the same light
          if (shop) lit = h21(whose + 3.);
          float on = shop ? ware > 0 ? mix(.3, 1., step(lit, .85)) : 0. : step(lit, hall ? .85 : layer == 17 || layer == 21 ? .7 : office ? .3 : uAwake); // 17, 21: the big panes of banks and showrooms
          vec3 lamp = shop ? mix(vec3(1., .82, .58), vec3(.90, .96, 1.), float((${COLD} >> ware) & 1)) * .8 : office ? mix(vec3(1., .84, .62), vec3(.86, .95, 1.), step(.45, h21(cell.yy + 5.))) * .6 : mix(vec3(1., .6, .26), vec3(1., .86, .64), h21(cell + 4.)) * 1.2;
          float kind = h21(cell * 2.3 + seed + 40.); // kitchens have a white tube, and now and then only the television is on
          if (!shop && !office && !hall) lamp = kind < .2 ? vec3(.92, 1., .94) : kind > .93 ? vec3(.36, .52, 1.) * .8 : lamp;
          lamp *= hall ? .7 : mix(shop ? .5 : office ? .18 : .4, 1., pow(h21(whose * 1.7 + 21.), 1.5));
          if (fPane > .01) {
            vec4 in3 = near > 0. ? shop ? shopRoom(f, v, cell.x, ware, max(-dot(toP, vWN), .4) / 3.1, gx, gy) : room(f, normalize(v), fId * 97., office, lobby) : vec4(.42, .36, .29, .7);
            #ifdef PHOTO
              // rooms are lit by what comes in at the window; shops keep their lamps on all day
              vec3 dayIn = ambK > .5 ? ambientE(vWN) * .3183 * (shop ? .5 : .6) : vec3((shop ? .15 : .26) * uDay);
              vec3 seen = in3.rgb * (exp(-in3.w * 2.2) * dayIn + on * lamp * max(uNight, shop ? .16 : 0.) * exp(-in3.w * .35));
            #else
            vec3 seen = in3.rgb * (exp(-in3.w * 2.2) * (shop ? .15 : .26) * uDay + on * lamp * uNight * exp(-in3.w * .35));
            #endif
            // drawn curtains catch daylight outside and lamplight inside
            fGlow = fPane * mix(t.rgb * on * lamp * uNight * .62, seen, clear);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.004), clear);
          }
          if (layer < 6 && layer != 0 && layer != 3 || layer == 10 || layer == 20) {
            // whoever is at home behind closed blinds: some of the light comes out between the slats. How much of the picture is gaps follows from its height as it is,
            // without any threshold, so that from afar it turns into an even glimmer and never into dots
            float gap = clamp(((layer < 6 ? .44 : .5) - m.a) / .07, 0., 1.) * smoothstep(.47, .54, m.b);
            fGlow += (1. - fPane) * gap * on * lamp * uNight * .75 * smoothstep(.2, .8, h21(cell * 5.1 + seed));
          }
          // light from the street washes over the lower floors
          fLampK = fCave;
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(fNormal, 0.)).xyz);')
      .replace('#include <aomap_fragment>', `
        reflectedLight.directDiffuse *= mix(1., fLit, uDay);
        reflectedLight.directSpecular *= mix(1., fLit, uDay);
        reflectedLight.indirectDiffuse *= fCave;
        reflectedLight.indirectSpecular *= fCave;
        if (fPane > .01) {
          // panes hang a little out of true, and mirror the sky above the houses opposite
          vec3 V = normalize(vWP - cameraPosition), n = normalize(vWN + (vec3(h21(vec2(fId, 1.)), h21(vec2(fId, 2.)), h21(vec2(fId, 3.))) - .5) * .05);
          vec3 R = reflect(V, n);
          float az = atan(R.x, R.z) * 4., roofs = .22 + .3 * h21(vec2(floor(az), 3.));
          float up = smoothstep(roofs - .02, roofs + .02, R.y), F = .11 + .89 * pow(clamp(1. - dot(-V, n), 0., 1.), 5.);
          vec2 w = abs(vec2(fract(az * 3.), fract(R.y * 8.)) - .5);
          vec3 house = mix(vec3(.34, .31, .27), vec3(.50, .46, .39), h21(vec2(floor(az), 9.))) * (.72 - .3 * smoothstep(.3, .2, w.x) * smoothstep(.36, .24, w.y)) * uDay;
          #ifdef PHOTO
            if (ambK > .5) { up = ambientOpen(R); house = ambientL(vec3(R.x, max(R.y, 0.), R.z)) * (house / max(uDay, .05)) * 2.6; radiance = max(radiance, vec3(0.)) * .6; }
          #endif
          vec3 seen = mix(house, radiance * 1.7, up);
          #ifdef ROUND
            float tr = roundTrust(vWP); if (tr > 0.) { vec4 q = roundAt(vWP, R, .02); seen = mix(seen, q.rgb + max(1. - q.a, 0.) * radiance * 1.7, tr * ambK); }
          #endif
          reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, seen * F, fPane);
        }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += fGlow;');
  });

  // ------------------------------------------------------------ streets, pavements, parks
  const ground = lit('ground', new THREE.MeshStandardMaterial(), (s) => {
    s.uniforms.tSurf = { value: surface.map };
    s.uniforms.tSurfMat = { value: surface.mat };
    s.uniforms.uScale = { value: (photo ? GROUND_SIZE : SURF_SCALE).map((v) => 1 / v) };
    s.uniforms.prevColor = U.prevColor;
    if (photo) Object.assign(s.uniforms, roads.uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float layer; flat varying int vLayer; varying vec3 vWP; varying vec3 vWN;
        ${photo ? 'attribute float turn; flat varying float vTurn;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLayer = int(layer + .5); vWP = (modelMatrix * vec4(position, 1.)).xyz; vWN = normal; ${photo ? 'vTurn = turn * 1.5708; if (vLayer == 12) { vLayer = 9; vTurn = 10. + turn * 3.14159; } // the strip for the blind: see paving.js\n        if (vLayer == 13) { vLayer = 9; vTurn -= 12.56637; } // a painted kerb: see kerbs.js' : ''}
      `);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        precision highp sampler2DArray;
        uniform sampler2DArray tSurf, tSurfMat; uniform sampler2D tNoise; uniform float uScale[${photo ? 12 : 10}]; uniform float uNight; uniform float uTime; uniform float uDay;
        uniform float uWet, uRain; uniform sampler2D prevColor;
        flat varying int vLayer; varying vec3 vWP; varying vec3 vWN; vec3 fNormal; float fRough; vec3 fGlow; float fWater;
        ${GLSL_HASH}
        #ifdef PHOTO
          flat varying float vTurn;
          /** Loose surfaces: the photograph laid twice, a quarter turned, swapping over in patches so it never repeats. */
          vec4 loose(int l, vec2 p, vec2 gx, vec2 gy, out vec4 mm) {
            float k = uScale[l], n = texture2D(tNoise, p * .061).b;
            vec3 a = vec3(p * k, float(l)), b = vec3(vec2(p.y, -p.x) * k * .91 + .37, float(l));
            vec4 ma = textureGrad(tSurfMat, a, gx * k, gy * k), mb = textureGrad(tSurfMat, b, vec2(gx.y, -gx.x) * k, vec2(gy.y, -gy.x) * k);
            float f = smoothstep(.44, .56, n + (mb.a - ma.a) * .12);
            ma.xy = ma.xy * 2. - 1.; mb.xy = mb.xy * 2. - 1.; mb.xy = vec2(mb.y, -mb.x);
            mm = mix(ma, mb, f);
            return mix(textureGrad(tSurf, a, gx * k, gy * k), textureGrad(tSurf, b, vec2(gx.y, -gx.x) * k, vec2(gy.y, -gy.x) * k), f);
          }
          ${ROAD_GLSL}
          float track = 0., aIron = 0.;
          float bell(float x, float w) { x /= w; return exp(-x * x); }
          /** Asphalt as traffic, oil and road works leave it. a, b: slow noise at p. Returns its colour; mm: normal, roughness, height. */
          vec3 asphalt(vec2 p, vec2 gx, vec2 gy, vec3 a, vec3 b, out vec4 mm) {
            road(p);
            float away = length(vWP - cameraPosition), w = fwidth(rL), wd = min(fwidth(rD), 1.), px = max(length(gx), length(gy));
            vec3 n = texture2D(tNoise, p * .17).rgb;
            // wheels run three quarters of a metre either side of the lane's centre, engines drip in between
            track = rOn * mix(bell(rL - .78, .27), .34, smoothstep(.4, 1.3, w)); float drip = rOn * mix(bell(rL, .36), .2, smoothstep(.4, 1.3, w));
            vec3 c = loose(0, p, gx, gy, mm).rgb; vec4 m2;
            // older stretches are crazed, and give way along the wheel tracks first
            float worn = smoothstep(.47, .56, texture2D(tNoise, p * .0171 + .21).g + (b.b - .5) * .25 + track * .05), split = smoothstep(.60, .64, texture2D(tNoise, p * .0093 + .6).r + (b.g - .5) * .2 + track * .07);
            #ifndef LITE
              if (worn > .01) { vec4 c2 = loose(11, p, gx, gy, m2); c = mix(c, c2.rgb, worn); mm = mix(mm, m2, worn); }
            #endif
            if (split > .01) { vec4 c2 = loose(10, p, gx, gy, m2); c = mix(c, c2.rgb, split); mm = mix(mm, m2, split); }
            float age = h21(vec2(rId, 7.)), rough = mix(.74, .95, mm.z);
            c = mix(vec3(dot(c, vec3(.3, .6, .1))), c, .45) * vec3(1.01, 1., .985) * mix(.95, mix(.70, 1.04, age), rOn) * (.56 + .2 * a.r + .18 * b.g);
            #ifndef LITE
              // from the driver's seat the stones themselves are seen
              float near = smoothstep(11., 3., away);
              if (near > 0.) { vec4 d = textureGrad(tSurfMat, vec3(p.yx * uScale[0] * 2.7 + .31, 0.), gx.yx * uScale[0] * 2.7, gy.yx * uScale[0] * 2.7); mm.xy += (d.yx * 2. - 1.) * near; c *= 1. + (d.a - .5) * .9 * near; mm.a = mix(mm.a, d.a, .4 * near); }
            #endif
            // a paver lays one lane at a time: the joint opens and is filled with tar
            float x = rD + (n.g - .5) * .10 + (b.r - .5) * .3, sealed = step(.45, h21(vec2(floor(rS / 16.), rId + 3.))), lw = mix(.010, .034, sealed), tar = 0.;
            tar = rOn * smoothstep(lw + wd * .8, lw - .004, abs(x)) * lw / (lw + wd * .5) * (sealed > .5 ? 1. : step(.35, n.r + .1));
            // road works: across the street, along it, and holes filled in; a new black, edges sealed
            float fresh = 0., shade = 1., e = 9.; vec2 i;
            i = vec2(floor(rS / 32.), rId); float h = h21(i + 1.);
            if (h < .62) { float half_ = h21(i + 5.); e = max(abs(rS - (i.x + .2 + .6 * h21(i + 2.)) * 32.) - .28 - .3 * half_, half_ < .5 ? -9. : half_ < .75 ? rD : -rD); shade = .5 + .35 * h21(i + 8.); }
            i = vec2(floor(rS / 64.), rId + 90.); h = h21(i + 1.);
            if (h < .5) { float u = max(abs(rD - (h21(i + 2.) - .5) * 1.3 * (rK + abs(rD))) - .3, abs(rS - (i.x + .5) * 64.) - 8. - 22. * h21(i + 3.)); if (u < e) { e = u; shade = .55 + .4 * h21(i + 8.); } }
            i = floor(vec2(rS / 8., rD / 2.4)) + vec2(0., rId * 3.); h = h21(i + 1.);
            if (h < .13) { vec2 q = abs(vec2(rS, rD) - (vec2(floor(rS / 8.), floor(rD / 2.4)) + .5) * vec2(8., 2.4) - (vec2(h21(i + 2.), h21(i + 3.)) - .5) * vec2(3., .6)) - vec2(.35 + 1.6 * h21(i + 4.), .3 + .55 * h21(i + 6.)); float u = max(q.x, q.y); if (u < e) { e = u; shade = .5 + .5 * h21(i + 8.); } }
            e += (n.b - .5) * .05; float soft = max(px, .006);
            fresh = rOn * smoothstep(soft, -soft, e);
            c = mix(c, vec3(.088, .088, .089) * shade * (.72 + .56 * mm.a), fresh * .85); rough = mix(rough, .84, fresh);
            tar = max(tar, rOn * smoothstep(.028 + soft, .02, abs(e)) * min(1., .05 / soft) * step(.3, n.g + .1));
            // cracks sealed by hand
            float vein = abs(texture2D(tNoise, p * .021 + .13).g - .5);
            tar = max(tar, smoothstep(.0052, .0022, vein) * smoothstep(.52, .62, a.g) * (1. - fresh));
            // wear
            float stone = smoothstep(.35, .75, mm.a), blot = smoothstep(.38, .7, n.g * .6 + b.g * .4 + .22 * rStop);
            c *= 1. + rOn * .10 * (1. - track - drip);
            c *= 1. - track * (.17 + .16 * b.r) * (1. - .5 * fresh); rough -= track * (.10 + .20 * stone);
            c *= 1. - drip * (.12 + (.16 + .34 * rStop) * blot) * vec3(.94, 1., 1.06); rough -= drip * blot * (.08 + .2 * rStop);
            if (px < .05) {
              vec2 g = floor(p / .31), q = (fract(p / .31) - .3 - .4 * vec2(h21(g + 3.), h21(g + 4.))) * .31; float r = .012 + .05 * h21(g + 6.) * h21(g + 7.);
              c *= 1. - .6 * step(h21(g + 5.), drip * (.10 + .55 * rStop)) * smoothstep(r + px, r - px * .5, length(q));
            }
            float stain = smoothstep(.62, .8, b.r); c *= 1. - .16 * stain; rough -= .08 * stain;
            c = mix(c, vec3(.017, .016, .015), tar * .9); rough = mix(rough, .6, tar); mm.xy *= 1. - .7 * tar;
            // dust and grit wash up against the kerb
            float dust = rOn * smoothstep(1.15, .05, rK + (n.r - .5) * .9 + (n.b - .5) * .5) * (.35 + .5 * b.g);
            c = mix(c, vec3(.205, .182, .148) * (.7 + .6 * mm.a), dust * .75); rough = mix(rough, .97, dust);
            // covers and drains
            i = vec2(floor(rS / 32.), rId + 40.); h = h21(i + 1.); float half_ = rK + abs(rD);
            if (rOn > .5 && px < .2) {
              vec2 q = vec2(rS - (i.x + .15 + .7 * h21(i + 2.)) * 32., rD - (h21(i + 3.) - .5) * 1.2 * half_); float r = length(q), s = max(px * .7, .003);
              if (h < .55 && r < .52) {
                float collar = smoothstep(.47 + s, .47 - s, r + (n.b - .5) * .06), iron = smoothstep(.335 + s, .335 - s, r), gap = smoothstep(.012 + s, .004, abs(r - .30)) + .8 * smoothstep(.012 + s, .004, abs(r - .345));
                vec2 k = fract(q * 15.) - .5; float up = step(abs(k.x) + abs(k.y), .42) * step(r, .27) * step(px, .02);
                c = mix(c, vec3(.15, .148, .142) * (.6 + .7 * mm.a), collar * .55);
                c = mix(c, mix(vec3(.036, .032, .028), vec3(.082, .077, .071), up) * (.7 + .6 * n.g), iron) * (1. - .75 * min(gap, 1.));
                rough = mix(rough, mix(.6, .36, up), iron); mm.xy = mix(mm.xy, up * k * 1.1, iron); aIron = iron;
              }
              q = vec2(rS - (i.x + .1 + .8 * h21(i + 6.)) * 32., rK - .24);
              if (abs(q.x) < .5 && abs(q.y) < .24) {
                vec2 k = abs(q) - vec2(.42, .19); float iron = smoothstep(s, -s, max(k.x, k.y)), slot = smoothstep(.36, .30, abs(fract(q.x * 13.) - .5)) * step(max(k.x, k.y), -.035) * step(px, .03);
                c = mix(c, vec3(.062, .056, .05) * (.7 + .6 * n.g), iron); c *= 1. - iron * .93 * slot; rough = mix(rough, mix(.55, 1., slot), iron); mm.xy *= 1. - iron; aIron = max(aIron, iron);
              }
            }
            mm.z = clamp(rough, .3, 1.); mm.xy *= 1. - .35 * track;
            return c;
          }${LOOK.setts ? LOOK.setts.GLSL : ''}
        #endif
        /** Noise without clumps, which the eye takes for a soft blur. */
        float even(float k) { return fract(52.9829189 * fract(dot(gl_FragCoord.xy + k + fract(uTime) * 59., vec2(.06711056, .00583715)))); }
        vec2 ripple(vec2 p, float t) {
          vec2 g = floor(p), f = fract(p) - .5;
          float h = h21(g), ph = fract(t + h);
          vec2 d = f - (vec2(h21(g + 1.7), h21(g + 5.3)) - .5) * .5;
          float r = length(d), w = sin((r - ph * .45) * 55.) * exp(-abs(r - ph * .45) * 28.) * (1. - ph);
          return d / max(r, 1e-3) * w;
        }
        // Reflection of last frame's image, marched through its depth buffer.
        vec4 streetMirror(vec3 p, vec3 r, float rough) {
          float t = .35, dt = .35;
          float jit = even(5.);
          t += dt * jit;
          for (int i = 0; i < ${SMALL ? 15 : 26}; i++) { // phones take fewer and longer steps: lamps and cars have streaks of their own (gleam.js)
            vec4 c = prevVP * vec4(p + r * t, 1.);
            if (c.w <= 0.) break;
            vec2 uv = c.xy / c.w * .5 + .5;
            if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) break;
            float d = texture2D(prevDepth, uv).r;
            float z = clip.x * clip.y / (clip.y - d * (clip.y - clip.x));
            float over = c.w - z;
            if (over > 0. && over < dt * 2.4 + .4 && d < .99999) {
              vec2 e = smoothstep(vec2(0.), vec2(.12), uv) * smoothstep(vec2(0.), vec2(.12, .34), 1. - uv);
              return vec4(min(sane(textureLod(prevColor, uv, rough * 6.).rgb), vec3(14.)), e.x * e.y);
            }
            t += dt;
            dt *= ${SMALL ? '1.34' : '1.17'};
          }
          return vec4(0.);
        }`.replace('#ifdef PHOTO', '#ifdef PHOTO' + (SMALL ? '\n#define LITE' : '')))
      .replace('#include <map_fragment>', `
        vec2 st = (vLayer == 9 ? vec2(vWP.x + vWP.z, vWP.y) : vWP.xz) * uScale[vLayer];
        if (vLayer == 6) st += vec2(uTime * .01, uTime * .006);
        vec4 t = texture(tSurf, vec3(st, float(vLayer)));
        vec4 m = texture(tSurfMat, vec3(st, float(vLayer)));
        vec3 a = texture2D(tNoise, vWP.xz * .0113).rgb, b = texture2D(tNoise, vWP.xz * .047 + .3).rgb;
        #ifdef PHOTO
          {
            vec2 p = vWP.xz, gx = dFdx(p), gy = dFdy(p); vec4 mm;
            gx *= .8; gy *= .8; // a little sharper than the card would have it
            if (vLayer == 0) {
              t.rgb = asphalt(p, gx, gy, a, b, mm);
              t.rgb = mix(t.rgb, vec3(dot(t.rgb, vec3(.33))) * vec3(.97, 1., 1.04), .75) * ${TAR}; // the photographs are of old, pale, brownish roads
              m = vec4(mm.xy * .5 + .5, mm.zw);${LOOK.setts ? '\n              setts(p, gx, gy, b, t.rgb, m);' : ''}
            } else if (vLayer == 1 || vLayer == 2) {
              float c = cos(vTurn), s = sin(vTurn), k = uScale[vLayer]; mat2 M = mat2(c, -s, s, c);
              vec2 q = M * p, tile = vec2(vLayer == 1 ? 6. : 5.), rep = floor(q * k); // whole tiles are shuffled from one repeat to the next
              vec2 o = floor(vec2(h21(rep + 5.), h21(rep + 9.)) * tile) / tile;
              vec3 uvw = vec3(q * k + (vLayer == 1 ? o : vec2(0.)), float(vLayer)); gx = M * gx * k; gy = M * gy * k;
              t = textureGrad(tSurf, uvw, gx, gy); m = textureGrad(tSurfMat, uvw, gx, gy);
              vec2 id = floor(q * k * tile + .001); float h = h21(id), sunk = step(.93, h21(id + 31.));
              t.rgb *= .86 + .26 * h; t.rgb *= 1. - .3 * sunk; // the odd replaced or sunken slab
              vec2 nl = m.xy * 2. - 1.; nl.y = -nl.y; nl = nl * M; nl.y = -nl.y; // back to the compass
              nl += (vec2(h21(id + 2.), h21(id + 6.)) - .5) * .05;
              m.xy = nl * .5 + .5; m.z = mix(.62, .9, m.z);
            } else if (vLayer == 9 && vTurn > 9.) {
              // yellow tiles with ribs along the way, for whoever feels it with a stick; walked on, faded, and now and then one was replaced by whatever was at hand
              float c = cos(vTurn - 10.), s = sin(vTurn - 10.); vec2 q = vec2(c * p.x + s * p.y, c * p.y - s * p.x), w = vec2(length(gx) + length(gy)), id = floor(q / .4);
              float h = h21(id + 17.), rib = abs(fract(q.y / .05) - .5) * 2., seen = 1. - smoothstep(.25, .9, w.y / .05), joint = smoothstep(.006 + w.x, .002, min(fract(q.x / .4), 1. - fract(q.x / .4)) * .4);
              vec4 g = texture(tSurf, vec3(p * uScale[1], 1.)); float grain = dot(g.rgb, vec3(.34)) / .3, worn = clamp(.1 + .75 * b.g + .5 * (a.r - .5) + .25 * (h - .5), 0., .8);
              t.rgb = mix(vec3(.60, .40, .075), vec3(.33, .29, .22), worn) * mix(1., grain, .5) * (.82 + .22 * h);
              t.rgb = mix(t.rgb, vec3(.25, .245, .235) * grain, step(.945, h21(id + 3.)));
              t.rgb *= 1. - seen * .34 * smoothstep(.55, .25, rib); t.rgb *= 1. - .45 * joint;
              m = vec4(.5, .5, .8, .5);
            } else if (vLayer == 9) {
              float c = cos(vTurn), s = sin(vTurn); bool top = vWN.y > .5;
              float along = top ? c * p.x + s * p.y : (abs(vWN.x) > abs(vWN.z) ? p.y : p.x) * 1.15; vec2 q = top ? vec2(along, -s * p.x + c * p.y) : vec2(along, vWP.y);
              vec3 dw = vec3(length(gx), length(gy), 0.); float w = max(max(dw.x, dw.y), .002), j = abs(fract(along) - .5);
              t = texture(tSurf, vec3(q * uScale[9], 9.)); m = vec4(.5, .5, .74, .5);
              t.rgb *= (.8 + .3 * h21(vec2(floor(along), 3.))) * (1. - .55 * (1. - smoothstep(.004, .004 + w, .5 - j)));
              float soot = texture2D(tNoise, vec2(along * .19, vWP.y * .8 + dot(p, vec2(.03)))).g, scuff = texture2D(tNoise, vec2(along * .043, vWP.y * 2.1)).r;
              t.rgb *= top ? .86 + .14 * b.g - .16 * smoothstep(.5, .72, soot) : .74 - .26 * smoothstep(.42, .7, soot) - .22 * smoothstep(.56, .7, scuff); // splashed, and rubbed by tyres
              if (vTurn < -9.) t.rgb = mix(t.rgb, vec3(.62, .40, .035) * (top ? 1. : .78) * (.72 + .5 * b.g) * (1. - .3 * smoothstep(.45, .72, soot)), .92 * smoothstep(.64, .52, scuff * .6 + soot * .4)); // yellow, where tyres have left any
            } else if (vLayer == 5 && vTurn > .5) {
              t.rgb = vec3(.40, .135, .085) * (.72 + 1.1 * dot(t.rgb, vec3(.333))) * (.9 + .2 * b.g); // a running track
            } else if (vLayer != 5 && vLayer != 6) {
              t = loose(vLayer, p, gx, gy, mm); m = vec4(mm.xy * .5 + .5, mm.zw);
              if (vLayer == 4 && vTurn > .5 && vTurn < 1.) { // the old airport: bare earth, winter grass where nobody drives, and pale trodden tracks
                float wide = texture2D(tNoise, p.yx * .0031 + .17).g, lum = dot(t.rgb, vec3(1.)), way = step(.85, vTurn);
                float works = 1. - min(min(smoothstep(.7, 1.15, length((p - vec2(-790., 8290.)) / vec2(250., 230.))), smoothstep(.75, 1.2, length((p - vec2(-1010., 8900.)) / vec2(210., 180.)))), smoothstep(.75, 1.2, length((p - vec2(880., 8710.)) / vec2(150., 190.)))); // where lorries drive about
                float green = .92 * smoothstep(.43, .63, wide * .55 + a.r * .3 + b.g * .15 + (m.w - .5) * .22 - works * .16) * (1. - way), straw = smoothstep(.40, .52, wide * .5 + a.b * .3 + b.r * .2) * (1. - way);
                vec3 soil = mix(vec3(.36, .275, .18), vec3(.47, .385, .28), smoothstep(.35, .65, a.g * .6 + b.b * .4)); soil = mix(soil, vec3(.50, .43, .335), way * .8);
                soil = mix(soil, vec3(.41, .36, .20), straw * .6); soil = mix(soil, vec3(.155, .195, .065), green * .9);
                t.rgb = soil * (.70 + .85 * lum) * (.9 + .2 * b.g); m = vec4(mix(vec2(.5), m.xy, .8), .96, m.a);
              }
              if (vLayer == 4 && vTurn > 1.) t.rgb = vec3(.50, .42, .30) * (.82 + .5 * dot(t.rgb, vec3(1.))), m = vec4(mix(vec2(.5), m.xy, .5), .95, m.a); // a beach
              if (vLayer == 10) { // a yard that nobody sweeps: dust and dry weeds have come over the tar
                float far = texture2D(tNoise, p.yx * .0037).g, dust = smoothstep(.42, .6, far * .5 + a.g * .5 + (b.r - .5) * .4), weed = smoothstep(.36, .72, b.g * .7 + a.b * .3 + (m.w - .5) * .3) * dust;
                t.rgb = mix(t.rgb, mix(vec3(.25, .205, .145), vec3(.155, .16, .07), weed) * (.5 + 2.4 * dot(t.rgb, vec3(.333))), .85 * dust); m.z = mix(m.z, .95, dust);
              }
            }
          }
        #endif
        float wear = .72 + .34 * a.r + .22 * b.g;
        fRough = m.b;
        #ifdef PHOTO
          if (vLayer == 0) wear = 1.;
        #else
        if (vLayer == 0) {
          // resurfaced patches and darker, polished wheel paths
          float patchy = smoothstep(.56, .6, texture2D(tNoise, floor(vWP.xz * .11) * .137).r);
          wear *= mix(1., .8, patchy * .7);
          float stain = smoothstep(.62, .8, b.r);
          wear *= 1. - .28 * stain;
          fRough = clamp(fRough - .16 * stain, .3, 1.);
        }
        #endif
        diffuseColor.rgb = t.rgb * wear;
        vec2 nn = m.xy * 2. - 1.;
        #ifndef PHOTO
        if (vLayer == 0) {
          // trenches dug and refilled, each a slightly different black
          for (int i = 0; i < 2; i++) {
            vec2 k = vWP.xz / (i == 0 ? 17. : 11.) + float(i) * 3.7, g = floor(k); float h = h21(g + 11.), an = h * 40.;
            vec2 q = (fract(k) - .5 - (vec2(h21(g + 2.), h21(g + 5.)) - .5) * .4) * (i == 0 ? 17. : 11.);
            q = mat2(cos(an), -sin(an), sin(an), cos(an)) * q;
            vec2 e = abs(q) - vec2(.5 + 2.6 * h21(g + 7.), .35 + .5 * h);
            float d = max(e.x, e.y) + (b.g - .5) * .12, on = step(h, .5);
            diffuseColor.rgb *= 1. - on * .24 * smoothstep(.03, -.03, d);
            diffuseColor.rgb *= 1. - on * .4 * smoothstep(.05, .015, abs(d));
          }
          // cracks sealed with bitumen
          float vein = abs(texture2D(tNoise, vWP.xz * .021 + .13).g - .5), where = smoothstep(.5, .62, a.g);
          float tar = smoothstep(.007, .003, vein) * where;
          diffuseColor.rgb *= 1. - .5 * tar; fRough = mix(fRough, .45, tar);
          // manhole covers
          vec2 mg = floor(vWP.xz / 13.), mc = (mg + .2 + .6 * vec2(h21(mg + 21.), h21(mg + 23.))) * 13., mq = vWP.xz - mc; float md = length(mq);
          if (h21(mg + 29.) < .34 && md < .42) {
            float disc = smoothstep(.34, .33, md), ring = smoothstep(.03, .012, abs(md - .35));
            vec2 st2 = step(.5, fract(mq * 11.)); float knob = abs(st2.x - st2.y) * step(md, .28);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.085, .08, .074) * (1. + .7 * knob), disc) * (1. - .7 * ring);
            fRough = mix(fRough, .42, disc); nn *= 1. - disc;
          }
        }
        #endif
        if (vLayer == 8 || vLayer == 2) {
          // the marble of Syntagma: big pale slabs, darker bands, rings round the fountain
          vec2 q = vWP.xz - vec2(8., -7.);
          float sq = 1. - smoothstep(0., 3., length(max(abs(vWP.xz - vec2(22., -2.)) - vec2(112., 72.), 0.)));
          if (sq > 0.) {
            const float A = .28; vec2 e = mat2(cos(A), -sin(A), sin(A), cos(A)) * q; float rad = length(q);
            vec2 sl = abs(q.x) < 80. && rad < 16. ? vec2(rad, atan(q.y, q.x) * 10.) : e, id = floor(sl / .8), j = abs(fract(sl / .8) - .5);
            float joint = smoothstep(.487, .494, max(j.x, j.y)), v2 = h21(id);
            float band = rad < 16. ? step(fract(rad / 5.3), .16) : max(step(fract(e.x / 7.2), .11), step(fract(e.y / 7.2), .11));
            #ifdef PHOTO
              vec3 mar = mix(vec3(.335, .315, .278), vec3(.445, .425, .385), v2)
            #else
              vec3 mar = mix(vec3(.50, .475, .425), vec3(.62, .60, .55), v2)
            #endif
              * (.86 + .22 * texture2D(tNoise, e * .21 + v2).g);
            mar = mix(mar, vec3(.27, .25, .235) * (.85 + .3 * v2), band);
            mar *= (.74 + .36 * a.r + .1 * b.g) * (1. - .45 * joint);
            diffuseColor.rgb = mix(diffuseColor.rgb, mar, sq);
            fRough = mix(fRough, .52 + .2 * b.g, sq); nn *= 1. - .8 * sq;
          }
        }
        if (vLayer == 1 || vLayer == 2 || vLayer == 8) {
          // chewing gum, drips and dust
          vec2 gg = floor(vWP.xz * 2.3); vec2 gq = fract(vWP.xz * 2.3) - .2 - .6 * vec2(h21(gg), h21(gg + 4.));
          diffuseColor.rgb *= 1. - .45 * step(h21(gg + 8.), .22) * smoothstep(.055, .035, length(gq));
          diffuseColor.rgb *= 1. - .3 * smoothstep(.58, .78, b.g) - .12 * smoothstep(.5, .3, a.g);
        }
        #ifdef PHOTO
          if (vLayer == 2 || vLayer == 8) {
            // squares are laid in fields with darker bands between them, a shade apart, so that large ones do not go blank
            float cs = cos(vTurn), sn = sin(vTurn); vec2 q = mat2(cs, -sn, sn, cs) * vWP.xz / 5.6, id = floor(q), e = abs(fract(q) - .5), w = fwidth(q);
            float fade = 1. - smoothstep(.12, .5, max(w.x, w.y)), band = max(smoothstep(.462 - w.x, .462 + w.x, e.x), smoothstep(.462 - w.y, .462 + w.y, e.y));
            bool square = max(abs(vWP.x - 22.) - 112., abs(vWP.z + 2.) - 72.) < 0.;
            if (!square) diffuseColor.rgb *= (.74 + .14 * h21(id + 13.) * fade + .05 * (1. - fade)) * mix(1. - .03, 1. - .34 * band, fade);
            diffuseColor.rgb *= .86 + .28 * smoothstep(.3, .7, texture2D(tNoise, vWP.xz * .0061 + .4).g);
          }
          if (vLayer == 1 || vLayer == 2 || vLayer == 8) fRough = mix(fRough, 1., .45); // dry stone does not flash in low sun
        #endif
        fWater = 0.; float wet = uWet;
        #ifdef PHOTO
          if (vLayer == 0 && vTurn > .7) wet = 0.; // under a roof, see spans.js
        #endif
        if (wet > .001 && vLayer != 6) {
          bool hard = vLayer < 3 || vLayer > 7 && vLayer != 10;
          float pud = hard ? smoothstep(.70 - .115 * wet, .73 - .075 * wet, a.r * .55 + b.r * .45 + (m.a - .5) * .1 DIP) : 0.;
          pud *= wet;
          fWater = hard ? max(wet * .55, pud) : wet * .15;
          diffuseColor.rgb *= 1. - ((vLayer == 0 ? .5 : hard ? .6 : .35) + (hard ? .16 * uNight : 0.)) * wet; // at night the light goes on along the street and not back to us
          nn *= 1. - .6 * wet; // water fills the roughest of it
          fRough = mix(fRough, vLayer == 0 ? .42 : .46, wet * (hard ? 1. : .4));
          fRough = mix(fRough, .035, pud);
          nn *= 1. - .92 * pud;
          if (uRain > .01) {
            float close = smoothstep(26., 4., length(vWP - cameraPosition));
            if (close > 0.) nn += (ripple(vWP.xz * 3.1, uTime * 1.5) + ripple(vWP.zx * 4.3 + 7., uTime * 1.9)) * uRain * close * (.12 + .5 * pud);
          }
        }
        fNormal = vLayer == 9 ? vWN : normalize(vWN + vec3(nn.x, 0., -nn.y));
        fGlow = diffuseColor.rgb * vec3(1., .64, .33) * uNight * .012;`.replace('DIP', photo ? '+ .035 * track + .10 * rOn * smoothstep(1.3, .1, rK) - .05 * rOn * smoothstep(2., 5., rK)' : '')) // water stands in the ruts and runs to the kerb
      .replace('#include <aomap_fragment>', `
        if (fWater > .02) {
          vec3 V = normalize(vWP - cameraPosition);
          float mirror = smoothstep(.55, 1., fWater);
          vec3 R = reflect(V, normalize(mix(vWN, fNormal, .55)));
          // damp asphalt smears reflections up and down
          R.y += (even(0.) - .35) * (1. - mirror) * .30;
          R.y = max(R.y, .02);
          vec4 hit = streetMirror(vWP, normalize(R), fRough);
          float F = .03 + .97 * pow(clamp(1. - dot(-V, vWN), 0., 1.), 5.);
          #ifdef ROUND
            float lost = mix(.4, .9, mirror); // what the picture cannot show comes from the one taken all round
          #else
            float lost = mix(.13, .5, mirror);
          #endif
          reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular * lost, hit.rgb * F * mix(.4, .85, mirror), hit.a);
        }
        if (vLayer == 0) {
          float dull = mix(${GLARE}, 1., smoothstep(0., .3, uWet));
          reflectedLight.directSpecular *= dull; reflectedLight.indirectSpecular *= dull;
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(fNormal, 0.)).xyz);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += fGlow;');
  });

  const paint = lit('paint', new THREE.MeshStandardMaterial({ roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, transparent: !!photo, depthWrite: !photo }), (s) => {
    if (photo) Object.assign(s.uniforms, roads.uniforms, { tSurfMat: { value: surface.mat } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float kind; varying float vK; varying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = kind; vWP = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        precision highp sampler2DArray; uniform sampler2D tNoise; uniform float uWet; varying float vK; varying vec3 vWP; float pRough = .7;
        ${photo ? `uniform sampler2DArray tSurfMat; ${ROAD_GLSL}` : ''}`)
      .replace('#include <map_fragment>', photo ? `
        // worn off the stones first, most of all where the wheels cross it; what is left goes grey
        vec2 p = vWP.xz; road(p); vec3 w1 = texture2D(tNoise, p * .33).rgb, w2 = texture2D(tNoise, p * .021).rgb;
        float x = (rL - .78) / .30, track = rOn * exp(-x * x), stone = texture(tSurfMat, vec3(p / ${GROUND_SIZE[0].toFixed(1)}, 0.), -.5).a;
        float wear = .20 + .34 * w2.r + .34 * track + .5 * (w1.b * .5 + w1.g * .5 - .3) + .6 * (stone - .5);
        diffuseColor.a = smoothstep(.62, .44, wear) * .94 * opacity;
        diffuseColor.rgb = (vK > .5 ? vec3(.70, .44, .05) : vec3(.60, .60, .58)) * (.80 + .28 * w1.g) * (1. - .22 * track) * (1. - .16 * smoothstep(.5, .75, w2.g)) * (1. - .4 * uWet);
        pRough = .62 + .2 * stone;` : `
        vec3 w1 = texture2D(tNoise, vWP.xz * .33).rgb, w2 = texture2D(tNoise, vWP.xz * .021).rgb;
        if (w1.b * .55 + w1.g * .6 < .36 + .22 * w2.r) discard;
        diffuseColor.rgb = (vK > .5 ? vec3(.72, .47, .06) : vec3(.62, .62, .6)) * (.7 + .4 * w1.g) * (1. - .4 * uWet);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(pRough, .25, uWet);');
  });

  // ------------------------------------------------------------ what has no thickness and lets light through: leaves, grit, oil, things dropped; the letters on monuments; the glass of a lift
  const PLAIN = new THREE.DataTexture(new Uint8Array(4).fill(255), 1, 1);
  PLAIN.needsUpdate = true;
  /** soak: how much darker and shinier the rain makes it. shine: how brightly it is lit at night, most where its shape has a `glow` */
  const thin = (o, { soak = 0, shine = 0 } = {}) => lit('thin', new THREE.MeshStandardMaterial({ map: PLAIN, transparent: true, depthWrite: false, alphaTest: 0.02, side: THREE.DoubleSide, forceSinglePass: true, ...o }), (s) => {
    s.uniforms.uThin = { value: new THREE.Vector2(soak, shine) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWet, uNight; uniform vec2 uThin; varying float vGlow;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat soak = uWet * uThin.x; diffuseColor *= 1. - .35 * soak;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .4, soak);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uNight * uThin.y * (.12 + vGlow * 1.2);');
  });
  const litter = NEW && thin({ map: sheet, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }, { soak: 1 });

  // ------------------------------------------------------------ balconies, awnings, clutter
  const prop = lit('prop', new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75, alphaTest: 0.45 }), (s) => {
    Object.assign(s.uniforms, { tProp: { value: props }, uFresh: U.fresh, uDark: U.night, uAwake: U.awake }, adverts);
    if (photo) Object.assign(s.uniforms, wallUniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float layer; attribute vec4 tint; uniform float uDark, uAwake; uniform vec3 uAds; uniform float uCut[24]; flat varying int vLayer, vAd; varying vec3 vTint, vB, vWP;\n' + FRESH)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLayer = int(layer + .5); vTint = pow(tint.rgb, vec3(2.2)); vB = vec3(uv, shown()); vWP = (modelMatrix * vec4(position, 1.)).xyz; vAd = 0;
        if (vLayer == 14 && tint.a < .99) { // a lamp of somebody who goes to bed at some time, or the ceiling round it: \`glow\` in chunk.worker.js
          int a = int(tint.a * 255. + .5); vAd = a & 1;
          if (uDark < .1 || float(a >> 1) > uAwake * 120.) transformed = vec3(0., -99., 0.);
        }
        if (vLayer == 12) { // which advert: see \`shown\` in posters.js
          ivec3 c = ivec3(tint.rgb * 255. + .5); int turns = int(uAds.x); float own = (c.r & 3) == 1 ? uAds.y : (c.r & 3) == 2 ? uAds.z : -1.;
          int n = c.g * 256 + c.b, some = -1; float place = float((n * ${STEP}) % ${SHELTERS});
          for (int l = 0; l < 24; l++) if (some < 0 && place < uCut[l]) some = l;
          vAd = some >= 0 ? some : own < 0. ? (n + (c.r >> 4) * ((turns + 1) / 2)) % turns : int(own); vTint = vec3(1.);
        }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nprecision highp sampler2DArray;\n#ifdef PHOTO\nuniform sampler2DArray tWall; uniform float uWall[' + WALL_SIZE.length + '];\n#endif\nuniform sampler2DArray tProp, tAds; uniform sampler2D tNoise; uniform float uNight; flat varying int vLayer, vAd; varying vec3 vTint, vB, vWP;')
      .replace('#include <map_fragment>', `
        vec4 t = vLayer == 12 ? texture(tAds, vec3(vB.xy, float(vAd))) : texture(tProp, vec3(vB.xy, float(vLayer))); bool ceiling = vLayer == 14 && vAd == 1;
        if (vLayer == 15 || vLayer == ${layer(-1, !SMALL)} || vLayer == ${layer(PIC.words, !SMALL)}) t.a = min(1., t.a * 1.7); // aerials and railings are thin, and from the street they would be lost
        vec3 dye = vTint;
        if (vLayer == 3) dye = mix(vec3(.78, .74, .64), vTint, smoothstep(.72, .98, t.a)), t.a = 1.; // every second stripe of an awning is plain cloth
        diffuseColor = vec4(t.rgb * dye * (.82 + .3 * texture2D(tNoise, vec2(vWP.x + vWP.z, vWP.y) * .07).r), t.a);
        #ifdef PHOTO
          if (vLayer == 0 || ceiling) {
            // slabs and ledges are cast concrete, painted things only a little dirty
            vec3 fn = abs(cross(dFdx(vWP), dFdy(vWP))); vec2 q = fn.y > max(fn.x, fn.z) ? vWP.xz : fn.x > fn.z ? vWP.zy : vWP.xy;
            float grey = 1. - smoothstep(.1, .35, (max(vTint.r, vTint.b) - min(vTint.r, vTint.b)) / max(vTint.r, .02));
            vec3 ph = texture(tWall, vec3(q * uWall[6], 6.)).rgb * 2., dirt = texture(tWall, vec3(q * uWall[4], 4.)).rgb / .44;
            float run = smoothstep(.45, .75, texture2D(tNoise, vec2(q.x * .21, q.y * .05)).g);
            diffuseColor.rgb *= mix(vec3(1.), ph * mix(vec3(1.), dirt, .5 * run), mix(.35, .95, grey));
          }
        #endif`)
      .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n' + DOTS('vB.z'))
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\nif (vLayer == 7 || vLayer == ${layer(PIC.bits, !SMALL)}) normal *= faceDirection; // two sheets make a tree, and it is as light from behind as from the front`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vLayer == 5 || vLayer == 8 || vLayer == 10 || vLayer == 12 ? .12 : roughness;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * step(8.5, float(vLayer)) * uNight * (vLayer == 14 ? (ceiling ? 1.6 * pow(max(0., 1. - length(vB.xy)), 1.7) : 4.) * vec3(1., .78, .5) : vec3(vLayer == 10 || vLayer == 12 ? .75 : vLayer == 9 ? .35 : 0.)); if (vLayer == 12) diffuseColor.rgb *= 1. - .85 * uNight;'); // the panels are lit from behind: lamps in front of them would wash them out
    s.grainLess = 'vLayer == 0 ? 1. : .22'; // cast concrete is rough, cloth, tin and print are not
  }, { relief: [CAST, 0.6, 0.26, 0.3] });

  const signBase = { roughness: 0.55 };
  const sign = (map) =>
    lit('sign', new THREE.MeshStandardMaterial({ ...signBase, map }), (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float glow; varying vec2 vGlow;\n' + FRESH)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = vec2(glow, shown());' + PLATE(-5, SMALL)); // below 0: how strongly it throws the headlights back
      s.uniforms.uFresh = U.fresh;
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uNight; varying vec2 vGlow;')
        .replace('#include <alphatest_fragment>', DOTS('vGlow.y'))
        .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * uNight * (.16 + max(vGlow.x, 0.) * 1.25);
          #if NUM_SPOT_LIGHTS > 0
            fThrown = 1. + max(-vGlow.x, 0.); // the sheet of a traffic sign throws the headlights back
          #endif`);
    }, { relief: [PEEL, 0.35, 0.1, 0.3] });

  // ------------------------------------------------------------ trees
  const leaves = [0, 1, 2].map((sort) =>
    lit('leaf', new THREE.MeshStandardMaterial({ map: sprays?.[sort] ?? leafTexture(sort), alphaTest: sprays?.[sort] ? 0.33 : 0.4, side: THREE.DoubleSide, roughness: sort ? 0.82 : 0.5, vertexColors: true }), (s) => {
      s.uniforms.uCrown = U.crown;
      s.uniforms.uEdge = U.edge;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime; varying vec3 vWP; varying vec2 vTint; attribute vec3 aFarN; ${NEARER}\n${EDGE}`)
        .replace('#include <color_vertex>', '#include <color_vertex>\nfloat far_ = faraway(); vColor.rgb *= mix(1., aFar.w, far_);')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = mix(objectNormal, aFarN, far_);')
        // each tree has a colour and a sway of its own, told from which way it is turned: that is the same in its chunk and in the pool of near ones (lod.js), where it stands is not
        .replace('#include <begin_vertex>', `vec3 transformed = mix(position, aFar.xyz, far_), at_ = transformed;
          float ph = instanceMatrix[0].x * 9. + instanceMatrix[0].z * 5.7;
          transformed.xz += (vec2(sin(uTime * 1.3 + ph + at_.y), cos(uTime * 1.1 + ph * 1.3 + at_.x)) * .012 + sin(uTime * 5. + at_.x * 9. + at_.z * 7. + ph) * .006) * at_.y;
          vTint = vec2(.84 + .32 * fract(sin(ph * 12.9) * 437.5), here());
          if (vTint.y <= 0.) transformed = vec3(0.);
          vWP = (modelMatrix * vec4(transformed, 1.)).xyz;`);
      // Foliage is lit as a rounded mass with a little sparkle from single leaves, and glows when the sun is behind it.
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uSun; uniform float uDay, uNight, uWet; varying vec3 vWP; varying vec2 vTint;')
        .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n' + DOTS('vTint.y'))
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat fruit = step(diffuseColor.g * 2.2, diffuseColor.r); diffuseColor.rgb *= mix(vTint.x, 1., fruit) * (1. - .25 * uWet);')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .28, max(uWet, fruit * .6));')
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          vec3 leafN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
          normal = normalize(vNormal);
          if (dot(leafN, normal) < 0.) leafN = -leafN;
          normal = normalize(mix(normal, leafN, .38));`)
        .replace('#include <aomap_fragment>', `
          float through = pow(max(dot(normalize(vViewPosition), -normalize((viewMatrix * vec4(uSun, 0.)).xyz)), 0.), 3.);
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.1, 1.25, .45) * (.10 + .9 * through) * vColor.g * uDay * (1. - fruit);
          reflectedLight.indirectSpecular *= vColor.g;
          #ifdef PHOTO
            reflectedLight.indirectSpecular *= .22; // leaves shade each other from most of the sky
            reflectedLight.directSpecular *= mix(.12, 1., fruit); // a whole flat spray would flash white in the sun
          #endif`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .74, .46) * uNight * .01;');
    }),
  );
  // their shadows, one for each picture of leaves: the crown is as far on its way there
  const leafShades = leaves.map(() => {
    const m = new THREE.MeshDepthMaterial();
    m.onBeforeCompile = (s) => {
      s.uniforms.uCrown = U.crown;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + NEARER).replace('#include <begin_vertex>', 'vec3 transformed = mix(position, aFar.xyz, faraway());');
    };
    return m;
  });
  // lamp posts share the shader of the trees, so their shapes have a colour in every corner as well (`plain` in props.js)
  /** Trunks grow thinner until they are gone. at: whatever else has this shader does not. */
  const thinner = (at, old) => (s) => {
    s.uniforms.uEdge = at, s.uniforms.uOld = { value: !!old };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying float vUp;\n#ifdef USE_INSTANCING\n${EDGE}\n#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vUp = position.y; vWP = position;
        #ifdef USE_INSTANCING
          vWP = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;
          transformed.xz *= here();
        #endif`);
    // old: marble left out in the rain has grey streaks and a dark foot
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform bool uOld; uniform sampler2D tNoise; varying vec3 vWP; varying float vUp;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (uOld) {
          vec3 st = texture2D(tNoise, vec2(vWP.x + vWP.z, vWP.y * .3) * .23).rgb, each = texture2D(tNoise, vWP.xz * .021).rgb;
          diffuseColor.rgb *= vec3(.80, .78, .73) * (.62 + .3 * each.g + .28 * st.g) * mix(.66, 1., smoothstep(0., .3, vUp + .1 * st.r));
        }`);
  };
  const STAYS = { value: new THREE.Vector4(0, 0, 1e6, 2e6) }; // the edge of what never gets thinner
  const bark = lit('bark', new THREE.MeshStandardMaterial({ roughness: 0.95, vertexColors: true }), thinner(U.trunk), { relief: [BARK, 0.42, 0.55, 0.25] });
  const stone = lit('bark', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), thinner(STAYS, true), { relief: [STONE, 0.7, 0.2, 0.35] });
  // Things that stand in one place each, and the water of the fountains. They all wear one shader and tell themselves apart in it: every further one costs a weak Android phone half a second, at every visit.
  // Their shapes have a colour in every corner (`white` below for those that had none), and are drawn from both sides
  const KINDS = ['smooth', 'marble', 'rock', 'flag', 'pond', 'basin'];
  const solid = (kind, o, relief = [CAST, 1, 0, 0], picture = null) => lit('solid', new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o }), (s) => {
    s.uniforms.uKind = { value: KINDS.indexOf(kind) }, s.uniforms.tOwn = { value: picture };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform int uKind; uniform float uTime; attribute float glow; varying vec3 vM; varying float vGlow; varying vec2 vOwn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vM = position; vGlow = glow; vOwn = uv;
        if (uKind == 3) { float along = uv.x; transformed.z += sin(along * 7. - uTime * 4.2 + modelMatrix[3].x) * .16 * along + sin(along * 13. - uTime * 6.1 + uv.y * 2.) * .05 * along; transformed.y -= along * along * .22; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform int uKind; uniform sampler2D tNoise, tOwn; uniform float uNight, uTime; varying vec3 vM; varying float vGlow; varying vec2 vOwn;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (uKind == 1) { vec3 n = texture2D(tNoise, vec2(vM.x + vM.z, vM.y) * .06).rgb; diffuseColor.rgb *= mix(vec3(.72, .62, .5), vec3(1.08), smoothstep(.25, .75, n.r * .6 + n.b * .4)); }
        else if (uKind == 2) {
          vec3 r1 = texture2D(tNoise, vec2(vM.x + vM.z, vM.y * .7) * .035).rgb, r2 = texture2D(tNoise, vec2(vM.x - vM.z, vM.y * 1.6) * .16).rgb;
          float masonry = step(.7, vGlow), joint = smoothstep(.40, .47, abs(fract(vM.y / .9) - .5));
          diffuseColor.rgb *= mix(mix(.62, 1.2, smoothstep(.25, .75, r1.r * .5 + r2.g * .5)), mix(.8, 1.1, r2.r) * (1. - .16 * joint), masonry);
        } else if (uKind == 3) diffuseColor.rgb *= texture2D(tOwn, vOwn).rgb;`)
      .replace('#include <emissivemap_fragment>', `
        vec2 q = vM.xz; float near = 1. / (1. + 9. * length(fwidth(q)));
        if (uKind > 3) { // water
          float r = length(q);
          vec2 o = uKind == 4 ? q / max(r, .1) * cos(r * 9. - uTime * 6.) * .10 + vec2(sin(q.x * 11. + uTime * 3.), cos(q.y * 13. - uTime * 2.6)) * .06
            // choppy where the jets come down, and calmer the further away it is looked at
            : vec2(sin(q.x * 3.1 + q.y * 1.7 + uTime * 2.3) + sin(q.y * 5.3 - q.x * 2.1 - uTime * 3.1), cos(q.y * 2.7 - q.x * 1.3 - uTime * 2.) + cos(q.x * 4.9 + q.y * 2.3 + uTime * 2.7)) * .05 * near;
          normal = normalize((viewMatrix * vec4(o.x, 1., o.y, 0.)).xyz);
        } else if (uKind == 1 || uKind == 2) totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .74, .42) * uNight * (uKind == 1 ? 1.1 - .035 * vM.y : vGlow); // floodlit after dark`);
  }, { relief });
  const metal = lit('bark', new THREE.MeshStandardMaterial({ color: LOOK.metal || 0x5f6568, roughness: 0.5, metalness: 0.6, vertexColors: true }), thinner(STAYS), { relief: [METAL, 0.5, 0.16, 0.45] });

  // scooters: paint, rubber and chrome told apart by brightness
  const glossy = (edge) => lit('gloss', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.1 }), (s) => {
    // the instance colour is the paint, and only pure white parts are painted. Whiter than white: by how much is how much sky they see. A blue of 4 and more: cloth
    s.vertexShader = s.vertexShader.replace('#include <color_vertex>', `
      vColor = vec4(1.);
      vCloth = step(3., color.b);
      vColor.rgb = color - vec3(0., 0., 4. * vCloth);
      #ifdef USE_INSTANCING_COLOR
        if (color.r > .99 && color.g > .99) vColor.rgb = instanceColor.rgb * (color.r > 1.001 ? color.r - 1. : 1.);
      #endif`).replace('#include <common>', `#include <common>\nvarying float vCloth;\n#ifdef USE_INSTANCING_COLOR\n${EDGE}\n#endif`)
      // the boxes that stand for cars and posts far away (city.js) are a few pixels large where they grow out of the ground
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING_COLOR\ntransformed *= here();\n#endif');
    s.uniforms.uEdge = edge;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCloth;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .92, vCloth);');
  }, { relief: [PEEL, 0.3, 0.06, 0.35], moves: true });
  const gloss = glossy(U.edge), lamps = glossy(STAYS); // lamps: the heads of the traffic lights. All things of both have a paint for every place, or there would be two shaders

  return { large: [[facade.map, facade.mat, props], photo?.full.then(() => [photo.ground, photo.wall].flatMap((p) => [p.map, p.mat]))], csm, lit, solid, thin, gloss, lamps, building, ground, paint, litter, prop, sign, leaves, leafShades, bark, stone, metal };
}
