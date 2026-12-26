// Frame pipeline: city -> air -> put together over time, blurred by movement -> glass and cabin on top -> glow, film response and
// grade -> enlarged and sharpened for the screen. Which of these a machine gets is in level.js.
import * as THREE from 'three';
import { angle } from './angle.js';
import { U } from './world/materials.js';
import { chosen, higher, lower, PLATES, settle, SMALL, TRIAL } from './level.js';
import { Pace } from './picture/pace.js';
import { Timer } from './picture/timer.js';
import { NEW } from './look.js';
import { ambient } from './world/ambient.js';
import { roads } from './world/roads.js';
import { EYES, FS, LIN, pass, Quad, SANE } from './picture/quad.js';
import { Motion } from './picture/motion.js';
import { Rebuild } from './picture/rebuild.js';
import { Blur } from './picture/blur.js';
import { cover } from './picture/cover.js';
import { Glow } from './picture/glow.js';
import { Beams } from './picture/beams.js';
import { Round } from './world/round.js';

/** The still parts of the cabin, drawn first into the street picture and at no distance: what they hide is then never worked out,
    which is about half the picture. In their place stands a smear of the last picture, for whatever looks past their edges. */
class Hole {
  constructor(view) {
    const box = new THREE.Vector3(), tri = new THREE.Triangle(), spots = [];
    for (const m of view.cabin.children) {
      if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || !m.visible || m.userData.loose || m.material.isShaderMaterial || m.material.transparent || m.material.alphaTest) continue;
      m.geometry.computeBoundingBox();
      const size = m.geometry.boundingBox.getSize(box).toArray().sort((a, b) => b - a);
      if (size[1] < 0.3 || m.geometry.boundingBox.max.x < -0.1) continue; // only large ones, in front of the driver's back
      m.updateWorldMatrix(true, false);
      const p = m.geometry.attributes.position.clone().applyMatrix4(m.matrixWorld), i = m.geometry.index?.array ?? Uint32Array.from({ length: p.count }, (_, k) => k);
      let area = 0;
      for (let k = 0; k < i.length; k += 3) area += tri.setFromAttributeAndIndices(p, i[k], i[k + 1], i[k + 2]).getArea();
      if (i.length / 3 < area * 15000) spots.push([p.array, i]); // seams and buttons hide next to nothing, and are half of all the triangles
    }
    // all in one, as every draw call costs time: so a part that moves or hides must not be among them
    const all = new Float32Array(spots.reduce((n, [p]) => n + p.length, 0)), index = new Uint32Array(spots.reduce((n, [, i]) => n + i.length, 0));
    let n = 0, e = 0;
    for (const [p, i] of spots) {
      all.set(p, n);
      for (const k of i) index[e++] = k + n / 3;
      n += p.length;
    }
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(all, 3)).setIndex(new THREE.BufferAttribute(cover(all, index, view.cabinCamera.getWorldPosition(box).toArray(), 0.995), 1)), new THREE.ShaderMaterial({
      uniforms: { P: { value: view.cabinCamera.projectionMatrix }, V: { value: view.cabinCamera.matrixWorldInverse }, t: U.prevColor }, side: THREE.DoubleSide, fog: false,
      vertexShader: 'uniform mat4 P, V; varying vec4 c; void main(){ c = P * V * vec4(position, 1.); gl_Position = vec4(c.xy, -c.w * .99999, c.w); }',
      fragmentShader: `uniform sampler2D t; varying vec4 c; ${SANE} void main(){ gl_FragColor = vec4(min(sane(textureLod(t, c.xy / c.w * .5 + .5, 6.).rgb), vec3(6.)), 1.); }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.layers.set(HOLE);
    view.scene.add(this.mesh);
    view.camera.layers.enable(HOLE);
  }
  update(view) {
    this.mesh.visible = view.cabin.visible;
    view.cabinCamera.updateMatrixWorld();
  }
}
const HOLE = 3; // a layer of its own, which mirrors and shadows do not see

/** Lays the cabin over the street, with soft contact shadows where surfaces meet. */
class Compose {
  constructor(view) {
    this.v = view;
    this.ao = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RedFormat, depthBuffer: false });
    this.occ = new Quad(new THREE.ShaderMaterial({
      uniforms: { tDepth: { value: null }, inv: { value: new THREE.Matrix4() }, proj: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false,
      vertexShader: FS,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDepth; uniform mat4 inv, proj; uniform vec2 px; varying vec2 u;
        // whole texels only: reading between them makes slanted surfaces shade themselves in stripes
        vec3 at(ivec2 q){ q = clamp(q, ivec2(0), textureSize(tDepth, 0) - 1); vec4 c = inv * vec4(vec3((vec2(q) + .5) * px, texelFetch(tDepth, q, 0).r) * 2. - 1., 1.); return c.xyz / c.w; }
        void main(){
          ivec2 o = clamp(ivec2(gl_FragCoord.xy) * 2, ivec2(1), textureSize(tDepth, 0) - 2); // with a neighbour on every side: next to itself a point has no slope, and the bloom makes a white cloud of that
          if (texelFetch(tDepth, o, 0).r >= 1.) { gl_FragColor = vec4(1.); return; }
          vec3 p = at(o), r = at(o + ivec2(1, 0)) - p, l = p - at(o - ivec2(1, 0)), t = at(o + ivec2(0, 1)) - p, b = p - at(o - ivec2(0, 1));
          vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
          vec2 g = mod(floor(gl_FragCoord.xy), 4.);
          // sixteen even turns per tile, which the 4x4 blur cancels exactly
          vec2 hi = floor(g / 2.), lo = mod(g, 2.);
          float spin = (4. * mod(2. * lo.x + 3. * lo.y, 4.) + mod(2. * hi.x + 3. * hi.y, 4.)) * .3927, occ = 0.;
          for (int i = 0; i < 18; i++) {
            float k = (float(i) + .5) / 18., a = spin + float(i) * 2.39996, R = mix(.004, .15, k * k);
            vec3 v = at(o + ivec2(round(vec2(cos(a) * proj[0][0], sin(a) * proj[1][1]) * .5 * R / -p.z / px))) - p;
            float d2 = dot(v, v);
            occ += max(0., dot(v, n) * inversesqrt(d2 + 1e-7) - .1) / (1. + d2 * 70.);
          }
          gl_FragColor = vec4(clamp(1. - occ / 18. * 2.1, 0., 1.));
        }`,
    }));
    this.quad = new Quad(new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, c: { value: null }, ao: { value: null }, tDepth: { value: null }, px: { value: new THREE.Vector2() }, tEyes: U.eyes }, depthTest: false, depthWrite: false,
      vertexShader: FS,
      fragmentShader: /* glsl */ `
        uniform sampler2D t, c, ao, tDepth; uniform vec2 px; varying vec2 u; ${EYES} ${SANE}
        float lin(float d){ return .36 / (12. - d * 11.97); }
        void main(){
          vec4 cab = texture2D(c, u);
          if (texture2D(tDepth, u).r >= .99999) { gl_FragColor = vec4(min(sane(mix(sane(texture2D(t, u).rgb), cab.rgb, cab.a)), vec3(60.)), 1.); return; }
          float z = lin(texture2D(tDepth, u).r), s = 0., w = 1e-4;
          vec2 cell = floor(u / px - .5) + .5;
          for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
            vec2 q = (cell + vec2(x, y) + 1.) * px;
            float k = 1. / (1e-3 + abs(lin(texture2D(tDepth, q).r) - z) / z);
            s += texture2D(ao, q).r * k; w += k;
          }
          float o = s / w;
          // light bouncing in corners keeps some warmth
          vec3 shade = pow(vec3(o), vec3(1.25, 1.32, 1.38)) * eyes().y;
          gl_FragColor = vec4(min(sane(mix(sane(texture2D(t, u).rgb), cab.rgb * shade, cab.a)), vec3(60.)), 1.);
        }`,
    }));
  }
  setSize(w, h) {
    this.ao.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
  }
  /** The cabin by itself, with the street behind its glass. */
  cabin(renderer, street) {
    const v = this.v;
    v.glass.tWorld.value = street.texture;
    renderer.setRenderTarget(v.cab);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.autoClear = false;
    renderer.render(v.cabin, v.cabinCamera);
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 1);
  }
  render(renderer, street, write) {
    const v = this.v, q = this.quad.material.uniforms, o = this.occ.material.uniforms;
    this.cabin(renderer, street);
    o.tDepth.value = q.tDepth.value = v.cab.depthTexture;
    o.inv.value.copy(v.cabinCamera.projectionMatrixInverse);
    o.proj.value.copy(v.cabinCamera.projectionMatrix);
    o.px.value.set(1 / v.cab.width, 1 / v.cab.height);
    renderer.setRenderTarget(this.ao);
    this.occ.render(renderer);
    q.t.value = street.texture;
    q.c.value = v.cab.texture;
    q.ao.value = this.ao.texture;
    q.px.value.set(1 / this.ao.width, 1 / this.ao.height);
    renderer.setRenderTarget(write);
    this.quad.render(renderer);
  }
}

/** Darkens corners and contacts in the street image, then lays Attic haze over the distance. */
class Air {
  constructor(csm, steps) {
    this.beams = steps ? new Beams(csm, steps) : null; // sunlight in the air
    this.ao = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.out = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.out.texture.generateMipmaps = false;
    const common = { tDepth: { value: null }, inv: { value: new THREE.Matrix4() }, proj: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, clip: U.clip, turn: U.turn };
    this.occ = new Quad(new THREE.ShaderMaterial({
      uniforms: common, depthTest: false, depthWrite: false, vertexShader: FS,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDepth; uniform mat4 proj; uniform vec2 px, clip; uniform float turn; varying vec2 u;
        float lin(float d){ return clip.x * clip.y / (clip.y - d * (clip.y - clip.x)); }
        vec3 at(ivec2 q){ q = clamp(q, ivec2(0), textureSize(tDepth, 0) - 1); float z = lin(texelFetch(tDepth, q, 0).r); vec2 c = ((vec2(q) + .5) * px * 2. - 1.) / vec2(proj[0][0], proj[1][1]); return vec3(c * z, -z); }
        void main(){
          ivec2 o = clamp(ivec2(gl_FragCoord.xy) * 2, ivec2(1), textureSize(tDepth, 0) - 2); // as in the cabin
          vec3 p = at(o);
          if (-p.z > 260. || -p.z < .355) { gl_FragColor = vec4(1., -p.z, 0., 1.); return; }
          vec3 r = at(o + ivec2(1, 0)) - p, l = p - at(o - ivec2(1, 0)), t = at(o + ivec2(0, 1)) - p, b = p - at(o - ivec2(0, 1));
          vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
          vec2 g = mod(floor(gl_FragCoord.xy), 4.), hi = floor(g / 2.), lo = mod(g, 2.);
          float spin = (4. * mod(2. * lo.x + 3. * lo.y, 4.) + mod(2. * hi.x + 3. * hi.y, 4.)) * .3927 + turn * 1.7, occ = 0.;
          p += n * (-p.z) * .0012;
          for (int i = 0; i < 10; i++) {
            float k = (float(i) + .5) / 10., a = spin + float(i) * 2.39996, R = mix(.05, 2.6, k * k);
            vec2 s = vec2(cos(a) * proj[0][0], sin(a) * proj[1][1]) * .5 * R / -p.z;
            s *= min(1., .16 / max(abs(s.x), abs(s.y)));
            vec3 v = at(o + ivec2(round(s / px))); if (-v.z < .355) continue; // the cabin's own mask, which shades no street
            v -= p; float d2 = dot(v, v);
            occ += max(0., dot(v, n) * inversesqrt(d2 + 1e-5) - .12) / (1. + d2 * .55);
          }
          gl_FragColor = vec4(mix(clamp(1. - occ / 10. * 2.3, 0., 1.), 1., smoothstep(160., 260., -p.z)), -p.z, 0., 1.);
        }`,
    }));
    this.mix = new Quad(new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, tBeams: { value: this.beams?.out.texture ?? null }, ao: { value: null }, tDepth: { value: null }, clip: U.clip, sunV: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, air: { value: new THREE.Color() }, thick: { value: 0 }, dusk: { value: 0 }, k: { value: new THREE.Vector2() }, upV: { value: new THREE.Vector3() }, light: { value: new THREE.Vector3(1, 0, 6) } },
      depthTest: false, depthWrite: false, vertexShader: FS,
      fragmentShader: /* glsl */ `
        uniform sampler2D t, ao, tDepth, tBeams; uniform vec2 clip, k; uniform vec3 sunV, sunCol, air, upV, light; uniform float thick, dusk; varying vec2 u; ${SANE}
        /** Eyes open to a shady corner and narrow to a sunny one within the same view: how much brighter this part looks. light: exposure, how strongly, level of the blurred picture. */
        float squint(){
          vec2 o = .5 * exp2(light.z) / vec2(textureSize(t, 0)); vec4 s = vec4(0.);
          for (int i = 0; i < 4; i++) { vec3 a = textureLod(t, u + o * vec2(i & 1, i >> 1) * 2. - o, light.z).rgb; if (!wild(a)) s += vec4(a, 1.); }
          return s.a < .5 ? 1. : pow(clamp(.24 / (dot(s.rgb / s.a, vec3(.212, .716, .072)) * light.x + 1e-4), .3, 9.), light.y);
        }
        float lin(float d){ return clip.x * clip.y / (clip.y - d * (clip.y - clip.x)); }
        ${steps ? /* glsl */ `float beams(float z){
          vec2 S = vec2(textureSize(tBeams, 0)), q = u * S - .5, f = fract(q); ivec2 o = ivec2(floor(q)), m = ivec2(S) - 1; float s = 0., w = 1e-5;
          for (int i = 0; i < 4; i++) { ivec2 a = ivec2(i & 1, i >> 1); vec2 b = texelFetch(tBeams, clamp(o + a, ivec2(0), m), 0).rg, h = mix(1. - f, f, vec2(a)); float e = (h.x * h.y + .01) / (.02 + abs(b.g - z) / z); s += b.r * e; w += e; }
          return s / w;
        }` : ''}
        void main(){
          vec3 c = sane(texture2D(t, u).rgb); float d = texture2D(tDepth, u).r, z = lin(d);
          // behind the cabin nothing was drawn; its smoothed edges let a little of that through, so the street is carried a pixel or two under the rim
          vec2 p = 1. / vec2(textureSize(t, 0)); int n = 0;
          for (int i = 0; i < 4; i++) if (lin(texture2D(tDepth, u + p * vec2(i < 2 ? i * 2 - 1 : 0, i < 2 ? 0 : i * 2 - 5)).r) < .355) n++;
          if (z < .355 && n == 4) { gl_FragColor = vec4(c, 0.); return; } // 0: nothing to see here
          if (n > 0) {
            vec2 g = vec2(0.);
            for (int i = 0; i < 8; i++) { float a = float(i) * .7854; vec2 q = vec2(cos(a), sin(a)); if (lin(texture2D(tDepth, u + p * 2. * q).r) > .355) g += q; }
            if (dot(g, g) > .1) { g = u + p * 2.5 * normalize(g); c = sane(textureLod(t, g, 0.).rgb); z = lin(texture2D(tDepth, g).r); }
            if (z < .355) { gl_FragColor = vec4(c, 0.); return; }
          }
          ivec2 o = ivec2(gl_FragCoord.xy) / 2 , m = textureSize(ao, 0) - 1; float s = 0., w = 1e-4;
          for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
            vec2 q = texelFetch(ao, clamp(o + ivec2(x, y) + 1, ivec2(0), m), 0).rg;
            float e = 1. / (2e-3 + abs(q.g - z) / z); s += q.r * e; w += e;
          }
          // sunlit and glowing surfaces keep more of their light
          float lum = dot(c, vec3(.3, .55, .15)), occ = mix(s / w, 1., .55 * smoothstep(.55, 1.8, lum));
          c *= pow(vec3(occ), vec3(1.2, 1.28, 1.34));
          vec3 v = normalize(vec3((u * 2. - 1.) * k, -1.));
          float toSun = max(dot(v, sunV), 0.), up = dot(v, upV), dist = z / -v.z;
          // when the sun goes down behind Aigaleo, Hymettus turns violet
          vec3 glow = air * mix(vec3(1.), vec3(.82, .68, 1.12), dusk * smoothstep(.35, -.5, dot(v, sunV))) + sunCol * (pow(toSun, 5.) * .16 + pow(toSun, 40.) * .22);
          AIR
          gl_FragColor = vec4(SQUINT * c, 1.);
        }`.replace('AIR', NEW ? /* glsl */ `
          // the air thins out upwards, and takes blue away before red; what it takes comes back as its own colour
          float rise = clamp(up * dist / 95., -1.5, 40.), low = abs(rise) < 1e-3 ? 1. : (1. - exp(-rise)) / rise;
          vec3 hazy = d >= 1. ? vec3(0.) : 1. - exp(-max(dist - 50., 0.) * thick * low * vec3(.88, 1., 1.2));
          c = mix(c, glow * mix(vec3(.96, .99, 1.05), vec3(1.), toSun), hazy);
          // light scattered in front of everything when you look towards a low sun
          c += sunCol * VEIL;` : /* glsl */ `
          float hazy = d >= 1. ? 0. : 1. - exp(-dist * thick * mix(1., .35, clamp(up * 4., 0., 1.)));
          c = mix(c, glow, hazy);
          c += sunCol * pow(toSun, 9.) * .035 * (1. - hazy);`).replace('VEIL', steps ? 'beams(z) * (pow(toSun, 7.) * .03 + pow(toSun, 2.) * .0035)' : 'pow(toSun, 9.) * .012 * (1. - hazy)').replace('SQUINT', NEW ? 'squint()' : '1.'),
    }));
  }
  setSize(w, h) {
    this.ao.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    this.beams?.setSize(w, h);
    this.out.setSize(w, h);
  }
  render(r, src, camera, sky) {
    const o = this.occ.material.uniforms, m = this.mix.material.uniforms;
    o.tDepth.value = m.tDepth.value = src.depthTexture;
    o.proj.value.copy(camera.projectionMatrix);
    o.px.value.set(1 / src.width, 1 / src.height);
    r.setRenderTarget(this.ao);
    this.occ.render(r);
    m.t.value = src.texture;
    m.ao.value = this.ao.texture;
    m.k.value.set(1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]);
    this.beams?.render(r, src.depthTexture, camera, m.k.value);
    m.sunV.value.copy(U.sun.value).transformDirection(camera.matrixWorldInverse);
    m.upV.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
    m.sunCol.value.copy(sky.uniforms.sunCol.value).multiplyScalar(sky.uniforms.glow.value);
    m.air.value.copy(sky.scene.fog.color);
    m.thick.value = sky.haze;
    m.dusk.value = sky.dusk.value;
    m.light.value.set(r.toneMappingExposure, 0.8 - 0.65 * U.night.value, Math.log2(src.width / 22));
    r.setRenderTarget(this.out);
    this.mix.render(r);
  }
}

// Edge-adaptive enlargement and contrast-adaptive sharpening, after AMD's FidelityFX Super Resolution 1 (MIT licence).
const ENLARGE = /* glsl */ `
  uniform sampler2D t; varying vec2 u;
  float lum(vec3 c){ return c.r * .5 + c.g + c.b * .5; }
  void edge(inout vec2 dir, inout float len, float w, float a, float b, float c, float d, float e){
    vec2 g = vec2(d - b, e - a), m = max(vec2(abs(d - c), abs(e - c)), vec2(abs(c - b), abs(c - a))), s = clamp(abs(g) / max(m, 1. / 65536.), 0., 1.);
    dir += g * w; len += dot(s, s) * w;
  }
  void tap(inout vec3 sum, inout float all, vec2 o, vec2 dir, vec2 len, float lob, float clp, vec3 c){
    vec2 v = vec2(dot(o, dir), dot(o, vec2(-dir.y, dir.x))) * len; float d = min(dot(v, v), clp), b = .4 * d - 1., a = lob * d - 1.;
    float w = (1.5625 * b * b - .5625) * a * a; sum += c * w; all += w;
  }
  void main(){
    ivec2 last = textureSize(t, 0) - 1; vec2 p = u * vec2(last + 1) - .5, f = fract(p); ivec2 q = ivec2(floor(p));
    #define T(x, y) texelFetch(t, clamp(q + ivec2(x, y), ivec2(0), last), 0).rgb
    vec3 B = T(0, -1), C = T(1, -1), E = T(-1, 0), F = T(0, 0), G = T(1, 0), H = T(2, 0), I = T(-1, 1), J = T(0, 1), K = T(1, 1), L = T(2, 1), N = T(0, 2), O = T(1, 2);
    float e = lum(E), ff = lum(F), g = lum(G), h = lum(H), i = lum(I), j = lum(J), k = lum(K), l = lum(L), len = 0.; vec2 dir = vec2(0.);
    edge(dir, len, (1. - f.x) * (1. - f.y), lum(B), e, ff, g, j);
    edge(dir, len, f.x * (1. - f.y), lum(C), ff, g, h, k);
    edge(dir, len, (1. - f.x) * f.y, ff, i, j, k, lum(N));
    edge(dir, len, f.x * f.y, g, j, k, l, lum(O));
    float d2 = dot(dir, dir); dir = d2 < 1. / 32768. ? vec2(1., 0.) : dir * inversesqrt(d2);
    len *= .5; len *= len;
    vec2 size = vec2(1. + (1. / max(abs(dir.x), abs(dir.y)) - 1.) * len, 1. - .5 * len);
    float lob = .5 - .29 * len, clp = 1. / lob, all = 0.; vec3 sum = vec3(0.);
    #define A(x, y, c) tap(sum, all, vec2(x, y) - f, dir, size, lob, clp, c)
    A(0., -1., B); A(1., -1., C); A(-1., 0., E); A(0., 0., F); A(1., 0., G); A(2., 0., H); A(-1., 1., I); A(0., 1., J); A(1., 1., K); A(2., 1., L); A(0., 2., N); A(1., 2., O);
    gl_FragColor = vec4(clamp(sum / all, min(min(F, G), min(J, K)), max(max(F, G), max(J, K))), 1.);
  }`;
const SHARPEN = /* glsl */ `
  uniform sampler2D t; uniform float k, lift; uniform vec2 film; varying vec2 u;
  /** Two throws of the dice, so that most specks are faint and few are strong. */
  float speck(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; return float(v.x >> 8u) / 16777216. + float(v.y >> 8u) / 16777216. - 1.; }
  void main(){
    ivec2 p = ivec2(gl_FragCoord.xy), last = textureSize(t, 0) - 1;
    #define S(x, y) texelFetch(t, clamp(p + ivec2(x, y), ivec2(0), last), 0).rgb
    vec3 e = S(0, 0), b = S(0, -1), d = S(-1, 0), f = S(1, 0), h = S(0, 1), lo = min(min(b, d), min(f, h)), hi = max(max(b, d), max(f, h));
    vec3 lobe = max(-min(lo, e) / (4. * hi + 1e-4), (1. - max(hi, e)) / (4. * lo - 4.0001));
    float w = clamp(max(lobe.r, max(lobe.g, lobe.b)), -.1875, 0.) * k;
    const vec3 L = vec3(.3, .6, .1); float mid = dot(e, L), four = dot(b + d + f + h, L) * .25; // a lone speck is noise, not detail
    w *= 1. - .6 * clamp(abs(four - mid) / max(dot(max(hi, e) - min(lo, e), L), 1e-4), 0., 1.);
    vec3 c = ((b + d + f + h) * w + e) / (4. * w + 1.);
    // film grain: in the darker half of the picture, gone in black and white
    if (film.x > 0.) { float l = dot(c, L); c += speck(uvec3(p, uint(film.y))) * film.x * sqrt(max(l, 0.)) * (1.15 - l); }
    gl_FragColor = vec4(c + lift * c * (1. - c), 1.); // a film gets a little more light in the shade: it has no eyes that open for it
  }`;

/** The driver's eyes: measure how bright the street looks, and the picture follows. All of it stays on the graphics card. Chrome on a Mac
    stopped at every number that was read back, until the card had done all it was given: one picture in six took three times as long. */
class Eyes {
  constructor(r) {
    const seek = (this.seek = !SMALL && PLATES); // whether to look for dots that are not a number. It is for us and not for the driver, came with the number plates, and may be what cost some phones their graphics (level.js). Such dots are left out of the light either way
    const type = r.extensions.has('EXT_color_buffer_float') ? THREE.FloatType : THREE.HalfFloatType, near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    [this.out, this.old] = [0, 1].map(() => new THREE.WebGLRenderTarget(seek ? 4 : 1, 1, { type, depthBuffer: false, ...near }));
    this.quad = pass({ t: { value: null }, tDepth: { value: null }, clip: U.clip, tEyes: U.eyes, night: U.night, dt: { value: 0 }, from: { value: new THREE.Vector3() }, tilt: { value: new THREE.Vector3() } }, /* glsl */ `uniform sampler2D t, tDepth; uniform float night, dt; uniform vec2 clip; uniform vec3 from, tilt; ${EYES} ${seek ? `${SANE} ${LIN}
      // which dot of the picture is not a number: 1 + x + 4096 y, in 4096ths of the picture, less than nothing if it is one without end, .5 if it was not found. From the smallest size down, or it would mean asking half a million
      float which(out ivec2 p){
        ivec2 s = textureSize(t, 6); p = ivec2(0);
        for (int y = 0; y < s.y; y++) for (int x = 0; x < s.x; x++) if (wild(texelFetch(t, ivec2(x, y), 6).rgb)) p = ivec2(x, y);
        for (int l = 5; l >= 0; l--) {
          ivec2 a = p * 2, most = textureSize(t, l) - 1; p = min(a, most);
          for (int k = 0; k < 9; k++) { ivec2 b = min(a + ivec2(k % 3, k / 3), most); if (wild(texelFetch(t, b, l).rgb)) p = b; }
        }
        vec3 c = texelFetch(t, p, 0).rgb; uvec3 bits = floatBitsToUint(c) & 0x7fffffffu; ivec2 q = ivec2((vec2(p) + .5) / vec2(textureSize(t, 0)) * 4096.); float n = float(q.x + q.y * 4096) + 1.;
        return !wild(c) ? .5 : max(bits.r, max(bits.g, bits.b)) > 0x7f800000u ? n : -n;
      }
      // how large the broken patch is, as shares of the picture, how many metres away, and twice what it belongs to plus how much of that patch is broken.
      // 1: what covers the street, or only its colour is broken, 2: something see-through whose cover is no number, 3: a light
      vec4 broken(ivec2 p){
        ivec2 s = textureSize(t, 3), a = s, b = ivec2(-1); int n = 0;
        for (int y = 0; y < s.y; y++) for (int x = 0; x < s.x; x++) if (wild(texelFetch(t, ivec2(x, y), 3).rgb)) { a = min(a, ivec2(x, y)); b = max(b, ivec2(x, y)); n++; }
        ivec2 d = max(b - a + 1, 0); float c = texelFetch(t, p, 0).a;
        return vec4(vec2(d) / vec2(s), lin(texelFetch(tDepth, p, 0).r), (wild(vec3(c)) ? 4. : c == 1. ? 2. : 6.) + float(n) / float(max(d.x * d.y, 1)));
      }` : ''}
      void main(){
        float s = 0., w = 0.; bool odd = false;
        for (int y = 0; y < 5; y++) for (int x = 0; x < 9; x++) {
          vec2 q = (vec2(x, y) + .5) / vec2(9., 5.); float k = 1.2 - length(q - vec2(.5, .45)), l = dot(textureLod(t, q, 6.).rgb, vec3(.2126, .7152, .0722));
          if ((floatBitsToUint(l) & 0x7f800000u) == 0x7f800000u) { odd = true; continue; } // not a number
          s += k * log(clamp(l, .002, 1.6)); w += k;
        }
        ${seek ? `if (gl_FragCoord.x > 1.) { // the other dots of this picture: where the first such one was, from where it was seen, and what it belongs to
          int k = int(gl_FragCoord.x); gl_FragColor = texelFetch(tEyes, ivec2(k, 0), 0); ivec2 p;
          if (odd && gl_FragColor.w == 0.) { float n = which(p); gl_FragColor = k == 1 ? vec4(from, n) : k == 2 ? broken(p) : vec4(tilt, 1.); }
          else if (odd && k == 3) gl_FragColor.w += 1.; // in how many pictures
          return;
        }` : ''}
        vec2 old = eyes(); if (w == 0.) { gl_FragColor = vec4(old, 1., 1.); return; }
        // half: such a dot was there at some time since the page was opened, because nobody asks at every picture
        float seen = odd || texelFetch(tEyes, ivec2(0), 0).z > .4 ? .5 : 0.;
        float dark = pow(.25 / exp(s / w), .8), want = clamp(dark, .8, mix(1.5, 1.6, night)); // the rest is done corner by corner, see squint
        // they open slowly to the dark and close quickly against the light
        float street = old.x * pow(want / old.x, min(1., dt * (want < old.x ? 3. : 1.6)));
        // in a dark street the cabin is what stays readable
        gl_FragColor = vec4(street, mix(old.y, clamp(sqrt(dark / want), 1., mix(1.35, 1., night)), min(1., dt * 3.)), seen, 1.);
      }`);
    Object.assign(this, { open: 1, sky: 1, n: 0, next: 0, exact: type === THREE.FloatType, buf: type === THREE.FloatType ? new Float32Array(16) : new Uint16Array(16) });
  }
  look(r, src, camera, dt, hour) {
    const at = camera.position, e = camera.matrixWorld.elements;
    [this.out, this.old] = [this.old, this.out];
    this.quad.u.t.value = src.texture;
    this.quad.u.tDepth.value = src.depthTexture;
    this.quad.u.dt.value = dt;
    this.quad.u.from.value.set(at.x, at.z, Math.atan2(-e[10], -e[8]));
    this.quad.u.tilt.value.set(Math.asin(-e[9]), Math.asin(e[1]), hour);
    this.quad.draw(r, this.out); // reads the old one, which U.eyes still holds
    U.eyes.value = this.out.texture;
    // how much of the sky is over the car: for the light in the cabin
    if (this.n++ % 6 === 0) this.sky = ambient.open(at.x, at.y, at.z);
    this.open += (this.sky - this.open) * Math.min(1, dt * 3);
  }
  /** One dot of the picture that is not a number spreads, and all stays black, or a part of it flashes. Asking holds the card up, so it is done while the car stands, and not often. */
  check(r, now) {
    if (!this.seek || now < this.next) return;
    this.next = now + 3e4;
    r.readRenderTargetPixelsAsync(this.out, 0, 0, 4, 1, this.buf).then((b) => {
      const all = b?.[2] === 1 || b?.[2] === 0x3c00; // nothing comes back if nothing was drawn yet
      if (!(b?.[2] > 0) || this.told === all) return;
      this.told = all;
      const n = Math.abs(b[7]) - 1, round = (k, f) => Math.round(b[k] * f) / f;
      this.onOdd?.(all, this.exact && n >= 0 ? {
        x: round(4, 10), z: round(5, 10), to: round(6, 1e3), tilt: [round(12, 1e3), round(13, 1e3)], hour: round(14, 10),
        dot: [n % 4096, Math.floor(n / 4096)].map((v) => Math.round(v / 4.096) / 1000), wide: [round(8, 1e3), round(9, 1e3)], far: round(10, 10), endless: b[7] < 0,
        of: ['cover', 'clear', 'light'][Math.floor(b[11] / 2) - 1], full: Math.round((b[11] % 2) * 100) / 100, times: b[15],
      } : null);
    }, () => {});
  }
}

const VP = new THREE.Matrix4();

/** How finely the street was drawn when it last ran smoothly here; a first visit starts a little below full and climbs. */
const SCALE = 'tarifas-scale';
function keptScale() {
  if (chosen) return 1; // all that belongs to the level
  try {
    const k = +localStorage.getItem(SCALE);
    if (k >= 0.5 && k <= 2) return TRIAL ? Math.min(k, 1) : k; // the level before had fewer to begin with
  } catch {} // storage may be switched off
  return innerWidth * innerHeight * Math.min(devicePixelRatio, 1.5) ** 2 > 3.4e6 ? 0.85 : 1;
}
function keepScale(k) {
  try {
    localStorage.setItem(SCALE, k.toFixed(3));
  } catch {}
}

export class View {
  constructor(renderer, scene, camera, q, csm) {
    if (!NEW) q = { ...q, fine: 0, blur: 0, round: 0, contact: 0, beams: 0 };
    Object.assign(this, { renderer, scene, camera, q, csm });
    this.air = new Air(csm, q.beams);
    if (NEW) this.eyes = new Eyes(renderer);
    this.pair = [];
    const [W, H] = q.mirror || [768, 232];
    // As many samples as the street and the cab themselves, wherever that is to be had: Apple's cards finish every shader once more for each number of samples it is drawn with, which takes an
    // iPhone a third of a second. Until 25 Dec 2026 the seats in the mirror had four and the cab two, so four large shaders were made twice before the start
    this.rear = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: Math.min(2, q.msaa) });
    this.rearCab = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: q.msaa }); // seats and passenger, for the inside mirror only
    this.rearCam = new THREE.PerspectiveCamera(17, 768 / 232, 0.05, SMALL ? 240 : 420);
    this.rearCabCam = this.rearCam.clone();
    if (q.fine) (this.motion = new Motion()), (this.rebuild = new Rebuild());
    if (q.blur) this.blur = new Blur();
    if (q.round) this.round = new Round(scene);
    this.compose = new Compose(this);
    this.whole = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }); // street and cabin
    this.glow = new Glow(q.fine ? 6 : 5);
    // every value the screen will show, at the size the street was drawn
    this.flat = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.big = this.flat.clone();
    this.grade = new Quad(new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, tGlow: { value: this.glow.out.texture }, glow: { value: new THREE.Vector2(this.glow.share, 0.055) }, toneMappingExposure: { value: 1 }, tEyes: U.eyes }, depthTest: false, depthWrite: false, vertexShader: FS,
      fragmentShader: /* glsl */ `
        #include <tonemapping_pars_fragment>
        uniform sampler2D t, tGlow; uniform vec2 glow; varying vec2 u; ${EYES}
        void main(){
          // glow, film response, screen colours, then the grade, all in one go
          vec3 c = mix(texelFetch(t, ivec2(gl_FragCoord.xy), 0).rgb, textureLod(tGlow, u, 0.).rgb * glow.x, glow.y);
          c = sRGBTransferOETF(vec4(AgXToneMapping(c * eyes().x), 1.)).rgb;
          float l = dot(c, vec3(.2126, .7152, .0722));
          c = max(mix(vec3(l), c, 1.15), 0.);
          c = ${NEW ? 'pow(mix(c, c * c * (3. - 2. * c), .82), vec3(1.07))' : 'mix(c, c * c * (3. - 2. * c), .62)'};
          // shade leans blue, light leans gold
          float m = dot(c, vec3(.2126, .7152, .0722));
          c *= mix(vec3(.985, 1., 1.02), vec3(1.03, 1.003, .95), smoothstep(.12, .75, m));
          vec2 d = u - .5;
          c *= 1. - dot(d, d) * .3;
          gl_FragColor = vec4(c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255., 1.);
        }`,
    }));
    this.enlarge = new Quad(new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false, vertexShader: FS, fragmentShader: ENLARGE }));
    this.sharpen = new Quad(new THREE.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: 0.8 }, lift: { value: 0 }, film: { value: new THREE.Vector2(q.fine ? 0.03 : 0, 0) } }, depthTest: false, depthWrite: false, vertexShader: FS, fragmentShader: SHARPEN }), true);
    this.frame = 0;
    // The commands go to the graphics card in pieces, as soon as each part of the picture is described. Firefox shows a picture
    // only once the card has finished it, so a card that waits for the last command before it starts makes the game stutter.
    const gl = renderer.getContext(), shadows = renderer.shadowMap.render;
    // Only the big parts: every piece costs something, and a Mac takes no more than 64 of them at a time before it makes Chrome wait.
    this.send = () => gl.flush();
    renderer.shadowMap.render = (lights, ...more) => {
      shadows.call(renderer.shadowMap, lights, ...more);
      if (lights.length) this.send(); // a scene, and not a step over the whole picture
    };
    const level = (why, change) => () => {
      const to = change();
      if (to) this.onLevel?.(to, why);
    };
    this.pace = new Pace(q, keptScale(), { rescale: () => this.resize(), keep: keepScale, lower: level('slow', () => lower()), higher: level('spare', higher), settle: level('fits', settle), thin: () => this.thin(), warn: () => this.onSlow?.() }, TRIAL);
    if (chosen) this.pace.hold(true);
    this.timer = SMALL ? null : new Timer(gl); // phones have enough to do
    this.resize();
  }

  /** film: the size of its pictures, or nothing for the size of the page (src/clip). fine: how finely the street in them is drawn, 1 is every pixel, or as many as there is memory for. */
  shoot(film, fine = 1) {
    this.film = film && [...film, fine];
    this.sharpen.material.uniforms.lift.value = film ? 0.28 : 0;
    this.resize();
  }
  /** Nobody sees the picture and something else needs the memory: all that it is made in goes, up to a dot, and is there again before the next one. */
  rest(on) {
    if (on === !!this.rests) return;
    this.rests = on;
    if (on) this.renderer.setPixelRatio(1), this.renderer.setSize(8, 8, false), this.targets(8, 8, 8, 8);
    else this.resize();
  }
  resize() {
    if (this.rests) return; // a keyboard has come up: rest() sees to it afterwards
    // the canvas has every pixel of the screen; the street may be drawn smaller and enlarged at the end
    const { film } = this, [w, h, scale = this.scale] = film ?? [innerWidth, innerHeight], upTo = (n) => Math.sqrt((n || Infinity) / (w * h)), full = film ? 1 : Math.min(devicePixelRatio, 2, upTo(this.q.screen));
    const base = Math.min(full, upTo(this.q.most), film ? 1 : Math.max(this.q.pixelRatio, Math.sqrt((this.q.pixels || 0) / (w * h))));
    if (!film) this.pace.upTo(this.q.sharp ? Math.min(full, upTo(this.q.sharp)) / base : 1);
    const pr = film ? Math.min(base, scale) : base * scale, sharp = scale > 1;
    const out = scale < 0.79 && !film ? Math.min(full, pr * 1.3) : full; // a slow card is spared the last enlargement as well
    this.renderer.setPixelRatio(out);
    this.renderer.setSize(w, h, false);
    // the more it is enlarged, the less, or edges break into dashes; edges put together from many pictures hold
    this.sharpen.material.uniforms.k.value = this.rebuild ? 1 : THREE.MathUtils.clamp(1.15 - 0.4 * out / pr, 0.35, 0.7);
    // Above what the level says the street itself has no more pixels than there: it is put together finer. Down to the last of them, as the canvas is counted, or it is enlarged for nothing.
    const W = Math.floor(w * pr + 1e-6), H = Math.floor(h * pr + 1e-6), fine = (this.fine = this.q.fine ? Math.min(Math.max(0.96, this.q.fine), this.q.fine / scale ** (sharp ? 1 : 0.6)) : 1), w2 = Math.round(W * fine), h2 = Math.round(H * fine);
    this.targets(W, H, w2, h2, scale > 1.2 ? Math.min(2, this.q.msaa) : this.q.msaa); // finer pixels, half as many samples in each: about as many in all
    for (const cam of [this.camera, this.cabinCamera]) {
      if (!cam) continue;
      cam.aspect = w / h;
      cam.fov = angle(cam.aspect);
      cam.updateProjectionMatrix();
    }
  }
  /** What a picture is made in: W by H, and the street in it w2 by h2. samples: of the cab.
      Made afresh each time: resizing a target that owns a depth texture leaves it broken. */
  targets(W, H, w2, h2, samples = this.q.msaa) {
    const target = (mips, W, H, samples) => {
      const t = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) });
      if (mips) (t.texture.generateMipmaps = true), (t.texture.minFilter = THREE.LinearMipmapLinearFilter);
      return t;
    };
    for (const t of [...this.pair, this.cab]) t?.depthTexture.dispose(), t?.dispose();
    this.pair = [0, 1].map(() => target(true, w2, h2, this.rebuild ? 0 : this.q.msaa));
    this.current = this.pair[0];
    this.cab = target(false, W, H, samples);
    this.air.setSize(w2, h2);
    this.motion?.setSize(w2, h2);
    this.rebuild?.setSize(W, H, w2);
    this.blur?.setSize(W, H);
    this.compose.setSize(W, H);
    this.whole.setSize(W, H);
    this.glow.setSize(W, H);
    this.flat.setSize(W, H);
    this.exact = W === this.renderer.domElement.width && H === this.renderer.domElement.height;
    this.big.setSize(...(this.exact ? [1, 1] : [this.renderer.domElement.width, this.renderer.domElement.height]));
  }

  /** The machine cannot follow: whatever is only nice to have goes, and main.js sees to what stands in the street. */
  thin() {
    this.spare = true;
    this.blur?.dispose(); // its pictures are for nobody now
    this.blur = null;
    this.q.contact = 0;
    this.onThin?.();
  }
  /** How finely the street is drawn, times what the level says: see picture/pace.js. */
  get scale() {
    return this.pace.scale;
  }
  /** Whether this turn of the screen gets a picture. */
  due(now) {
    return this.pace.due(now);
  }
  /** ms: since the last one, page: how many of them our own code takes, drives: they are at the wheel. */
  adapt(ms, page, drives) {
    if (this.timer) (this.timer.on = true), this.timer.read();
    if (document.hidden) this.pace.forget();
    else this.pace.adapt(ms, page, drives, this.timer?.ms.dots);
  }

  /** whole: false leaves out all that is worked out on the finished picture (warm.js): what there is to draw has been drawn once, and that is enough there. */
  render(dt, hooks, whole = true) {
    const r = this.renderer;
    this.frame++;
    const timer = whole && !this.film && this.timer?.on && this.timer;
    if (timer) timer.from('all');
    hooks.before?.(this.camera, this.rearCam);
    if (NEW) roads.draw(r, this.camera.position.x, this.camera.position.z);
    // the mirror, the wider rings of shadow and the cabin's own take turns, so that every picture costs about the same
    // spare: for a machine that cannot follow, half as often, and never two of them in the same picture
    // a mirror as large as that of the highest level is seen to move in jerks, and gets every second picture instead of every third. And on the lowest level everything comes half as often again
    const { spare } = this, long = spare && this.q.rarely === 2, turn = this.frame % (long ? 12 : 6), first = this.frame < 7, often = this.q.keen && !spare;
    this.csm.lights.forEach((l, i) => {
      l.shadow.autoUpdate = false;
      l.shadow.needsUpdate = first || (long ? (i === 0 ? turn % 4 === 0 : turn === (i === 1 ? 2 : 6)) : i === 0 ? !spare || turn % 2 === 0 : i === 1 ? turn % (spare ? 6 : 3) === 1 : turn === 5);
    });
    this.cabinSun ??= this.cabin?.children.find((o) => o.isDirectionalLight);
    if (this.cabinSun) {
      this.cabinSun.shadow.autoUpdate = false;
      this.cabinSun.shadow.needsUpdate = first || (long ? turn === 10 : turn % (spare ? 6 : 3) === (spare ? 5 : 2));
    }
    const mirror = this.cabin && (spare ? turn === 3 : turn % (often ? 2 : 3) === 0), side = this.round && (first || (often ? turn === 1 || turn === 3 : turn === 2 || (turn === 4 && !spare)));
    if (mirror || side) {
      // other eyes than the driver's: no new shadows, and nothing to look up in the last picture
      const auto = r.shadowMap.autoUpdate, keep = U.prevColor.value, reach = U.reach.value;
      r.shadowMap.autoUpdate = false;
      U.reach.value = 0;
      U.prevColor.value = this.black ??= new THREE.DataTexture(new Uint8Array(4), 1, 1);
      if (!this.black.version) this.black.needsUpdate = true;
      if (side) this.round.render(r, this.camera.position);
      if (mirror) {
        r.setRenderTarget(this.rear);
        r.clear();
        hooks.beforeRear?.();
        r.render(this.scene, this.rearCam);
        r.setRenderTarget(this.rearCab);
        r.setClearColor(0x000000, 0);
        r.render(this.cabin, this.rearCabCam);
        r.setClearColor(0x000000, 1);
        hooks.afterRear?.();
      }
      U.prevColor.value = keep;
      U.reach.value = reach;
      r.shadowMap.autoUpdate = auto;
    }
    this.hole ??= new Hole(this);
    this.hole.update(this);
    const prev = this.current;
    this.current = prev === this.pair[0] ? this.pair[1] : this.pair[0];
    U.prevColor.value = prev.texture;
    U.prevDepth.value = prev.depthTexture;
    r.setRenderTarget(this.current);
    const still = VP.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse), grain = this.rebuild ? 5.588238 * (this.frame % 64) : 0;
    this.rebuild?.shake(this.camera, this.current.width, this.current.height);
    U.turn.value = grain;
    if (this.rebuild) U.fine.value.set(this.fine, Math.log2(this.fine) - 1);
    U.reach.value = this.q.contact && this.frame > 2 ? 1 : 0;
    r.render(this.scene, this.camera);
    U.fine.value.set(1, 0);
    if (!whole) {
      this.rebuild?.still(this.camera);
      U.turn.value = 0;
      return this.compose.cabin(r, this.current);
    }
    if (timer) timer.from('dots');
    this.motion?.render(r, this.current, this.camera, still);
    this.rebuild?.still(this.camera);
    this.send();
    this.air.render(r, this.current, this.camera, this.sky);
    U.turn.value = 0;
    let street = this.air.out;
    if (this.rebuild) street = this.rebuild.render(r, street, this.motion.out);
    if (this.blur) street = this.blur.render(r, street, this.motion.out, dt, grain);
    U.prevVP.value.copy(still);
    this.eyes?.look(r, this.current, this.camera, dt, this.sky.hour);
    if (timer) timer.to('dots');
    this.send();
    this.compose.render(r, street, this.whole);
    this.glow.render(r, this.whole);
    const show = (quad, from, to) => ((quad.material.uniforms.t.value = from.texture), r.setRenderTarget(to), quad.render(r));
    this.grade.material.uniforms.toneMappingExposure.value = r.toneMappingExposure;
    show(this.grade, this.whole, this.flat);
    if (!this.exact) show(this.enlarge, this.flat, this.big);
    this.sharpen.material.uniforms.film.value.y = this.frame % 1024;
    show(this.sharpen, this.exact ? this.flat : this.big, null);
    if (timer) timer.to('all');
  }
}
