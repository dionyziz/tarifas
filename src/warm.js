// Gets the graphics card ready while the menu is up. Left to the first picture, shaders would freeze the page for
// many seconds on a first visit, and again whenever something new comes into sight.
// And everything goes to the card in small lots, each finished before the next. The first full picture used to bring
// every shape of the city at once, sixty megabytes, and a third of the iPads took their graphics back within a second of it.
import * as THREE from 'three';
import { APPLE, SMALL } from './level.js';
import { breathe } from './breathe.js';
import { called, longest } from './made.js';
import { quads } from './picture/quad.js';

const DRAWN = (o) => o.isMesh || o.isPoints || o.isLine || o.isSprite;
const breath = (ms) => new Promise((go) => setTimeout(go, ms));
const LOT = SMALL ? 5e6 : 24e6; // bytes
const LONG = 60e3; // ms for all the shaders
export const steps = { n: 0, deaf: 0, share: 0, asked() {} }; // asked: called whenever shaders have been asked for. n goes up as long as it gets on. share: how much of the warming up is behind us, 0 to 1. deaf: how many times running the card has not answered

/** Until the card has done all it was told, or two seconds. Some never say so: after three times we do not ask again, or hundreds of lots would take many minutes. */
export async function done(gl) {
  if (steps.deaf >= 3) return void (steps.n++, await breath(30));
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  let said = !mark;
  for (const end = performance.now() + 2000; !said && performance.now() < end; ) {
    await breath(4);
    said = gl.isContextLost() || gl.clientWaitSync(mark, 0, 0) !== gl.TIMEOUT_EXPIRED;
  }
  steps.deaf = said ? 0 : steps.deaf + 1;
  gl.deleteSync(mark);
  steps.n++;
}

const wears = (o) => [o.material].flat();
/** How soon it is needed: 2 for the first picture, 1 for what moves about, and less for what a list names, from its first name on. A list that is `strict` means those alone: see SLOWLY. */
const rank = (m, behind) => { const i = behind.indexOf(m.customProgramCacheKey()); return i >= 0 ? i - behind.length : m.userData.moves && !behind.strict ? 1 : 2; };
const known = new WeakSet();
/** Has the card make the shaders for all that is in a scene by now, and waits for nothing: that takes many seconds, and it does it by itself while the map is still on its way.
    What they depend on has to be there, or they are made twice: every light, and the reflections.
    later: the start does not wait for these, by name, nor for what moves about or is not shown yet, so they are not asked for either. The card makes them in the order in which they come. */
export async function ahead(renderer, target, scene, camera, later) {
  const all = [];
  if (later) scene[later.strict ? 'traverse' : 'traverseVisible']((o) => DRAWN(o) && !known.has(o) && !wears(o).every((m) => rank(m, later) < 2) && all.push(o));
  else scene.traverse((o) => DRAWN(o) && !known.has(o) && all.push(o));
  for (const o of all) known.add(o);
  for (let i = 0; i < all.length; i += 6) {
    const some = all.slice(i, i + 6), list = { traverse: (f) => some.forEach(f), traverseVisible() {} };
    renderer.setRenderTarget(target);
    renderer.compile(list, camera, scene);
    renderer.setRenderTarget(null);
    steps.asked();
    await breathe();
  }
}

/** The same for what no scene has yet, at the very start, when the card has nothing else to do: all that is worked out on the finished picture, and first of all these materials of the street, whose things
    come last of all. They are the largest shaders there are, and left to the end everybody waits for them alone. None of them tells its things apart by their shape, so any triangle will do. */
export async function foremost(renderer, target, scene, camera, materials) {
  const shape = new THREE.BufferGeometry();
  for (const n of ['position', 'normal']) shape.setAttribute(n, new THREE.BufferAttribute(new Float32Array(9), 3));
  for (const [to, all, lights] of [[target, materials.map((m) => new THREE.Mesh(shape, m)), scene], ...[false, true].map((screen) => [screen ? null : target, quads.filter((q) => !!q.userData.screen === screen)])])
    for (const o of all) {
      const list = { traverse: (f) => f(o), traverseVisible() {} };
      renderer.setRenderTarget(to);
      renderer.compile(list, camera, lights ?? list);
      renderer.setRenderTarget(null);
      steps.asked();
      await breathe();
    }
  await taken(renderer.getContext());
}

/** Whether it is within a camera's view. How large it is gets worked out for that, and is forgotten again: it may still grow. */
function within(sight, o) {
  if (!o.frustumCulled || o.isSprite) return true;
  const { boundingSphere } = o, seen = sight.intersectsObject(o);
  if (boundingSphere === null) o.boundingSphere = null;
  return seen;
}
/** By name, what the first picture hardly shows, first of all what one would miss first. Paint on the road, what lies about there, shop signs and the walls of the metro are one or two dots in a thousand of it on a
    phone, and took a fifth of the time for all the shaders. The rest stands behind the houses of Syntagma, where everybody starts, except for the panes in the cab, over the dials and on the cup of coffee.
    To see what belongs here, leave one after the other out of the first picture: none of the others changes a thousandth of it. */
export const BEHIND = ['paint', 'thin', 'sign', 'built', 'terrain-near', 'terrain', 'skyline', 'cab-pane', ...(globalThis.innerHeight > globalThis.innerWidth ? ['solid'] : [])]; // the fountain is to the right of what an upright phone shows
/** And what is out of sight there, for ahead(): nobody stands in the camera's place yet to look. One of them that is in sight after all is asked for when the wait begins. */
export const AWAY = ['people', 'evzone', 'pigeon'];
/** The same where the browser does not say when a shader is ready (Android, Firefox): the picture stops for each one that is made later, so it is made while the cab stands, and that can take a minute.
    Until then only what these name is missing, and nobody drives into any of it: cars and people are there from the start, in sight or not. */
export const SLOWLY = Object.assign([...BEHIND, 'evzone', 'pigeon'], { strict: true });
/** The materials that the first picture can do without: they stand behind something, move about or are not in sight. In that order, because the first are missed most once the cab drives off. */
export function spare(worlds, behind = []) {
  const named = (m) => rank(m, behind) < 0;
  const must = new Set(), others = new Set(), sight = new THREE.Frustum(), to = new THREE.Matrix4();
  for (const [, scene, camera] of worlds) {
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    sight.setFromProjectionMatrix(to.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    scene.traverseVisible((o) => DRAWN(o) && o.count !== 0 && o.layers.test(camera.layers) && within(sight, o) && wears(o).forEach((m) => rank(m, behind) > 1 && must.add(m)));
    scene.traverse((o) => DRAWN(o) && wears(o).forEach((m) => m.visible && others.add(m)));
  }
  return [...others].filter((m) => (behind.strict ? named(m) : !must.has(m))).sort((a, b) => rank(a, behind) - rank(b, behind));
}

/** worlds: [target, scene, camera] each; draw(whole) makes a picture, mirrors and shadows included: with all that is worked out on the finished one, or without.
    late(): the card has not said that the shaders are done. next(what): that is what comes now. photos: when the last pictures have arrived.
    few: only what the first picture needs, and it names what stands behind something there. The rest stays hidden, and the function that comes back brings it, a little at a time. */
export async function warmUp(renderer, worlds, draw, late, next = () => {}, photos, few) {
  const hidden = new Set(few ? spare(worlds, few) : []), here = (o) => DRAWN(o) && !wears(o).every((m) => hidden.has(m));
  for (const m of hidden) m.visible = false;
  /** The city goes on arriving, and each square of it brings shop signs of its own. */
  const more = () => few && worlds.forEach(([, scene]) => scene.traverse((o) => DRAWN(o) && wears(o).forEach((m) => m.visible && rank(m, few) < 0 && (hidden.add(m), (m.visible = false)))));
  const end = breath(LONG).then(() => true); // it may never say so. Then we draw all the same: at worst the page stands still until they are
  const lots = [[worlds[0][0], quads.filter((q) => !q.userData.screen), worlds[0][2]], [null, quads.filter((q) => q.userData.screen), worlds[0][2]]];
  for (const [target, scene, camera] of worlds) {
    const all = [];
    scene.traverse((o) => here(o) && all.push(o));
    lots.push([target, all, camera, scene]);
  }
  const every = lots.reduce((n, [, all]) => n + all.length, 0);
  let asked = 0;
  for (const [target, all, camera, scene] of lots) {
    const waits = [];
    // side by side, away from the page. Only to ask for them takes a second: so not for everything at once
    for (let i = 0; i < all.length; i += 12) {
      const some = all.slice(i, i + 12), list = { traverse: (f) => some.forEach(f), traverseVisible() {} };
      renderer.setRenderTarget(target);
      waits.push(renderer.compileAsync(list, camera, scene ?? list));
      renderer.setRenderTarget(null);
      steps.asked();
      await breathe();
    }
    if (await Promise.race([Promise.all(waits), end]) === true) late?.();
    // what each of them is made of is asked for one by one, or the first picture does it for all of them
    for (const m of new Set(all.flatMap((o) => o.material))) {
      const p = renderer.properties.get(m).currentProgram;
      if (p?.isReady()) p.getUniforms(), p.getAttributes();
      await breathe();
    }
    steps.n++;
    steps.share = (0.5 * (asked += all.length)) / every;
  }
  next('textures');
  await photos;
  more();
  // pictures by themselves: they would come with the first thing that wears them, several at once
  for (const [, scene] of worlds) {
    const all = new Set();
    scene.traverse((o) => here(o) && wears(o).forEach((m) => all.add(m)));
    for (const m of all) {
      for (const t of pictures(renderer, m)) await breathe(), await give(renderer, t);
      steps.share += 0.075 / all.size;
    }
  }
  next('first');
  more();
  // cards finish a shader the first time it draws: a few at a time, in sight or not, and more of them as long as that goes quickly.
  // Materials that share a shader and all that the card builds into it need it only once between them: the cabin has sixty, and twenty shaders
  const by = new Map();
  for (const [, scene] of worlds) scene.traverse((o) => {
    if (!here(o)) return;
    const m = o.material, id = renderer.properties.get(m).currentProgram?.id, k = id === undefined ? m : [id, m.side, m.shadowSide, m.transparent, m.blending, m.depthTest, m.depthWrite, m.colorWrite, m.alphaToCoverage, m.polygonOffset, m.wireframe, o.type, o.castShadow, o.customDepthMaterial?.uuid].join();
    if (!by.has(k)) by.set(k, o);
  });
  const first = [...by.values()];
  for (let i = 0, lot = 2, then = 0; i < first.length; ) {
    await done(renderer.getContext());
    await breathe();
    const now = performance.now(), ms = now - then;
    then = now;
    if (i) lot = ms < 40 ? Math.min(SMALL ? 4 : 8, lot + 1) : ms > 120 ? Math.max(1, lot >> 1) : lot;
    const some = new Set(first.slice(i, i + lot)), kept = [];
    for (const [, scene] of worlds) scene.traverse((o) => {
      if (!DRAWN(o)) return;
      kept.push([o, o.layers.mask, o.visible, o.frustumCulled]);
      if (some.has(o)) (o.visible = true), (o.frustumCulled = false);
      else o.layers.mask = 0;
    });
    draw(!i);
    i += lot;
    steps.share = 0.65 + 0.3 * Math.min(1, i / first.length);
    for (const [o, mask, visible, culled] of kept) (o.layers.mask = mask), (o.visible = visible), (o.frustumCulled = culled);
  }
  next('handover');
  await handOver(renderer, worlds, here);
  more();
  return few ? (now, free) => bring(renderer, now, hidden, free) : undefined;
}

/** From nothing to what it is, in under half a second. */
async function softly(m, steps = 12) {
  const full = m.opacity;
  for (let i = 0; i <= steps; i++) (m.opacity = full * (i / steps)), await breath(33);
}
const says = (renderer) => renderer.extensions.has('KHR_parallel_shader_compile');
/** Has the card make the shaders of some things, and comes back when they are there. A browser that cannot say so has its card make one after the other and take nothing else meanwhile:
    if it takes something again, it is through. Then the name of what was new. */
export async function make(renderer, target, list, camera, scene) {
  const was = renderer.getRenderTarget(), { programs } = renderer.info, before = programs.length, tells = says(renderer);
  renderer.setRenderTarget(target);
  const made = tells ? renderer.compileAsync(list, camera, scene) : renderer.compile(list, camera, scene);
  renderer.setRenderTarget(was);
  const more = !tells && programs.length > before;
  await Promise.race([more ? taken(renderer.getContext()) : tells && made, breath(LONG / 3)]);
  return more ? called(programs.at(-1)) : undefined;
}

/** What was hidden comes into the picture, three at a time, each as soon as its shaders are made and its pictures are there. worlds(): as they are now, because the size of the picture
    changes meanwhile, and a target that has been let go of would come back for good. free(again): when there is room for the next one. again: it needs no shader that has not been there.
    A browser that does not say when a shader is ready makes one after the other, and shows no picture meanwhile. Says how long the longest took there. */
export async function bring(renderer, worlds, hidden, free) {
  const worn = new Map(), queue = hidden.values(), had = new Set(), took = [];
  // one of a kind is enough: a shader depends on the shape only by what its corners know
  for (const [n, [, scene, camera]] of worlds().entries()) scene.traverse((o) => DRAWN(o) && wears(o).forEach((m) => {
    if (!hidden.has(m)) return;
    if (!worn.has(m)) worn.set(m, { n, scene, camera, kinds: new Map() });
    worn.get(m).kinds.set([o.type, !!o.isInstancedMesh, !!o.instanceColor, ...Object.keys(o.geometry.attributes)].join(), o);
  }));
  await Promise.all((says(renderer) ? [1, 2, 3] : [1]).map(async () => {
    for (const m of queue) {
      const { n, scene, camera, kinds } = worn.get(m) || {}, some = [...(kinds?.values() || [])], own = [...(kinds?.keys() || [])].map((k) => [n, m.type, m.customProgramCacheKey(), m.side, k].join());
      await free?.(own.every((k) => had.has(k)));
      for (const k of own) had.add(k);
      try {
        const from = performance.now(), name = some.length && (await make(renderer, worlds()[n]?.[0] ?? null, { traverse: (f) => some.forEach(f), traverseVisible() {} }, camera, scene));
        if (name) took.push([name, Math.round(performance.now() - from)]);
        for (const t of pictures(renderer, m)) await breathe(), await give(renderer, t);
      } catch {} // then its first picture does it
      if (m.transparent) void softly(m); // paint and leaves on the road, and glass
      m.visible = true;
      await breath(100); // its first picture takes the card a moment
    }
  }));
  return took.length ? { made: { n: took.length, long: longest(took) } } : {};
}

const sent = new WeakSet();
/** What a material wears that the card has not been given. */
function pictures(renderer, m) {
  const own = Object.values(m), all = Object.values(renderer.properties.get(m).uniforms || m.uniforms || {}).flatMap((u) => u.value);
  return [...own, ...all].filter((t) => t?.isTexture && !t.isRenderTargetTexture && !t.isDepthTexture && t.version > 0 && t.image?.width && !sent.has(t) && sent.add(t));
}
let owed = 0;
async function give(renderer, t) {
  owed += t.image.width * t.image.height * (t.image.depth || 1) * 5; // afterwards the picture may be gone
  renderer.initTexture(t);
  if (owed > LOT) (owed = 0), await done(renderer.getContext());
}

/** Until the card has taken what it was given last. Not `done`: here it may well say nothing for ten seconds, and that means no harm. */
async function taken(gl) {
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  for (const end = performance.now() + LONG; mark && !gl.isContextLost() && performance.now() < end; ) {
    await breath(8);
    if (gl.clientWaitSync(mark, 0, 0) !== gl.TIMEOUT_EXPIRED) break;
  }
  gl.deleteSync(mark);
}

/** Large pictures, as soon as they are finished: until the card has them they lie in the page's own memory, a hundred megabytes on a phone, and that while everything else is being made.
    One layer after the other, and each only when the card has taken the one before: while it makes shaders it takes nothing, and the page would stand still until all of them are there. */
export async function handEarly(renderer, large) {
  const gl = renderer.getContext();
  for (const some of large) for (const t of (await some) ?? []) {
    sent.add(t);
    await breathe();
    if (APPLE || !t.isDataArrayTexture) { // there the shaders come afterwards
      renderer.initTexture(t), await breath(30);
      continue;
    }
    const { width, height, depth } = t.image, lot = Math.max(1, Math.floor(4e6 / (width * height * 4))), finished = t.onUpdate;
    (t.onUpdate = null), (t.mipmapsAutoUpdate = false); // both once, at the end
    for (let l = 0; l < depth; await taken(gl)) {
      for (const end = Math.min(depth, l + lot); l < end; l++) t.addLayerUpdate(l);
      t.needsUpdate = true;
      renderer.initTexture(t);
    }
    renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(t).__webglTexture);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    renderer.state.unbindTexture();
    finished?.(t);
    await taken(gl);
  }
}

/** Shapes and pictures the card does not have yet, drawn where nobody sees them. */
async function handOver(renderer, worlds, here) {
  const given = new WeakSet(), lot = new THREE.Scene(), dot = new THREE.WebGLRenderTarget(4, 4);
  lot.matrixWorldAutoUpdate = false;
  lot.overrideMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthTest: false, depthWrite: false });
  const send = async (camera) => {
    const culled = lot.children.map((o) => o.frustumCulled), was = renderer.getRenderTarget();
    for (const o of lot.children) o.frustumCulled = false;
    renderer.setRenderTarget(dot);
    renderer.render(lot, camera);
    renderer.setRenderTarget(was);
    lot.children.forEach((o, i) => (o.frustumCulled = culled[i]));
    lot.children = [];
    await done(renderer.getContext());
    await breathe();
  };
  for (const [, scene, camera] of worlds) {
    // the city goes on arriving meanwhile
    for (let again = 0, more = true; more && again < 8; again++) {
      const all = [];
      scene.traverseVisible((o) => (o.isMesh || o.isPoints || o.isLine) && here(o) && !given.has(o) && o.layers.test(camera.layers) && all.push(o));
      more = all.length > 0;
      let bytes = 0;
      for (const o of all) {
        given.add(o);
        for (const a of [o.geometry.index, o.instanceMatrix, ...Object.values(o.geometry.attributes)]) {
          const b = a?.isInterleavedBufferAttribute ? a.data : a;
          if (b?.array && !given.has(b)) given.add(b), (bytes += b.array.byteLength);
        }
        for (const m of [o.material].flat()) for (const t of pictures(renderer, m)) await give(renderer, t);
        lot.children.push(o); // it stays where it is: this is only a list
        if (bytes > LOT) await send(camera), (bytes = 0);
      }
      if (lot.children.length) await send(camera);
    }
  }
  lot.overrideMaterial.dispose();
  dot.dispose();
}
