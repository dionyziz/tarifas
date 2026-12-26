// How much detail this machine gets. Decided once, before anything loads.
import { GOING, goOn } from './going.js';
import { TOUCH } from './ui/touch.js';

export const LEVELS = {
  // pixels: a small window is drawn finer than pixelRatio, up to this many. traffic: cars in the menu, where they are our own, and cars: how many are drawn at once, of those that can be seen. tile: photographed surfaces, and sheet: any other picture, in pixels across
  // fine: the street is drawn at this share of the picture's width and put together from many pictures (picture/rebuild.js). blur: of movement
  // squares: a block's awnings, bins and shop windows are drawn in so many by so many parts. More of them: less is drawn for nothing, but more has to be said
  // mirror: size of the picture in the one inside
  // sharp: a machine that has time to spare climbs up to this many pixels, which is every one of a 4K screen (picture/pace.js)
  // most: pixels of the street, and screen: of the whole page, no more than this. A tablet has three times a phone's, and no more memory for them
  // radius: the streets themselves, their houses and trees, in metres, and further: once the shift has begun, or everybody would wait longer for it. detail: all that stands and hangs there
  // walls: houses faced with brick, mosaic and the like, which are six photographs more (world/photo.js)
  // sea: in how many places the water looks for what it mirrors (world/sea.js)
  // contact: steps of the finest shadows. round: polished things mirror the houses round them. beams: steps of sunlight through the air
  // For a strong card, and hardly more work for the processor, which is what most of those wait for. keen: so many times as far away the better models of cars, people and trees stand. full: a trial of it needs nearly all the pixels, or the level below is the finer one
  ultra: { squares: 2, sea: 20, walls: 1, fine: 1, blur: 1, contact: 16, round: 1, beams: 24, mirror: [1280, 387], keen: 1.8, full: 0.95, pixelRatio: 1.5, pixels: 3.3e6, sharp: 8.3e6, msaa: 4, shadow: 4096, radius: 900, further: 1300, skyline: 2200, detail: 430, traffic: 90, cars: 170, people: 100 },
  high: { squares: 2, sea: 12, walls: 1, fine: 0.8, blur: 1, contact: 8, round: 1, beams: 12, pixelRatio: 1.5, pixels: 3.3e6, sharp: 8.3e6, msaa: 4, shadow: 2048, radius: 900, further: 1300, skyline: 2200, detail: 330, traffic: 90, cars: 170, people: 60 },
  medium: { squares: 3, sea: 10, fine: 0.82, blur: 1, contact: 6, round: 1, beams: 8, pixelRatio: 1.0, sharp: 3.3e6, msaa: 4, shadow: 2048, radius: 700, further: 1000, skyline: 2200, detail: 250, traffic: 70, cars: 130, people: 44 },
  low: { squares: 5, sea: 6, mirror: [512, 155], pixelRatio: 0.8, sharp: 2.1e6, msaa: 2, shadow: 1024, radius: 520, detail: 180, traffic: 46, cars: 84, people: 26, near: 32, close: 46, skyline: 1500, tile: 512 },
  phone: { squares: 5, sea: 6, mirror: [448, 135], pixelRatio: 1.25, most: 0.95e6, screen: 2.2e6, msaa: 2, shadow: 1024, radius: 440, detail: 150, traffic: 34, cars: 48, people: 18, near: 24, close: 36, skyline: 900, slow: 34, tile: 512, sheet: 1024 },
  // for a phone that has already lost the picture once
  light: { squares: 5, mirror: [448, 135], pixelRatio: 1, most: 0.6e6, screen: 1.4e6, msaa: 0, shadow: 512, radius: 340, detail: 115, traffic: 24, cars: 36, people: 10, near: 20, close: 28, skyline: 700, slow: 34, tile: 256, sheet: 512 },
  // and twice
  least: { squares: 5, mirror: [256, 77], pixelRatio: 0.75, most: 0.35e6, screen: 0.7e6, msaa: 0, shadow: 512, radius: 240, detail: 80, traffic: 16, cars: 24, people: 6, near: 16, close: 20, skyline: 500, slow: 40, tile: 256, sheet: 512 },
  // And for one that is too slow even so: the same picture with less in it that is far away or small. On 25 Dec 2026 12 of 43 Android phones showed less than 20 pictures a second on average, all of them on the
  // level above with half the pixels, and what they waited for went with the number of triangles.
  // share: of the houses far away, the largest. nearby: metres up to which balconies, awnings and what stands on the pavement are drawn. bits: what lies about. rarely: shadows and the mirror are drawn so many times less often
  bare: { squares: 5, mirror: [256, 77], pixelRatio: 0.75, most: 0.35e6, screen: 0.7e6, msaa: 0, shadow: 512, radius: 240, detail: 60, traffic: 12, cars: 16, people: 5, near: 12, close: 16, skyline: 400, slow: 40, tile: 256, sheet: 512, share: 0.4, nearby: 80, bits: 0, rarely: 2 },
};
export const BELOW = { ultra: 'high', high: 'medium', medium: 'low', low: 'light', phone: 'light', light: 'least', least: 'bare' };
/** And back up, on a trial, see higher(). */
const ABOVE = { bare: 'least', least: 'light', light: 'low', low: 'medium', medium: 'high', high: 'ultra' };
/** For phones as well, since 26 Dec 2026: many had been put on the lowest level by one bad street, drew an even 30 there with every pixel, and stayed for two weeks. */
const CLIMBS = { bare: 'least', least: 'light', light: 'phone' };
const STORE = 'tarifas-level', DAY = 86400e3, KEEP = 14 * DAY;

/** What this machine could take the last time, for two weeks. climbed: it got there from below, and stays longer than that. trial: and has not shown yet that it can. waits: for so many days it does not try again, from `at` on. lost: it was too much for the card itself, and is not tried again. */
const known = (() => {
  try {
    const was = JSON.parse(localStorage.getItem(STORE));
    return LEVELS[was.level] && (was.climbed || Date.now() - was.at < KEEP) ? was : {};
  } catch {
    return {};
  }
})();
/** The level that is kept, or false where nothing can be. */
function keep(level, more) {
  try {
    localStorage.setItem(STORE, JSON.stringify({ level, at: Date.now(), ...more }));
  } catch {
    return false;
  }
  return level;
}
/** What the graphics card calls itself. Null: there is none. */
function card() {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return null;
  const plain = String(gl.getParameter(gl.RENDERER)), more = /^WebKit/.test(plain) && gl.getExtension('WEBGL_debug_renderer_info');
  const name = more ? String(gl.getParameter(more.UNMASKED_RENDERER_WEBGL)) : plain;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}
/** Graphics built into the processor, or ten years old. On the full picture they gave 3 to 10 pictures a second. The newest from Intel and AMD gave 25 to 30, and get the middle one. AMD's own cards of old are
    «R9 200 Series», and what it builds in is «R7 Graphics», «(TM) Graphics», «Vega 8» or a number with an M: until 26 Dec 2026 the two were mixed up. */
export function byCard(name) {
  if (/Intel.*(HD|UHD|Iris)|Radeon( ?\(TM\)|T)? (Graphics|Vega|R\d (Graphics|M\d)|(610|740)M)|SwiftShader|llvmpipe|Basic Render/i.test(name)) return 'low';
  if (/Intel(?!.*\bArc.* [AB]\d{3}\b)|Radeon( ?\(TM\)|T)? \d{3}M|GeForce (GT |MX)/i.test(name)) return 'medium';
  return /RTX (20[678]0|30[6-9]0|40\d0|50\d0)|GTX 1080|Radeon RX (5[67]00|6[6-9]\d0|7[6-9]00|90\d0)|Apple M\d+ (Pro|Max|Ultra)/i.test(name) ? 'ultra' : 'high';
}
/** The chips of cheaper and older Android phones. On 24 Dec 2026 an Adreno 618 gave 7 pictures a second, a Mali-G68 17, and a Mali-G615 MC2 no more than that with less to draw. */
export const byChip = (name) => (/Adreno \(TM\) ([1-5]\d\d|6[0-3]\d|64[2-4]|702)\b|Mali-(T\d|G[35]\d\b|G68\b|G7[12]\b|G76 MC4|G61[05] MC[1-4]\b)|PowerVR/i.test(name) ? 'light' : 'phone');
const asked = new URLSearchParams(location.search).get('q');
export const OPEN = 'tarifas-open'; // the mark of a page that is being looked at, see game/record.js
/** A phone that runs out of memory closes the page without a word, and Safari opens it again by itself. A page that goes in the ordinary way takes its mark with it, so whoever finds one was killed. */
export const killed = (() => {
  try {
    const { since, at, ...more } = JSON.parse(sessionStorage.getItem(OPEN)); // more: how full it was, see alive() in game/record.js
    return { after: Math.round((at - since) / 1000), ago: Math.round((Date.now() - at) / 1000), ...more };
  } catch {
    return null;
  }
})();
/** And that over Stripe's form, before anybody had paid (ui/till.js). */
export const fell = /^till (open|ready|slow)$/.test(killed?.last);
/** What was too much a moment ago is too much again: a phone begins with less then, from now on. On a computer that was closed with the browser open, the mark says nothing. */
export const after = (level, killed) => (killed?.ago < 120 && /phone|light/.test(level) && BELOW[level]) || level;
// an iPad with a keyboard says that it is a Mac with a mouse, but no Mac can be touched
const HANDHELD = TOUCH || (globalThis.navigator?.maxTouchPoints > 1 && /Mac|iPad/.test(navigator.platform));
function first() {
  // An iPhone does not say which one it is, and is not to be bothered for nothing while it loads
  if (HANDHELD) return /Android/.test(navigator.userAgent) ? byChip(card()) : 'phone';
  return byCard(card());
}
/** What one can choose from here, the best first (ui/graphics.js). The levels below these are for machines that cannot do otherwise. */
export const CHOICES = HANDHELD ? ['phone', 'light', 'least'] : ['ultra', 'high', 'medium', 'low'];
const CHOSEN = 'tarifas-graphics';
/** The level that somebody has chosen on this machine, which then stays whatever comes, or null: it is found by itself. */
export let chosen = (() => {
  try {
    return CHOICES.find((l) => l === localStorage.getItem(CHOSEN)) ?? null;
  } catch {
    return null;
  }
})();
/** For the next time the page opens. False if nothing can be kept here. */
export function choose(level) {
  try {
    if (level) localStorage.setItem(CHOSEN, level);
    else localStorage.removeItem(CHOSEN);
  } catch {
    return false;
  }
  chosen = level;
  return true;
}
const usual = LEVELS[asked] ? asked : chosen || known.level || first();
export const LEVEL = asked ? usual : after(usual, killed);
/** The phone has just closed the page: this level is not to be left upwards, as it says nothing before it does that again. */
const closed = HANDHELD && !asked && killed?.ago < 120;
if (LEVEL !== usual || closed) keep(LEVEL, { lost: true });
if (LEVEL !== usual) choose(null); // it would be closed again and again
/** Whether this level is only tried, because it had time to spare on the one below, or for the name of its card: one that turns out to be too much is left at once, see picture/pace.js. */
export const TRIAL = !asked && !chosen && (!!known.trial || (LEVEL === 'ultra' && known.level !== LEVEL));
/** What the level was decided by, unless it is `chosen`: for ui/tech.js. */
export const WHY = LEVEL !== usual ? 'fell' : LEVELS[asked] ? 'asked' : known.level ? 'known' : 'guess';
/** Whether this page is already what it would be if nothing had been chosen. */
export const found = () => known.level === LEVEL;

/** Phones get smaller pictures: a third of the download and a quarter of the memory. */
export const LIGHT = LEVEL === 'light' || LEVEL === 'least' || LEVEL === 'bare';
export const SMALL = LEVEL === 'phone' || LIGHT;
/** Safari, and every browser on iPhones and iPads: shaders that are asked for while the rest still loads cost it its graphics. On 24 Dec 2026 a Mac lost them
    that way half a minute into the loading, at every level it tried, as iPhones had. And a page on an iPhone gets little memory, and loses them too when it wants much at once. */
export const APPLE = /^Apple/.test(globalThis.navigator?.vendor) || (SMALL && /iP(hone|ad|od)|Mac/.test(globalThis.navigator?.platform));
const search = new URLSearchParams(globalThis.location?.search), stored = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};
const LOST = 'tarifas-lost', WITHOUT = 'tarifas-without', MONTH = 30 * 86400e3;
/** What a machine can go without, the likeliest to blame first. plates: number plates and badges on the cars (actors/plates.js, makes.js). hands: the driver's new ones, in whose place come those of before (cab/clay).
    Every machine begins with all of it, whatever it is called and however old it is. One that loses its graphics just after the start goes without the first of these that it had, for a month, and when that was not
    enough without the next one as well. So whatever is new and heavy on the graphics belongs in here, with something lighter in its place: we do not have the phones to try it on.
    On the evening of 25 Dec 2026 some iPhones lost them within seconds of the first pictures, at every start and at every level, and before that the same ones drove for hours. For a night this went by the version of iOS. */
const PARTS = ['plates', 'hands'];
const gave = stored(WITHOUT) || { plates: stored('tarifas-elder') }; // that night's mark: whoever has it lost them with the plates, and before there were hands to lose them with
const tried = search.get('without');
/** Only for now, and against the rule above: iPhones from before iOS 27 begin without any of them. On the morning of 26 Dec 2026 they began with everything for two hours, and two of the eight that drove lost their graphics
    within seconds of driving off, and their drivers did not come back to see that the game had put itself right. Of the nine with iOS 27 none did. */
const dated = SMALL && APPLE && !/(Version\/|OS )(2[7-9]|[3-9]\d)[._]/.test(globalThis.navigator?.userAgent);
/** Without which of them this page goes. ?without=plates,hands to see it, and ?without= for all of it. */
export const without = PARTS.filter((k) => (tried === null ? dated || Date.now() - gave[k] < MONTH : tried.split(',').includes(k)));
export const PLATES = !without.includes('plates'), HANDS = !without.includes('hands');
/** The graphics went a moment ago, and a phone gives none for a while then, however often the page is loaded. */
export const spent = Date.now() - stored(LOST) < 600e3;
/** The graphics are gone. early: just after the start, so it was not the memory that ran full bit by bit. Returns what the machine goes without from the next time on, or nothing if that is not it. */
export function shed(early) {
  const next = early && tried === null && PARTS.find((k) => !without.includes(k));
  try {
    localStorage.setItem(LOST, Date.now());
    if (next) localStorage.setItem(WITHOUT, JSON.stringify({ ...gave, [next]: Date.now() }));
  } catch {
    return;
  }
  return next || undefined;
}
/** The start waits only for the shaders of the first picture, and the rest comes while one drives. All of them take an iPhone half a minute on a first
    visit. Half of the iPhones tried it on 24 Dec 2026: ready after 22 s and not 38, and none lost its graphics. */
// Macs with Chrome wait for them longest of all computers: 9 s and not 14. Half of those with Windows tried it that night, too, and were ready after 14 s with it and without (21 first visits each).
// Android phones and Firefox do not say when a shader is ready (KHR_parallel_shader_compile). Half of them try it since 26 Dec 2026 with fewer things left for later, each of them made while the cab stands: `late` in main.js, SLOWLY in warm.js
// To have an iPhone make the shaders of the cab while the map is on its way, two at a time, gained nothing either: 18.2 s and not 18.8 (96 and 92 first visits), and three lost their graphics later on, none without
export const FEW = APPLE || /Mac/.test(globalThis.navigator?.platform);
/** Which half of a trial somebody is in: the same every time, so that nobody's game is now this way and now the other. Each trial draws for itself, also where the browser keeps nothing. ?name and ?name=0 choose. */
export function half(name) {
  const want = new URLSearchParams(globalThis.location?.search).get(name), KEY = 'tarifas-' + name;
  try {
    const was = localStorage.getItem(KEY) ?? (Math.random() < 0.5 ? '1' : '0'), now = want === null ? was : want === '0' ? '0' : '1';
    localStorage.setItem(KEY, now);
    return now === '1';
  } catch {
    return want === null ? Math.random() < 0.5 : want !== '0';
  }
}
/** So many times as far away as usual one still gets the better models of cars, people and trees. */
export const KEEN = LEVELS[LEVEL].keen || 1;
/** Whose card chokes on triangles before it does on pixels: the same shapes with fewer of them. */
export const LEAN = SMALL || LEVEL === 'low';

/** Cars as they really are (actors/models.js). ?cars=0: the ones from before. Or only some of them: ?cars=golf4,yaris. Their one shader has the number plates and badges in it, so whoever goes without those has the cars of before. */
export const REAL_CARS = PLATES ? (search.get('cars') || '1').replace(/^0$/, '') : '';

const AGAIN = 'tarifas-again';
const once = (key) => {
  try {
    const was = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    return was;
  } catch {
    return null;
  }
};
/** Why the page has just started over by itself: 'card' for the graphics, 'late' for the same when the machine had none to give for a minute, 'map' because there is a newer one, 'update' because they asked for what is new in the game, or nothing if it has not. */
export const restarted = once(AGAIN);
/** And whether they were on the road then, or in the queue: they did not ask for that, so they are taken back there without a press. */
export const goesOn = !!once(GOING);
export function restart(why = 'card', going = false) {
  try {
    sessionStorage.setItem(AGAIN, why);
  } catch {}
  if (going) goOn();
  location.reload();
}

/** From the next time the page opens, one level less: that one, or false if there is none. lost: because the graphics are gone, and not because it was slow. Then a level that somebody has chosen goes as well, or they would never get back into the game.
    One that had climbed to this level stays away from it for a day, and after the next time for two, then four, or it would be up and down for ever. */
export function lower(lost = known.lost || closed) {
  const level = BELOW[LEVEL], waits = TRIAL || known.climbed ? Math.min(14, 2 * known.waits || 1) : 0;
  if (level && lost && !asked) choose(null);
  return !!level && !asked && keep(level, { waits, ...(lost && { lost }) });
}
/** It has time to spare: one level more from the next time on, to see whether it can. False if that is not to be tried. */
export function higher() {
  const level = (HANDHELD ? CLIMBS : ABOVE)[LEVEL], { lost = closed, waits = 0, at } = known;
  return !!level && !asked && !chosen && !lost && !(Date.now() - at < waits * DAY) && keep(level, { waits, climbed: true, trial: true });
}
/** And it can. */
export const settle = () => !asked && keep(LEVEL, { waits: known.waits, climbed: true });
