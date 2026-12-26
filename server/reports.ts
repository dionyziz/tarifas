// Who tells the others on the wireless of an alcohol check, a closed street or a jam gets a star for it, and the others find it on their map. Only the first who says it, and only if it is true: of the checks that drivers told of on 26 Dec 2026 every other one was not where they said.
// So the city looks where each cab has been, and does not ask which street they named: that is what the speech recognition gets wrong. What they said comes from the moderation (lib/moderate.ts), and without that there is none of this.
// Whoever makes something up gets nothing, and nobody tells them. The page says now and then what there is to tell: src/game/nudge.js.
export type What = 'check' | 'closed' | 'jam';
/** Something that one can come by. x, z: where it is. until: when it is over. */
export type Thing = { id: string; what: What; x: number; z: number; until: number };
/** The same once somebody has told of it: licence is their cab, by is who that was. */
export type Told = Thing & { licence: number; by: string };
export type Mark = Pick<Told, 'id' | 'what' | 'x' | 'z' | 'licence'>;
export type Around = {
  now(): number;
  /** The checks and the closed streets that one sees from a place. */
  there(x: number, z: number): Thing[];
  /** How many cars stand still around it. */
  standing(x: number, z: number): number;
};

const S = 1000;
const SIGHT = 120 * S; // it can be told for so long after they were there: until the channel is free, or they have dared to
const SPEECH = 15 * S; // and they may have come to it while they spoke
const APART = 600 * S; // from one star to the next for the same driver: what they say meanwhile is on the map all the same
const LONG = 60 * S, CRAWL = 80, SLOW = 2, QUEUE = 3, MOST = 0.6; // a jam: so long within so many metres, for most of that time slower than this, in metres a second, and between so many cars that stand. A red light is half as long
const SAME = 250; // metres: the same jam
const STAYS = 240 * S; // so long a jam is on the map, if nobody says how it is now
const KEEP = 600 * S; // that somebody has told of it, after it is over

/** Without accents and capitals, and with one kind of s. */
const flat = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ς/g, 'σ');
/** What it sounds like when somebody tells of it. */
const WORDS: [What, RegExp][] = [
  ['check', /μπλοκ|αλκοτεστ|αλκοολ|αστυνομ|μπατσ|τροχαια|ελεγχ/],
  ['closed', /πορεια|διαδηλωσ|λαικη|παζαρι|κλειστ|κλεισ/],
  ['jam', /κινηση|μποτιλιαρ|κολλησ|κολλημ|(?<!\p{L})ουρ(α|εσ)(?!\p{L})|(δεν|δε) (προχωρ|κουνι|περν)/u],
];
/** What a line could be about. */
export const about = (text: string): What[] => WORDS.flatMap(([what, words]) => (words.test(flat(text)) ? [what] : []));

type Been = { thing: Thing; from: number; to: number };
type Step = { at: number; x: number; z: number; held: boolean };
const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export class Reports {
  private been = new Map<string, Been[]>(); // who came by what, and from when until when they were there
  private trails = new Map<string, Step[]>(); // where they were in the last minute
  private stars = new Map<string, number>(); // when they got the last one
  private told: Told[] = [];
  constructor(private o: Around) {}

  /** Where somebody is, once a second. v: metres a second. */
  at(id: string, x: number, z: number, v: number) {
    const now = this.o.now(), there = this.o.there(x, z), trail = this.trails.get(id) ?? [], here = { at: now, x, z, held: Math.abs(v) < SLOW && this.o.standing(x, z) >= QUEUE };
    if (trail.length && now - trail.at(-1)!.at > 5 * S) trail.length = 0; // was away
    trail.push(here);
    while (now - trail[0].at > LONG) trail.shift();
    this.trails.set(id, trail);
    const been = (this.been.get(id) ?? []).filter((b) => now - b.to < SIGHT + LONG);
    if (!there.length && now - trail[0].at > LONG - 3 * S && trail.every((p) => far(p, here) < CRAWL) && trail.filter((p) => p.held).length > trail.length * MOST) there.push(this.jam(here, been));
    for (const thing of there) {
      const b = been.find((b) => b.thing.id === thing.id);
      if (b) b.to = now;
      else been.push({ thing, from: now, to: now });
    }
    if (been.length) this.been.set(id, been);
    else this.been.delete(id);
  }
  /** The one that is known here, or a new one. */
  private jam(at: Step, been: Been[]): Thing {
    const known = [...this.told, ...been.map((b) => b.thing)].find((t) => t.what === 'jam' && t.until > at.at && far(t, at) < SAME);
    return known ?? { id: `jam ${Math.round(at.x)} ${Math.round(at.z)} ${at.at}`, what: 'jam', x: Math.round(at.x), z: Math.round(at.z), until: at.at + STAYS };
  }
  /** What somebody has said, and when they began. Null if it is not true, or nothing new. star: whether they get one. */
  heard({ id, licence, at }: { id: string; licence: number; at: number }, text: string): { what: What; star: boolean } | null {
    const now = this.o.now(), said = about(text);
    const news = (this.been.get(id) ?? []).filter(({ thing, from, to }) => said.includes(thing.what) && from <= at + SPEECH && to >= at - SIGHT && !this.told.some((t) => t.id === thing.id || (thing.what === 'jam' && t.what === 'jam' && t.until > at && far(t, thing) < SAME)));
    const last = news.sort((a, b) => b.to - a.to)[0];
    if (!last) return null;
    const { thing } = last, star = now - (this.stars.get(id) ?? -Infinity) > APART;
    this.told.push({ ...thing, ...(thing.what === 'jam' && { until: now + STAYS }), licence, by: id });
    if (star) this.stars.set(id, now);
    return { what: thing.what, star };
  }
  /** What is on the map now. Without what those said whom somebody does not want to hear. */
  marks(deaf?: Set<string>): Mark[] {
    const now = this.o.now();
    return this.told.filter((t) => t.until > now && !deaf?.has(t.by)).map(({ id, what, x, z, licence }) => ({ id, what, x, z, licence }));
  }
  /** Lets go of what is over, and of those who have left. */
  forget(here: (id: string) => boolean) {
    const now = this.o.now();
    this.told = this.told.filter((t) => now - t.until < KEEP);
    for (const [id, at] of this.stars) if (now - at > APART) this.stars.delete(id);
    for (const all of [this.been, this.trails]) for (const id of all.keys()) if (!here(id)) all.delete(id);
  }
  save() {
    return { been: [...this.been], stars: [...this.stars], told: this.told };
  }
  /** Goes on from there. The city before may have known nothing of this. */
  load(was?: ReturnType<Reports['save']>) {
    this.been = new Map(was?.been), this.stars = new Map(was?.stars), this.told = was?.told ?? [];
  }
}
