// What the workers lay over the map of Thessaloniki. See ../athens/ground.js.
import * as castle from './castle.js';
import * as folk from './upper.js';
import { ARROWS, CINEMAS, ENDS, GUIDES, OVER, WAYS } from './avenues-map.js';
import centre from './centre.js';
import * as corners from './corners.js';
import { MARCHES, MARKETS } from './closed.js';
import { RAILS } from './dividers.js';
import * as egnatia from './egnatia.js';
import { GREENS } from './greens-map.js';
import * as kalamaria from './kalamaria.js';
import * as seafront from './seafront.js';
import * as works from './works-map.js';
import yannis from './yannis.js';
import { GROVES, LINES, SCHOOLS, TAUGHT } from './yards-map.js';

export default {
  gone: {}, known: {}, rim: {},
  levels: '',
  shut: [...MARKETS, ...MARCHES],
  quarters: false, says: { 'Αθήνα · Μύκονος': 'Θεσσαλονίκη · Χαλκιδική', 'Acropolis view, almost': 'Sea view, almost', 'Πειραιάς · Λονδίνο': 'Θεσσαλονίκη · Λονδίνο' },
  /** How many of ten mulberries of the map are something else. Of the 45,000 trees in the streets most lose their leaves, 1,350 are bitter oranges, and of the evergreen ones the commonest is privet. */
  trees: { orange: 0.05, privet: 0.4 },
  rails: RAILS, greens: GREENS, yards: { GROVES, LINES, SCHOOLS, TAUGHT }, arrows: ARROWS, over: OVER, ways: WAYS, ends: ENDS, guides: GUIDES, cinemas: CINEMAS,
  works: {
    ...works,
    WORDS: [
      ['FLYOVER', 'ΠΕΤΑΜΕ ΤΟΝ ΜΑΪΟ ΤΟΥ 2027'], ['ΧΑΛΑΡΑ', 'ΕΡΓΑΖΟΜΑΣΤΕ'], ['ΕΥΧΑΡΙΣΤΟΥΜΕ ΓΙΑ ΤΗΝ ΥΠΟΜΟΝΗ', 'ΘΑ ΧΡΕΙΑΣΤΕΙ ΚΙ ΑΛΛΗ'], ['ΕΔΩ Ο ΔΡΟΜΟΣ ΘΑ ΠΕΤΑΕΙ', 'ΕΣΕΙΣ ΟΧΙ ΑΚΟΜΑ'],
      ['ΣΗΜΕΡΑ ΦΑΙΝΕΤΑΙ Ο ΟΛΥΜΠΟΣ', 'ΤΟ ΤΕΛΟΣ ΤΩΝ ΕΡΓΩΝ ΟΧΙ'],
    ],
  },
  folk,
  sites: [
    seafront, // the quay along Νίκης and the new promenade
    egnatia,
    corners, // railings, low walls, stone cubes and the like at the large junctions
    centre, // Αριστοτέλους and its columns
    yannis, // the bougatsa shop
    kalamaria,
    castle, // fountains, the tomb and the terrace of the Άνω Πόλη
  ],
};
