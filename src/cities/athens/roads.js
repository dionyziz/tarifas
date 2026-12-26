// What one needs to drive in Athens, for the pages and for the city server. Shared code knows it as ROADS from '#here'. All places in world metres, streets by their names or numbers in public/map.
import { CAUSES, MARCHES, MARKETS, WEEK } from './closed.js';
import { DOORS, EXTRA, GUARDED, PLACES, SIGHTS, SOUTHERN, TOWARDS, TOWNS } from './doors.js';
import { LIFTS, STREETS } from './lifts.js';
import { LINES } from './lines.js';
import { DARK } from './dark.js';
import { NARROW } from './narrow.js';
import { onQuay } from './port.js';

/** Where a shift may start: in a ring round the centre, 800 to 2,500 metres from it, so that not everybody drives in the same few streets.
    Each has a main road right there and well-known places close by, for the first ride of somebody new is a short one (src/game/doors.test.js). */
export const SPAWNS = [
  ['Καλλιμάρμαρο', 450, 629], ['Μουσείο Ακρόπολης', -631, 756], ['Ομόνοια', -610, -984], ['Εξάρχεια', -21, -1233], ['Ψυρρή', -1148, -326], ['Εθνική Πινακοθήκη', 1317, -50], ['Παγκράτι', 750, 1143], ['Αρχαιολογικό Μουσείο', -109, -1518],
  ['Φιξ', -540, 1560], ['Μεταξουργείο', -1219, -1087], ['Βικτώρια', -366, -1944], ['Γκύζη', 1000, -1750], ['Πλατεία Μαβίλη', 1885, -799], ['Σταθμός Λαρίσης', -1184, -1891], ['Αμπελόκηποι', 1967, -1301], ['Πλατεία Αττικής', -1027, -2305],
];
/** Where the police test drivers: [name in the map, x, z, which way they drive in degrees], in metres: the front of the first car that waits. Those that most rides go through come first.
    Each has room behind it for a queue and a wide pavement next to it, and no lights, no bus stop, no bus lane and no tracks near it: check.test.js says so.
    Not in Βασιλίσσης Σοφίας before Σύνταγμα: with that light so close behind it a cab stood there for two minutes now and then. */
export const SPOTS = [
  ['Αθηνάς', -733, -269, -78],
  ['Πεσμαζόγλου', -308, -626, 147],
  ['Ρηγίλλης', 698, 189, -83],
  ['Βασιλέως Γεωργίου Β΄', 536, 258, 8],
  ['Μισαραλιώτου', -680, 906, 46],
  ['Ρήγα Φεραίου', -110, -617, -33],
  ['Χατζηχρήστου', -556, 850, -161],
  ['Χαλκοκονδύλη', -463, -1166, 11],
  ['Αθηνάς', -700, -428, 102],
  ['Ασκληπιού', 12, -705, -33],
  ['Σπύρου Μερκούρη', 1080, 789, 97],
  ['Αγίου Κωνσταντίνου', -1012, -1045, -168],
  ['Παναγή Τσαλδάρη', -1429, -484, 151],
  ['Αχαρνών', -715, -1370, -88],
  ['Στουρνάρη', -458, -1348, -169],
  ['Αγίων Ασωμάτων', -1262, -355, 60],
  ['Πειραιώς', -1653, -340, 137],
  ['Παναγή Τσαλδάρη', -994, -727, -29],
  ['Βεΐκου', -1155, 1322, 143],
  ['Σουηδίας', 1108, -443, 163],
  ['Ερμού', -1135, -197, 11],
  ['3ης Σεπτεμβρίου', -483, -1529, -79],
  ['Ασκληπιού', 341, -916, -33],
  ['Μιχαλακοπούλου', 1438, 17, -17],
  ['Υμηττού', 625, 1393, 144],
];

export default {
  /** What the page loads first, and where one stands who drives alone: on Amalias, the square to the left and Parliament to the right. The name is that of the street in the map. */
  start: { x: 73, z: 40, street: 'Βασιλίσσης Αμαλίας' },
  spawns: SPAWNS,
  /** Streets that run over or under others, and how many streets the map has that they belong to (tools/levels.mjs). Streets that a guard rail takes room from (tools/dividers.mjs). */
  lifts: LIFTS, streets: STREETS, narrow: NARROW, dark: DARK,
  /** Is there no kerb at a place, because it is all asphalt? */
  level: onQuay,
  /** Turns that a sign forbids (tools/bans.mjs). Only a GPS knows them all, and most cabs have none. */
  bans: () => import('./bans.js'),
  /** Closed streets: src/game/shut.js. */
  markets: MARKETS, week: WEEK, marches: MARCHES, causes: CAUSES,
  checks: SPOTS,
  /** src/game/doors.js. */
  doors: DOORS, places: PLACES, southern: SOUTHERN, guarded: GUARDED, towns: TOWNS, sights: SIGHTS, extra: EXTRA, towards: TOWARDS,
  /** A long ride ends no nearer to the middle than so many metres. */
  middle: 1800,
  /** Where the southern suburbs begin: from here on something is different when they are there (src/game/sheets.test.js). Metres: west of x and south of z, or south of `edge` anywhere. */
  south: { west: -4170, north: 750, edge: 2930 },
  /** Buses that show where they go, there: src/game/lines.js. */
  lines: LINES,
};
