// What one needs to drive in Thessaloniki. See ../athens/roads.js.
import { CAUSES, MARCHES, MARKETS, WEEK } from './closed.js';
import { DARK } from './dark.js';
import { NARROW } from './narrow.js';
import { STROLL } from './seafront-plan.js';
import { DOORS, EXTRA, GUARDED, HAUNTS, PLACES, SIGHTS, SOUTHERN, TOWARDS } from './doors.js';

/** Where a shift may start. As in Athens each has a main road right there and well-known places close by. */
export const SPAWNS = [
  ['Λευκός Πύργος', 672, 661], ['ΔΕΘ', 1040, 628], ['Καμάρα', 937, 64], ['Αριστοτέλειο', 1457, 472], ['Βαρδάρης', -398, -803], ['Σταθμός', -1016, -1264],
  ['Διοικητήριο', 368, -915], ['Κάστρα', 1304, -868], ['Μουσεία', 1271, 905], ['Ιπποκράτειο', 1896, 2146], ['Κασκανδρειών', 1397, 1858], ['Καυτανζόγλειο', 2094, 834],
  ['Κάζα Μπιάνκα', 1304, 3998], ['Μέγαρο', 837, 3804], ['Χαριλάου', 2463, 3195], ['Τούμπα', 2753, 2125], ['Ξηροκρήνη', -899, -1964], ['Αμπελόκηποι', -1675, -2630],
  ['Νεάπολη', 282, -2287], ['Συκιές', 890, -2063], ['Φάληρο', 1128, 2074], ['Μύλος', -1874, -1079], ['Βούλγαρη', 2292, 4175], ['Παπάφη', 2047, 1724],
];

/** Where the police test drivers at night, near where people drink: by the port and Λαδάδικα, along the sea, on the ways home to Καλαμαριά and to the west. See ../athens/roads.js. */
export const SPOTS = [
  ['Νίκης', 213, 246, 43],
  ['Πολυτεχνείου', -638, -623, -146],
  ['Εγνατία', 1136, 196, -145],
  ['Μεγάλου Αλεξάνδρου', 1052, 1540, 87],
  ['Ναυάρχου Κουντουριώτου', -431, -267, 42],
  ['Αγίου Δημητρίου', 417, -775, 34],
  ['Βασιλίσσης Όλγας', 1118, 2308, -79],
  ['Στρατού', 1192, 817, 43],
  ['26ης Οκτωβρίου', -1210, -826, -174],
  ['Επταπυργίου', 1519, -983, 20],
  ['Παύλου Μελά', 584, 223, 79],
  ['Ολυμπιάδος', 564, -1015, 22],
  ['Αλεξάνδρου Παπαναστασίου', 1732, 1808, -131],
  ['Μοναστηρίου', -1229, -1397, 36],
  ['Βασιλίσσης Όλγας', 1010, 3078, -84],
  ['Παπάφη', 1875, 1465, -122],
  ['Αγίου Δημητρίου', 657, -618, 32],
  ['Εγνατία', 1367, 368, -131],
  ['Εθνικής Αντιστάσεως', 1654, 4825, -124],
  ['Νικολάου Πλαστήρα', 788, 6482, -141],
  ['Εθνικής Αντιστάσεως', 1937, 5280, -119],
  ['Επταπυργίου', 1120, -1121, -143],
];

export default {
  /** The seafront, with the White Tower ahead. */
  start: { x: 520, z: 480, street: 'Νίκης' },
  spawns: SPAWNS,
  lifts: [], streets: 0, narrow: NARROW, dark: DARK,
  /** Three lanes each way on Εγνατία, the outer one for the buses. */
  abreast: 3,
  beyond: {
    ...STROLL, // along the water
    // behind the railings, and between the kerb and the wall round the building site (corners-plan.js)
    'Ιωάννη Τσιμισκή': ({ pts: [[x]], sides }, side) => { const P = sides[side > 0 ? 0 : 1]; return x > 410 && x < 960 && P?.[3] >= 2.5 && [1.15, P[3]]; },
    'Ίωνος Δραγούμη': ({ pts: [[x, z]] }, side) => side < 0 && Math.hypot(x - 45, z + 602) < 6 && [0.7, 1.7],
  },
  level: null,
  /** Turns that a sign forbids (tools/bans.mjs). */
  bans: () => import('./bans.js'),
  markets: MARKETS, week: WEEK, marches: MARCHES, causes: CAUSES,
  checks: SPOTS,
  doors: DOORS, places: PLACES, haunts: HAUNTS, southern: SOUTHERN, guarded: GUARDED, towns: {}, sights: SIGHTS, extra: EXTRA, towards: TOWARDS,
  middle: 1800,
  south: null,
  lines: [],
};
