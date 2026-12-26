// How Thessaloniki looks, apart from its map. See ../athens/look.js.
import life from './life.js';
import march from './march.js';
import metro from './metro.js';
import talk from './talk.js';
import * as folk from './upper-look.js';
import * as setts from './setts.js';

const month = new Date().getMonth(), WINTER = month > 9 || month < 5; // from November to May there is snow on Olympus

export default {
  lean: [-0.06, 0],
  kerb: 5.7, // people walk behind the bicycle path of Νίκης
  life, march, metro,
  folk, setts,
  /** Lines as they are since the metro; there are no trolleys. */
  heavy: {
    buses: ['5 Ν. ΚΡΗΝΗ - ΒΕΝΙΖΕΛΟΥ', '10 ΧΑΡΙΛΑΟΥ - Ν.Σ. ΣΤΑΘΜΟΣ', '11 ΠΥΛΑΙΑ - ΠΑΝΕΠΙΣΤΗΜΙΟ', '17 ΤΡΙΑΝΔΡΙΑ - ΑΓ. ΣΟΦΙΑΣ', '21 ΕΥΟΣΜΟΣ - ΕΡΜΟΥ', '33 ΑΓ. ΠΑΝΤΕΛΕΗΜΟΝΑΣ - ΒΕΝΙΖΕΛΟΥ', '39 ΚΗΦΙΣΙΑ - ΔΙΚΑΣΤΗΡΙΑ', '44 ΙΣΤΟΡΙΚΟ ΚΕΝΤΡΟ', '01Χ ΚΤΕΛ - ΑΕΡΟΔΡΟΜΙΟ'],
    trolleys: [],
    coaches: ['ΤΟΥΡΙΣΤΙΚΟ', 'ΕΚΔΡΟΜΗ', 'ΒΕΡΓΙΝΑ - ΜΕΤΕΩΡΑ', 'ΧΑΛΚΙΔΙΚΗ'],
    boards: ['ΜΕΤΑΚΟΜΙΣΕΙΣ Ο ΑΤΛΑΣ', 'ΠΑΓΟΣ - ΑΝΑΨΥΚΤΙΚΑ', 'ΟΠΩΡΟΚΗΠΕΥΤΙΚΑ ΓΕΩΡΓΟΥΛΗΣ', 'ΓΑΛΑΚΤΟΚΟΜΙΚΑ ΧΟΡΤΙΑΤΗΣ', 'ΧΑΡΤΙΚΑ ΧΟΝΔΡΙΚΗ', 'ΕΠΙΠΛΑ ΣΤΗΝ ΠΟΡΤΑ ΣΑΣ', 'ΚΟΥΛΟΥΡΙΑ ΖΕΣΤΑ', 'ΚΑΘΑΡΙΟΤΗΤΑ'],
  },
  bent: true, // lamps and traffic lights hang from pipes that bend over the road, in bare zinc
  metal: 0x9ea5a8,
  privet: true, // where Athens has its fan palms
  climber: 'vine',
  windows: true, // there are shops behind arcades that one looks into: SHOP in tools/site.mjs
  /** How thick the air is, a day for each of these: on two days of five one sees Olympus across the gulf, on one he is a shadow, and on two there is only haze. */
  airs: [0.9, 1, 2.4, 5, 6],
  /** What the dashboard says it is outside, by month. */
  degrees: [6.5, 8, 11, 15.5, 20.5, 25, 27.5, 27, 22.5, 17, 12, 8],
  says: { 'ΠΑΡΙΖΙΑΝΙΚΑ/ΑΠΟ ΠΕΡΙΣΤΕΡΙ': 'ΠΑΡΙΖΙΑΝΙΚΑ/ΑΠΟ ΕΥΟΣΜΟ' },
  town: 'ΔΗΜΟΣ ΘΕΣΣΑΛΟΝΙΚΗΣ',
  /** Olympus and Πιέρια across the gulf, Χορτιάτης behind the city, Πάικο and Κερκίνη in the north: tools/fetch-hills.py and tools/hills.mjs. */
  hills: {
    shape: new URL('./hills/shape.bin', import.meta.url),
    colour: WINTER ? new URL('./hills/winter.avif', import.meta.url) : new URL('./hills/colour.avif', import.meta.url), relief: new URL('./hills/relief.avif', import.meta.url),
    colour512: WINTER ? new URL('./hills/winter-512.avif', import.meta.url) : new URL('./hills/colour-512.avif', import.meta.url), relief512: new URL('./hills/relief-512.avif', import.meta.url),
  },
  slogans: talk.walls,
  /** Αγία Σοφία, Άγιος Δημήτριος, Παναγία Χαλκέων, Αχειροποίητος, the cathedral, Άγιοι Απόστολοι, Παναγία Δεξιά, Προφήτης Ηλίας and Αγία Τριάδα. */
  bells: [[547, -23], [618, -681], [258, -475], [621, -265], [291, 183], [-266, -1140], [949, 94], [670, -933], [1353, 1622]],
};
