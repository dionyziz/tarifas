// What the workers lay over the map of Athens, for them, the tools and the tests: shared code knows it as GROUND from '#ground'. Whoever drives never needs it as a whole, so the page does not load it.
import * as airfield from './airfield.js';
import * as delta from './delta.js';
import { ARROWS, CINEMAS, ENDS, GUIDES, OVER, WAYS } from './avenues-map.js';
import { MARCHES, MARKETS } from './closed.js';
import { RAILS } from './dividers.js';
import * as garden from './garden.js';
import { GONE } from './gone.js';
import { GREENS } from './greens-map.js';
import { KNOWN } from './known.js';
import { PIECES } from './lifts.js';
import { masts, pave } from './quay.js';
import { RIM } from './rim-map.js';
import * as seafront from './seafront.js';
import * as works from './works-map.js';
import { GROVES, LINES, SCHOOLS, TAUGHT } from './yards-map.js';

export default {
  /** By piece of the map: houses that a famous building stands in for (tools/more.mjs), houses whose sort the map does not have right (tools/known.mjs), and houses at its rim that it was made without (tools/rim.mjs). */
  gone: GONE, known: KNOWN, rim: RIM,
  /** Are the quarters with an advert of their own (src/world/posters.js) in this city? And second lines on shop signs that say something else here than in signs.js. */
  quarters: true, says: {},
  /** Pieces that have been made once more, with their bridges and underpasses, and lie in levels/ (tools/levels.mjs). */
  levels: PIECES,
  /** Streets that are closed at times: no bins stand down on the road there (src/world/kerbs.js). */
  shut: [...MARKETS, ...MARCHES],
  /** Guard rails (tools/dividers.mjs), trees on open ground (tools/greens.mjs), schools, fences and groves (tools/yards.mjs), arrows, boards over the lanes, what else the boards say, and cinemas (tools/avenues.mjs), the building sites of the metro (tools/works.mjs). */
  rails: RAILS, greens: GREENS, yards: { GROVES, LINES, SCHOOLS, TAUGHT }, arrows: ARROWS, over: OVER, ways: WAYS, ends: ENDS, guides: GUIDES, cinemas: CINEMAS,
  works: {
    ...works,
    /** What is printed on the hoardings: a promise, and what is left of it. The first only where there was a square. */
    WORDS: [
      ['ΕΞΟΔΟΣ ΠΡΟΣ ΠΛΑΤΕΙΑ', 'ΟΤΑΝ ΞΑΝΑΓΙΝΕΙ'], ['ΤΟ ΜΕΤΡΟ ΕΡΧΕΤΑΙ', 'ΕΩΣ ΤΟΤΕ, ΤΑΞΙ'], ['ΒΡΕΘΗΚΑΝ ΑΡΧΑΙΑ', 'Η ΠΡΩΤΗ ΜΕΛΕΤΗ'], ['ΠΡΟΣΟΧΗ ΣΤΟ ΚΕΝΟ', '28 ΜΕΤΡΑ'],
      ['ΓΟΥΔΗ - ΚΥΨΕΛΗ ΣΕ 13 ΛΕΠΤΑ', 'ΚΑΙ ΔΕΚΑ ΧΡΟΝΙΑ'], ['Ο ΜΕΤΡΟΠΟΝΤΙΚΑΣ', 'ΕΠΕΣΕ ΣΕ ΚΙΝΗΣΗ'], ['ΕΠΟΜΕΝΟΣ ΣΤΑΘΜΟΣ', 'Η ΕΠΟΜΕΝΗ ΓΕΝΙΑ'],
    ],
  },
  /** Parts of the city that somebody has drawn by hand. Each has some of these, all of them for piece i, j of the map:
      tend(c, i, j, fine) changes the piece as it comes in; walls(i, j) says what stops a cab there; draw(i, j, H, fine, quad) goes into the mesh of the houses, and build(P, i, j, H, fine, edge) into the props;
      boards(i, j, H) are its signs, masts(ox, oz, H) its floodlights. They import nothing that asks '#ground'. */
  sites: [garden, { ...seafront, masts, tend: (c, i, j, fine) => pave(c, c.ox, c.oz, fine) }, airfield, delta],
};
