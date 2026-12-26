// Street life: what an Athenian expects to pass on the way, and what the city does once it has heard your stories.
import { LOOK } from '#look';
import { U } from '../world/materials.js';
import { atOnce } from '../breathe.js';
import { CAB, Puffs, printSheet, streetMaterial, Things } from './kit.js';
import { models, onwardModels } from './models.js';
import { Folk } from './folk.js';
import { Dusk, Pigeons } from './flocks.js';
import { Places } from './places.js';
import { Sounds } from './sounds.js';
import { Stage } from './stage.js';
import { Wheels } from './wheels.js';
import { Trails } from './trails.js';
import { Omens } from './omens.js';
import { Closed } from './closed.js';
import { SHOUTS } from './lines.js';
import { dayAt, decked } from '../game/season.js';
import { Xmas } from './xmas.js';
import { Kalanta } from './kalanta.js';
import { Seller, tray } from './seller.js';
import { shoreModels } from './shore.js';
import { Chestnuts, cone } from './chestnuts.js';
import { Waits } from './waits.js';
import { bottle, flatcap, mop, Washer } from './washer.js';
import { Fireworks } from './fireworks.js';
import { fir, nutcracker } from './fir.js';
import { evzone, Evzones } from './evzones.js';
import { checkModels, Police } from './check.js';
import { guardModels, Guards } from './guards.js';
import { doorLamp, Night } from './night.js';
import { Grannies, grannyModels } from './granny.js';
import { grillModels, Grills, Souvlaki } from './souvlaki.js';
import { Coffee, coffeeModels } from './coffee.js';
import { palmModel, Palms } from './palms.js';
import { Onward } from './onward.js';
import { CITY } from '#here';
import { onwards, SIGNS } from '../cities/signs.js';
export { STREET_LINES } from './lines.js';

const SHARE = { ultra: 1, high: 1, medium: 0.75, low: 0.45, phone: 0.4, light: 0.25, least: 0.2, bare: 0.15 };

export class Street {
  /** g: { scene, camera, mats, city, nav, traffic, people, vehicles, sky, car, sound, weather, clock } */
  constructor(g, quality = 'high') {
    this.g = g;
    this.clock = g.clock;
    this.k = SHARE[quality] ?? 1;
    this.quality = quality;
    this.t = this.frame = 0;
  }
  /** Everything of it, in steps, before anything else. hand: the driver's (cab/flesh.js), which other drivers have as well. */
  *build(hand) {
    const { g, quality } = this;
    this.today();
    const to = onwards(CITY.id, document.documentElement.dataset.cities), print = printSheet(to.map(({ id, km }) => ({ ...SIGNS[id], km })));
    yield;
    this.things = new Things(g.scene, streetMaterial(g.mats, print), { ...(yield* models(g.city.lamp.head)), fir: fir(), ...(LOOK.life.xmas.nutcrackers.length && { nutcracker: nutcracker() }), ...(LOOK.life.shore && shoreModels()), ...(yield* guardModels()), ...(yield* checkModels()), tray: tray(), cone: cone(), doorLamp: doorLamp(), bottle: bottle(), mop: mop(), flatcap: flatcap(), ...grannyModels(), ...grillModels(), ...coffeeModels(), ...onwardModels(to), palm: palmModel(hand) }, Math.round((LOOK.life.terraces ? 1500 : 1100) * this.k), g.vehicles.blobMat, g.city);
    yield;
    this.puffs = new Puffs(g.scene, g.sky, 190);
    this.folk = new Folk(g.scene, g.people, this.k);
    yield;
    this.pigeons = new Pigeons(g.scene, g.mats, g.city, this.k);
    yield;
    this.dusk = new Dusk(g.scene, this.k);
    this.sounds = new Sounds(g.sound);
    yield;
    this.places = new Places(this);
    this.pigeons.onRise = (f) => this.sounds.wings(...f.homes[f.at]);
    yield;
    this.wheels = new Wheels(this);
    this.places.stage = new Stage(g, this.places);
    this.omens = new Omens(this, this.places.stage, this.wheels, new Trails(g.scene, g.sky));
    yield;
    this.closed = new Closed(this, quality);
    yield* this.closed.build();
    this.guards = new Guards(this);
    this.police = new Police(this);
    this.night = new Night(this);
    this.grannies = new Grannies(this);
    this.grills = new Grills(this);
    this.seller = new Seller(this);
    this.nuts = new Chestnuts(this);
    this.souvlaki = new Souvlaki(this);
    this.coffee = new Coffee(this);
    this.washer = new Washer(this);
    this.waits = new Waits(this);
    this.palms = new Palms(this);
    this.onward = new Onward(this, to);
    yield;
    if (LOOK.life.evzones) this.evzones = new Evzones(this, [yield* evzone(true), yield* evzone(false)]);
    yield;
    if (this.december) yield* this.feast();
    /** What the driver and the passenger have just seen, newest last: { el, en, theme, at: { x, z, time } }. */
    this.sights = [];
  }
  /** What the season brings goes by the date in Athens, and not by the visitor's. */
  today() {
    const { now } = this.clock;
    this.month = dayAt(now).m - 1; // from 0
    this.december = decked(now);
    if (this.december && this.closed) atOnce(this.feast()); // made before they are wanted: at midnight somebody is driving
  }
  *feast() {
    this.xmas ??= new Xmas(this);
    yield;
    this.kalanta ??= new Kalanta(this, this.xmas);
    yield;
    this.fireworks ??= new Fireworks(this);
  }
  /** Call when the driver has told a story; a little later the city proves it. Unknown themes are ignored. */
  omen(theme) { return this.omens.tell(theme); }
  /** Who shows the driver something at the window: main.js turns the head a little. */
  get shows() { return this.seller.shows || this.nuts.shows || this.souvlaki.shows || this.coffee.shows; }
  /** near: 1 beside the cab, towards 0 far away. */
  shout(who, near = 1) { return !this.g.sound.listening && this.g.sound.say(...SHOUTS[who], near); }

  update(dt, playing) {
    const { car, sound, city, sky, clock } = this.g;
    this.t += dt;
    if (this.frame++ % 60 === 0) this.today();
    CAB.at.value.set(car.x, car.z, Math.cos(car.h), Math.sin(car.h));
    CAB.beam.value = U.night.value > 0.2 ? U.night.value : 0;
    this.sounds.update(dt, car);
    this.places.update(dt, playing ? 0.7 : 4);
    this.xmas?.update(this.frame, playing);
    for (const c of [this.kalanta, this.washer, this.seller].filter(Boolean).sort((a, b) => a.came - b.came)) c.update(dt, playing); // whoever has not been there for longest may come first, and of those who have not been there at all the washer before the seller: most shifts have one long red light and no more
    this.nuts.update(dt, playing);
    this.souvlaki.update(dt, playing);
    this.coffee.update(dt, playing);
    this.waits.update(playing);
    this.fireworks?.update(playing);
    this.wheels.update(playing ? dt : 0);
    this.palms.update(playing ? dt : 0);
    this.omens.update(dt, playing);
    this.omens.trails.update(dt);
    this.closed.update(playing);
    this.onward.update(playing);
    this.guards.update();
    this.police.update(playing ? dt : 0, playing);
    this.evzones?.update();
    this.night.update(playing ? dt : 0, playing);
    this.grannies.update(dt, this.frame);
    this.grills.update(dt, this.frame);
    this.pigeons.update(dt, car, !!sound.h, this.t, 150);
    this.dusk.update(dt, car, sky, clock.hour, city.H.bind(city), this.month);
    if (this.frame % 2) this.folk.update(this.t, car.x, car.z, 1);
    if (this.frame % 15 === 0) this.things.cull(car.x, car.z, 1);
    if (this.frame < 4) this.warm(this.frame < 3);
    const hour = Math.floor(clock.hour);
    if (playing && hour !== this.hour && this.hour !== undefined) this.strike(hour);
    this.hour = hour;
  }
  /** Draws one empty copy of everything behind the title, so that no shader is built while somebody is driving. */
  warm(on) {
    const { pigeons, dusk, puffs, folk, things, omens: { trails } } = this;
    for (const m of [pigeons.mesh, dusk.mesh, puffs.mesh, trails.mesh, things.blob, folk.sit.p.mesh, folk.hold.p.mesh, this.fireworks?.mesh]) {
      if (!m) continue;
      if (on && m.isInstancedMesh) m.count ||= 1;
      else if (on && m.geometry.isInstancedBufferGeometry) m.geometry.instanceCount ||= 1;
      m.visible = on;
    }
    this.closed.warm(on);
    this.evzones?.warm(on);
    if (!on) puffs.lay(), things.cull(this.g.car.x, this.g.car.z, 1);
  }
  /** The nearest church counts the hour. Every third one: an hour is over in less than a minute. */
  strike(hour) {
    const { car } = this.g, [at] = [...LOOK.bells].sort((a, b) => Math.hypot(a[0] - car.x, a[1] - car.z) - Math.hypot(b[0] - car.x, b[1] - car.z));
    if (!at || hour < 8 || hour > 22 || hour % 3) return;
    for (let k = 0; k < ((hour + 11) % 12) + 1; k++) this.sounds.bell(...at, k * 1.5);
  }
}
