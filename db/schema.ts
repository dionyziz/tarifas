import { boolean, customType, date, index, integer, jsonb, pgTable, primaryKey, real, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';

const bytes = customType<{ data: Buffer; driverData: Uint8Array }>({ dataType: () => 'bytea', fromDriver: (b) => Buffer.from(b) });
/** One of src/cities. What is older than the second city was in the first. */
const city = () => text().notNull().default('athens');
const now = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();

/** Somebody who has started at least one shift, known only by a random number in a cookie. */
export const players = pgTable('players', {
  id: uuid().primaryKey(),
  nickname: text(), // for a leaderboard, once there is one
  country: text(), // nothing is written here any more: the server does not know it
  createdAt: now('created_at'),
  seenAt: now('seen_at'),
});

/** One shift: from the start button until the page is closed. */
export const sessions = pgTable('sessions', {
  id: uuid().primaryKey().defaultRandom(),
  playerId: uuid('player_id').notNull().references(() => players.id, { onDelete: 'cascade' }),
  startedAt: now('started_at'),
  seenAt: now('seen_at'),
  seconds: integer().notNull().default(0), // of actual play: the page in view and somebody driving
  km: real().notNull().default(0),
  touch: boolean().notNull().default(false),
  quality: text(), // of the picture when the shift began, one of LEVELS in src/level.js
  thinned: jsonb().$type<Partial<Record<string, number>>>(), // of the seconds above, those with less in the picture than that, because it was too slow: how many on which level
  frameMs: real('frame_ms'),
  loadMs: integer('load_ms'),
  hour: real(), // in the game
  weather: text(),
  city: city(),
  x: integer(), // where the cab is in it, in metres east and south of its middle
  z: integer(),
  visit: uuid(), // finds its notes in `logs`
}, (t) => [index('sessions_player').on(t.playerId), index('sessions_started').on(t.startedAt), index('sessions_seen').on(t.seenAt), index('sessions_visit').on(t.visit)]);

export type Line = { who: 'd' | 'p'; text: string; prompt?: string };

/** A passenger, from the door opening to the door closing. The marks are made on the server; money and driving are what the game reports. */
export const rides = pgTable('rides', {
  id: uuid().primaryKey(),
  sessionId: uuid('session_id').notNull().references(() => sessions.id, { onDelete: 'cascade' }),
  playerId: uuid('player_id').notNull().references(() => players.id, { onDelete: 'cascade' }),
  startedAt: now('started_at'),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  outcome: text({ enum: ['riding', 'paid', 'left'] }).notNull().default('riding'),
  passenger: text().notNull().default(''),
  voice: text().notNull().default(''),
  tourist: boolean().notNull().default(false),
  destination: text().notNull().default(''),
  seconds: integer(),
  km: real(),
  fare: real(),
  tip: real(),
  story: real(), // euros for the stories
  cut: real(), // euros lost by asking the way
  stars: real(),
  times: real(), // how many times the fare the stories were worth
  transcript: jsonb().$type<Line[]>().notNull().default([]),
  // the verdict
  absurd: integer(),
  real: integer('convincing'),
  taxi: integer(),
  funny: integer(),
  mean: boolean(),
  score: real(), // 0 to 3, from the marks above
  title: text(),
  remark: text(),
}, (t) => [index('rides_player').on(t.playerId), index('rides_started').on(t.startedAt), index('rides_score').on(t.score)]);

/** A receipt that its driver has sent to somebody: only then does it have an address, and only whoever knows it sees the ride. See lib/share.ts. */
export const shares = pgTable('shares', {
  code: text().primaryKey(),
  rideId: uuid('ride_id').notNull().unique().references(() => rides.id, { onDelete: 'cascade' }),
  line: text().notNull().default(''), // what the passenger wrote on it, an id of src/game/remarks.js
  createdAt: now('created_at'),
  opened: integer().notNull().default(0), // how many times somebody came to the game by it
});

/** Where a line about the news comes from. about: what the passenger knows about it. See lib/news.ts. */
export type News = { about: string; from: { title: string; link: string; outlet: string }[] };

/** What a passenger may bring up. The ones the game came with are in here too, so that they can be changed. */
export const prompts = pgTable('prompts', {
  id: text().primaryKey(),
  el: text().notNull(),
  en: text().notNull().default(''),
  startEl: text('start_el').notNull().default(''), // a way to begin an answer, for new drivers
  startEn: text('start_en').notNull().default(''),
  moment: text().notNull().default('any'), // see MOMENTS in src/game/moments.js
  old: boolean().notNull().default(false), // only from people who are not young
  tourist: boolean().notNull().default(false),
  city: text(), // only heard there. Null: in every city
  status: text({ enum: ['on', 'off', 'draft'] }).notNull().default('on'),
  source: text({ enum: ['game', 'ai', 'own', 'news'] }).notNull().default('own'),
  news: jsonb().$type<News>(),
  createdAt: now('created_at'),
  updatedAt: now('updated_at'),
});

/** What passengers bring up, recorded once in each voice that may say it: today's news, and questions from /admin. What the game came with is in public/voices. See lib/spoken.ts. */
export const spoken = pgTable('spoken', {
  id: text().primaryKey(), // made from the voice and the words: other words, another recording
  secs: real().notNull(),
  sound: bytes().notNull(), // mp3
  createdAt: now('created_at'),
  wantedAt: now('wanted_at'), // when it was last among what passengers may say, to the hour
});

/** Every time a driver said something, word for word as the server got it, with what it answered. */
export const answers = pgTable('answers', {
  id: uuid().primaryKey().defaultRandom(),
  rideId: uuid('ride_id').notNull().references(() => rides.id, { onDelete: 'cascade' }),
  playerId: uuid('player_id').notNull().references(() => players.id, { onDelete: 'cascade' }),
  promptId: text('prompt_id').references(() => prompts.id, { onDelete: 'set null' }),
  asked: text().notNull().default(''), // what the passenger had just said
  text: text().notNull(),
  reply: text().notNull().default(''),
  typed: boolean().notNull().default(false),
  theme: text(),
  absurd: real(), // the quick marks, for this answer alone
  real: real('convincing'),
  taxi: real(),
  createdAt: now('created_at'),
}, (t) => [index('answers_ride').on(t.rideId), index('answers_player').on(t.playerId), index('answers_prompt').on(t.promptId)]);

export type Note = [at: number, what: string, more: unknown];

/** What happened while the page was open, a few notes at a time, to tune the game by. See lib/log.ts. Also from people who never started a shift: those belong to nobody. */
export const logs = pgTable('logs', {
  id: uuid().primaryKey().defaultRandom(),
  visit: uuid().notNull(),
  createdAt: now('created_at'),
  items: jsonb().$type<Note[]>().notNull(),
}, (t) => [index('logs_visit').on(t.visit), index('logs_created').on(t.createdAt)]);

/** Small things that happened on the road, out of the notes above: what it was, and what the driver made of it. See lib/events.ts. */
export const events = pgTable('events', {
  visit: uuid().notNull(),
  t: real().notNull(), // seconds since the page was opened
  what: text().notNull(),
  how: text().notNull(),
  secs: integer(), // that it took, if that matters
  at: now('at'),
}, (t) => [primaryKey({ columns: [t.visit, t.what, t.how, t.t] }), index('events_at').on(t.at)]);

/** Keys for friends, from before there were codes. Read by nobody since 25 December 2026: it can go once the version that reads it is not kept any more. */
export const friends = pgTable('friends', {
  id: text().primaryKey(),
  name: text().notNull(), // whom it was given to
  createdAt: now('created_at'),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

/** Who may get in at once, and until when: they have paid (lib/pay.ts), or an admin gave them a code (lib/codes.ts). Of payments Stripe has the rest: here is no name, no card and no address. */
export const passes = pgTable('passes', {
  id: text().primaryKey(), // of the Checkout Session at Stripe, or one of ours if nobody paid for it
  code: text().unique(), // what one types in to take the pass to a browser. See lib/codes.ts
  mine: text().unique(), // of a prize, whose code many have seen: another one, for whoever was the first to type that in. Only they see it
  kind: text().notNull().default('paid'), // or friend, press, gift, prize, test
  fine: boolean().notNull().default(false), // the finer of the two passes (src/game/fine.js). A version from before there were two leaves it out, and gives a plain one
  name: text(), // who it is for, if an admin gave it
  hours: integer().notNull().default(24), // how long it is good for, from when it is first used
  playerId: uuid('player_id'), // who has it now. Not tied to `players`: the payment stays on the books also after they have had everything else deleted, under a number that is nobody's
  createdAt: now('created_at'),
  until: timestamp({ withTimezone: true }), // its own hours come after those of the others that its player has and that end sooner (lib/hours.ts). null: nobody has used it yet
  cents: integer().notNull(),
  payment: text(), // finds it again when Stripe says that the money went back
  refundedAt: timestamp('refunded_at', { withTimezone: true }), // the money went back, or an admin took the code back
}, (t) => [index('passes_player').on(t.playerId), index('passes_payment').on(t.payment)]);

/** What is new in the game, in our own words: /nea and the menu show it, and whoever is driving hears of it. What is for one city only does not stand in the menu. Not the news of the day: those are in `prompts`. See lib/updates.ts. */
export const updates = pgTable('updates', {
  id: text().primaryKey(),
  title: text().notNull(),
  text: text().notNull().default(''), // a link as [words](https://…)
  reload: boolean().notNull().default(false), // a page that was open before it only has it once it is loaded again
  at: timestamp({ withTimezone: true }), // when it went out, or will. null: a draft
  pinned: boolean().notNull().default(false), // the menu names it instead of the last one. One at a time
  city: text(), // only for those who drive there, or have in the last days. Null: for everybody
  past: boolean().notNull().default(false), // of those only for whoever had driven there before it went out: thanks, for example, are nothing for somebody who comes later
  createdAt: now('created_at'),
  updatedAt: now('updated_at'),
}, (t) => [index('updates_at').on(t.at)]);

/** Counts by day: what the conversations used, for the limits, and how often the page was opened. */
export const usage = pgTable('usage', {
  day: date().notNull(),
  key: text().notNull(),
  n: integer().notNull().default(0),
}, (t) => [primaryKey({ columns: [t.day, t.key] })]);

/** What an admin can change about the city while it runs. See lib/settings.ts. */
export const settings = pgTable('settings', {
  key: text().primaryKey(),
  value: jsonb().$type<unknown>().notNull(),
  updatedAt: now('updated_at'),
});

/** Everybody who was told how long the queue would take, and then got in: how long it took. See server/eta.ts. */
export const waits = pgTable('waits', {
  id: uuid().primaryKey().defaultRandom(),
  createdAt: now('created_at'),
  place: integer().notNull(), // in the queue, when they were told
  from: integer('told_from').notNull(), // minutes
  to: integer('told_to').notNull(),
  minutes: real().notNull(),
  city: city(),
});

/** How many were in the city, minute by minute: the city server notes it (server/past.ts), /admin draws it (lib/crowd.ts). */
export const crowd = pgTable('crowd', {
  at: timestamp({ withTimezone: true }).primaryKey(), // a whole minute
  free: integer().notNull(), // driving on one of the free licences
  paid: integer().notNull(), // driving with a code
  waiting: integer().notNull(), // in the queue
});

/** How far from Syntagma the drivers were, minute by minute: one number for each of them, in hundreds of metres, and nothing about who it was. The city server notes it too, /admin draws it (lib/afar.ts). */
export const afar = pgTable('afar', {
  at: timestamp({ withTimezone: true }).primaryKey(), // a whole minute
  far: smallint().array().notNull(),
});

/** A long moment in which the city stood still. All in milliseconds, but at (the clock when it was over) and open (how many seconds it had been the city by then). work: it had a processor. clearing: of that, about how long Node took to clear up its memory. queue: it was ready, but the processors had something else to do. What is left it waited for something, like the disk. Without work and queue the machine does not say. */
export type Stood = { at: number; ms: number; open: number; work?: number; queue?: number; clearing: number };
/** How the machine was doing, minute by minute, in megabytes: the city server notes it, get_server tells it (lib/box.ts). */
export const box = pgTable('box', {
  at: timestamp({ withTimezone: true }).primaryKey(), // a whole minute
  cpu: real().notNull(), // how busy all processors together were, from 0 to 1
  memory: integer().notNull(),
  swap: integer().notNull(),
  disk: integer().notNull(),
  // the city server alone. Null: the version that ran then did not say
  city: integer(), // megabytes
  busy: real(), // how much of the minute it was at work, from 0 to 1. It can only do one thing at a time: at 1 it no longer keeps up
  queue: real(), // how much of the minute it had something to do and waited for a processor, from 0 to 1. Null as well where the machine does not say
  late: integer(), // milliseconds that the slowest of its ten steps a second came too late: that long the other cabs and cars stood still for everybody
  stood: jsonb().$type<Stood>(), // what it did in that moment, if it was a long one
  used: real(), // how many processors it kept busy in all, with the helpers that Node has for clearing up: more than busy, which is its one main thread
  cars: integer(), // the other cars, on average
  step: real(), // milliseconds of work in each of its steps, on average: to move those cars and to tell every driver about them
  lent: real(), // how much of the minute's work of this machine had to wait because the host gave its processors to other customers, from 0 to 1
  walk: real(), // milliseconds that the same small piece of work took (stroll() in lib/box.ts): how fast the machine was in that minute
});

/** What `crowd`, `afar` and `box` have about the first city, for all the others: how many there were minute by minute, how far from the middle, and how their city server was doing. The names are the same, so whoever asks one of them can ask this: `about` in lib/crowd.ts. */
export const towns = pgTable('towns', {
  town: text().notNull(),
  at: timestamp({ withTimezone: true }).notNull(), // a whole minute
  free: integer().notNull(),
  paid: integer().notNull(),
  waiting: integer().notNull(),
  far: smallint().array().notNull(),
  city: integer(),
  busy: real(),
  queue: real(),
  late: integer(),
  stood: jsonb().$type<Stood>(),
  used: real(),
  cars: integer(),
  step: real(),
}, (t) => [primaryKey({ columns: [t.town, t.at] })]);

/** Adverts in the bus shelters. The game's own are here only once somebody has switched them: they have no picture and no hash. See lib/ads.ts. */
export const ads = pgTable('ads', {
  id: text().primaryKey(),
  name: text().notNull().default(''),
  on: boolean('shown').notNull().default(true),
  share: integer(), // percentage of the shelters. Without one it takes turns with the others
  type: text(), // image/jpeg and so on
  hash: text(), // of the picture: its address changes with it
  picture: bytes(),
  createdAt: now('created_at'),
  updatedAt: now('updated_at'),
}, (t) => [index('ads_hash').on(t.hash)]);

/** Adverts for the cars' radios, set up in /admin/radio. See lib/radio.ts. */
export const radioAds = pgTable('radio_ads', {
  id: text().primaryKey(),
  name: text().notNull(),
  link: text().notNull().default(''), // with one, the drivers see it and the name while the advert plays
  on: boolean('playing').notNull().default(false),
  secs: real().notNull(),
  gain: real().notNull().default(1), // makes it as loud as the others
  hash: text().notNull(), // of the recording: its address changes with it
  sound: bytes().notNull(),
  createdAt: now('created_at'),
  updatedAt: now('updated_at'),
}, (t) => [index('radio_ads_hash').on(t.hash)]);

/** Every time one went out (server/adverts.ts). */
export const airings = pgTable('airings', {
  at: timestamp({ withTimezone: true }).primaryKey(), // its first word: there is only ever one on air, so pages and city server call it by this
  adId: text('ad_id').notNull().references(() => radioAds.id, { onDelete: 'cascade' }),
  city: city(), // each has breaks of its own
  byHand: boolean('by_hand').notNull().default(false),
  radios: integer().notNull(), // how many were on
}, (t) => [index('airings_ad').on(t.adId)]);

/** And everybody who heard it from beginning to end. */
export const hearings = pgTable('hearings', {
  at: timestamp({ withTimezone: true }).notNull().references(() => airings.at, { onDelete: 'cascade' }),
  playerId: uuid('player_id').notNull().references(() => players.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.at, t.playerId] }), index('hearings_player').on(t.playerId)]);

/** Who opened its link while it played, and how many times. */
export const openings = pgTable('openings', {
  at: timestamp({ withTimezone: true }).notNull().references(() => airings.at, { onDelete: 'cascade' }),
  playerId: uuid('player_id').notNull().references(() => players.id, { onDelete: 'cascade' }),
  times: integer().notNull().default(1),
}, (t) => [primaryKey({ columns: [t.at, t.playerId] }), index('openings_player').on(t.playerId)]);

/** What drivers said to each other on the wireless, and an admin to all of them, while it is being checked: see lib/moderate.ts. After 48 hours nothing is left of it but the strikes, without a word of what was said, and those go when they no longer count. */
export const talks = pgTable('talks', {
  id: uuid().primaryKey().defaultRandom(),
  playerId: uuid('player_id').references(() => players.id, { onDelete: 'cascade' }), // null: an admin, from the base
  licence: integer(), // the number that the others saw, and null with an admin
  city: city(), // and where: every city has a channel of its own
  at: timestamp({ withTimezone: true }).notNull(),
  secs: real().notNull(),
  text: text().notNull().default(''),
  strike: text({ enum: ['attack', 'hate', 'filth', 'contact'] }), // null: nothing wrong with it
  why: text().notNull().default(''), // for the admin, in Greek
  counts: boolean().notNull().default(true), // of a strike. Not one for what was said before they were cut off for the one before, and not one that an admin has taken back
  trouble: text(), // why it was not written down, or not checked
  role: real(), // how much it sounds like a real cabbie, from 0 to 1: see lib/thanks.ts. null: nobody asked
  thanks: text({ enum: ['sent', 'soon', 'most', 'told'] }), // what came of it. null: it did not sound like one
  amiss: boolean().notNull().default(false), // an admin says that this was wrong
}, (t) => [index('talks_at').on(t.at), index('talks_player').on(t.playerId, t.at)]);

/** From which addresses each player came to the city, and when: see lib/bans.ts, which also deletes them. Not tied to `players`: somebody who is kept out and has everything about them deleted is still kept out. */
export const addresses = pgTable('addresses', {
  playerId: uuid('player_id').notNull(),
  ip: text().notNull(), // of the long ones the first half
  firstAt: now('first_at'),
  lastAt: now('last_at'),
}, (t) => [primaryKey({ columns: [t.playerId, t.ip] }), index('addresses_ip').on(t.ip), index('addresses_last').on(t.lastAt)]);

/** Programs that have asked to be connected to the panel, by their own word: anybody can register, and it gives them nothing. See lib/connect.ts. */
export const connectors = pgTable('connectors', {
  id: text().primaryKey(),
  name: text().notNull(),
  redirects: jsonb().$type<string[]>().notNull(), // where an answer may be sent
  createdAt: now('created_at'),
  usedAt: timestamp('used_at', { withTimezone: true }), // when the admin last let it in
});

/** What the admin has let in: whoever holds its token can do all that the panel can. It ends with its row. */
export const connections = pgTable('connections', {
  id: text().primaryKey(),
  client: text().notNull(), // the program: an id from `connectors`, or the address of its own description
  name: text().notNull(),
  host: text().notNull(), // where the answer was sent
  lock: text().notNull(), // made from the admin's password and our address: with another one it is good for nothing
  createdAt: now('created_at'),
  usedAt: timestamp('used_at', { withTimezone: true }),
});

/** The codes and tokens of a connection, only as hashes. One that was used stays until its time is over: if it comes again, somebody has a copy. */
export const tokens = pgTable('tokens', {
  hash: text().primaryKey(),
  connectionId: text('connection_id').notNull().references(() => connections.id, { onDelete: 'cascade' }),
  kind: text({ enum: ['code', 'access', 'refresh'] }).notNull(),
  until: timestamp({ withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  redirect: text(), // of a code: where it was sent, and what its verifier has to match
  challenge: text(),
}, (t) => [index('tokens_connection').on(t.connectionId)]);
