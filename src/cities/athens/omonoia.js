// The fountain of Omonoia as it is since 2020: a plume in the middle, clusters of jets round it, arcs from the rim, and coloured light at night.
import * as THREE from 'three';
import { STONE } from '../../world/grain.js';
import { U, white } from '../../world/materials.js';

const X = -590.2, Z = -951.7, R = 20.6;
const LIGHT = /* glsl */ `uniform float uTime, uDay, uNight;
  vec3 wet(float up){ return vec3(.95, .98, 1.) * (.9 * uDay + .04) + mix(vec3(.62, .12, 1.5), vec3(.1, .5, 1.5), .5 + .5 * sin(uTime * .09)) * (1.5 - up) * uNight; }`;

export function dressOmonoia(scene, city, mats) {
  const at = new THREE.Group(), uniforms = { uTime: U.time, uDay: U.day, uNight: U.night };
  at.position.set(X, Math.max(city.H(X, Z), ...[0, 1.57, 3.14, 4.71].map((a) => city.H(X + Math.cos(a) * R, Z + Math.sin(a) * R))) + 0.14, Z);
  const rim = new THREE.Mesh(white(new THREE.LatheGeometry([[R - 0.5, -0.6], [R - 0.5, 0.22], [R + 0.1, 0.22], [R + 0.1, -0.6]].map((p) => new THREE.Vector2(...p)), 96)), mats.solid('smooth', { color: 0xd9d4c8, roughness: 0.7 }, [STONE, 0.7, 0.2, 0.35]));
  const water = new THREE.Mesh(white(new THREE.CircleGeometry(R - 0.45, 64).rotateX(-Math.PI / 2).translate(0, 0.1, 0)), mats.solid('basin', { color: 0x3b6468, roughness: 0.16, metalness: 0.05 }));
  rim.receiveShadow = water.receiveShadow = true;

  // plume and clusters: puffs of spray
  const N = 3400, a = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) a.set([i % 5 < 2 ? 0 : 1, (Math.floor(Math.random() * 12) / 12) * 6.2832, Math.random(), Math.random()], i * 4);
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)).setAttribute('a', new THREE.BufferAttribute(a, 4));
  const spray = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    vertexShader: /* glsl */ `attribute vec4 a; uniform float uTime; varying float vA, vY;
      void main(){
        vec2 o = fract(vec2(a.w * 37., a.w * 113.)) - .5; float mid = 1. - a.x, t = fract(a.z + uTime * mix(.46, .31, mid));
        float up = mix(6.4 * (.6 + .4 * a.w) * (.8 + .2 * sin(uTime * .5 + a.y * 2.)), 13.5 * (.72 + .28 * a.w) * (.86 + .14 * sin(uTime * .35)), mid);
        vec3 p = vec3(cos(a.y), 0., sin(a.y)) * 9.5 * a.x; p.xz += o * (.25 + mix(1.1, 2.3, mid) * t); p.y = .1 + up * 4. * t * (1. - t);
        vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; vY = p.y / 13.;
        gl_PointSize = clamp(projectionMatrix[1][1] * 190. * (.35 + .9 * t) / -v.z, 1.5, 90.); vA = smoothstep(1., .6, t) * mix(.34, .12, t);
      }`,
    fragmentShader: LIGHT + /* glsl */ ` varying float vA, vY;
      void main(){ gl_FragColor = vec4(wet(vY), vA * smoothstep(.5, .05, length(gl_PointCoord - .5))); }`,
  }));
  // arcs from the rim: threads of water with beads running along them
  const JETS = 96, STEPS = 14, line = [];
  for (let j = 0; j < JETS; j++) for (let k = 0; k < STEPS; k++) for (const t of [k / STEPS, (k + 1) / STEPS]) line.push((j / JETS) * 6.2832, t, (j * 0.618) % 1);
  const arcs = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(line, 3)), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    vertexShader: /* glsl */ `varying vec3 vT;
      void main(){ float t = position.y, r = 19.6 - 8.5 * t; vT = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(cos(position.x) * r, .1 + 18. * t * (1. - t), sin(position.x) * r, 1.); }`,
    fragmentShader: LIGHT + /* glsl */ ` varying vec3 vT;
      void main(){ gl_FragColor = vec4(wet(.3), (.34 + .3 * sin(vT.y * 40. - uTime * 14. + vT.z * 6.28)) * smoothstep(1., .8, vT.y)); }`,
  }));
  g.boundingSphere = arcs.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 5, 0), R + 2);
  at.add(rim, water, spray, arcs);
  scene.add(at);
  return [X, at.position.y, Z, 7, 2.6, 1.2, 5.4]; // its light on the square at night
}
