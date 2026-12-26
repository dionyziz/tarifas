// What is written over the shops, and the traffic signs. The map knows the names of some shops; for the rest there are only plain
// words and invented families here, no real firms.
import { GROUND } from '#ground';
import { forsaken } from './houses.js';
import { type } from './letters.js';
import { FRONTS, OLD } from './quarters.js';
import { roomOf } from './rooms.js';

const fract = (x) => x - Math.floor(x);

/** What the wall shader draws in bay k of a ground floor on the street: the same sums as pickLayer in materials.js.
    w shop window, t timber front, b big panes, s shutter, d door, nothing for a flat. */
export function bayOf(b, w, k, photo) {
  const seed = b.seed & 255, cell = ((k * 29 + seed * 17 + ((k * seed + 0.5) % 13) * 7) % 100) / 100, h = ((seed * 37 + 0.5) % 100) / 100, bld = photo && b.style === 0 && w.door ? Math.min(h, 0.7) : h;
  if (b.levels > 1 && b.style === 1 && OLD.in.includes(b.q) && !forsaken(b)) return k === Math.floor(w.n * 0.5) ? 'd' : (seed * 13) % 10 < OLD.houses ? (cell < OLD.timber ? 't' : cell < OLD.window ? 'w' : '') : '';
  if (b.levels < 2 || (b.style !== 0 && b.style !== 2 && b.style !== 5)) return '';
  if (b.style === 0 && (photo ? k + 1 === w.door : k === Math.floor(h * w.n))) return 'd';
  if (b.homely) return '';
  if (b.style) return bld < 0.5 || cell < 0.4 ? 'b' : 'w';
  if (bld >= 0.76) return '';
  const F = FRONTS[b.q || 0];
  return cell < F[0] ? 'w' : cell < F[1] ? 't' : cell < F[3] ? 's' : 'b';
}

const COLOURS = {
  green: ['#0b7f45', '#ffffff'], blue: ['#1c3f8f', '#ffffff'], sky: ['#2b7ab5', '#ffffff'], red: ['#b3202a', '#ffffff'], wine: ['#5b1524', '#f0dcc0'], orange: ['#cf5f1a', '#ffffff'],
  yellow: ['#f1c21b', '#20242a'], cream: ['#f1ead8', '#5a3a1e'], white: ['#f4f3ee', '#22252a'], rosso: ['#f8f6f0', '#b3202a'], azure: ['#f1f3f5', '#1c3f8f'], leaf: ['#f3f4ea', '#1d6b3a'],
  black: ['#1c1e21', '#f4efe2'], gold: ['#20242a', '#e6c26c'], brown: ['#4a2e1c', '#f0e3cc'], teal: ['#0d5f66', '#ffffff'], mint: ['#cfe3d8', '#14523c'], rose: ['#b44a74', '#ffffff'], grey: ['#5d6266', '#ffffff'],
};
/** How strongly a lit board glows: pale plastic less than white letters on a dark one, or nothing on it could be read. */
export const shine = (col) => (parseInt(COLOURS[col][0].slice(3, 5), 16) > 175 ? 0.42 : 1.05);

// words | second line | colours | fronts it suits | how common | what hangs out over the pavement | letters, see letters.js
/** What a second line says elsewhere: GROUND.says of the city. */
const here = (sub) => GROUND.says[sub] ?? sub;
const trades = (list) => list.map(([words, sub, cols, on, often, out, faces, menu]) => ({ words: words.split('|'), sub: here(sub), cols: cols.split(' '), on, often, out, faces: faces.split(' '), menu }));
const TRADES = trades([
  ['ΦΑΡΜΑΚΕΙΟ', 'φάρμακα · καλλυντικά', 'green green leaf', 'wb', 5, 'cross', 'plain soft tight'],
  ['ΦΟΥΡΝΟΣ|ΑΡΤΟΠΟΙΕΙΟ|ΑΡΤΟΖΑΧΑΡΟΠΛΑΣΤΕΙΟ', 'ψωμί · κουλούρια · πίτες', 'brown cream yellow orange', 'wt', 6, 'loaf', 'brush soft slab didot lady'],
  ['ΚΑΦΕ|CAFE|ΚΑΦΕΚΟΠΤΕΙΟ', 'καφές · σάντουιτς · χυμοί', 'black brown gold teal cream', 'wtb', 7, 'cup', 'round thin slab brush fat'],
  ['ΚΑΦΕΝΕΙΟ|ΟΥΖΕΡΙ|ΤΑΒΕΡΝΑ|ΜΕΖΕΔΟΠΩΛΕΙΟ|ΟΙΝΟΜΑΓΕΙΡΕΙΟ', 'από το 1962', 'cream azure brown wine', 't', 9, '', 'didot brush slab'],
  ['ΣΟΥΒΛΑΚΙΑ|ΨΗΤΟΠΩΛΕΙΟ|ΟΒΕΛΙΣΤΗΡΙΟ', 'γύρος · καλαμάκι · πίτα', 'red yellow rosso orange', 'wt', 6, 'word', 'tight soft fat comic'],
  ['ΨΙΛΙΚΑ|ΜΙΝΙ ΜΑΡΚΕΤ|ΠΑΝΤΟΠΩΛΕΙΟ', 'τσιγάρα · αναψυκτικά · πάγος', 'yellow blue red green', 'w', 6, 'word', 'tight plain comic'],
  ['ΟΠΩΡΟΠΩΛΕΙΟ|ΦΡΟΥΤΑ – ΛΑΧΑΝΙΚΑ|ΜΑΝΑΒΙΚΟ', '', 'green leaf yellow', 'ws', 4, '', 'comic soft tight'],
  ['ΚΡΕΟΠΩΛΕΙΟ|ΚΡΕΑΤΑ – ΠΟΥΛΕΡΙΚΑ', '', 'red rosso wine', 'w', 3, 'word', 'slab tight fat'],
  ['ΙΧΘΥΟΠΩΛΕΙΟ', 'φρέσκα ψάρια', 'azure sky', 'w', 1, '', 'brush tight comic'],
  ['ΟΠΤΙΚΑ|ΟΠΤΙΚΟΣ ΟΙΚΟΣ', 'γυαλιά · φακοί επαφής', 'azure black sky white', 'wb', 4, 'specs', 'thin round tech'],
  ['ΚΟΜΜΩΤΗΡΙΟ|ΚΟΜΜΩΣΕΙΣ', '*', 'black rose gold white', 'wtb', 5, 'word', 'thin round lady brush'],
  ['ΚΟΥΡΕΙΟ', '', 'white rosso blue', 'wt', 2, 'pole', 'slab tight'],
  ['ΚΑΘΑΡΙΣΤΗΡΙΟ|ΣΤΕΓΝΟΚΑΘΑΡΙΣΤΗΡΙΟ', 'σιδέρωμα · χαλιά', 'azure sky teal', 'w', 3, '', 'soft comic round'],
  ['ΛΑΧΕΙΑ – ΠΡΟΓΝΩΣΤΙΚΑ|ΛΑΧΕΙΑ', 'κάθε Κυριακή κληρώνει', 'orange blue yellow', 'w', 4, 'word', 'tight fat'],
  ['ΒΙΒΛΙΟΠΩΛΕΙΟ|ΒΙΒΛΙΟΧΑΡΤΟΠΩΛΕΙΟ', 'σχολικά · φωτοτυπίες', 'wine cream blue leaf', 'wt', 4, '', 'didot lady slab'],
  ['ΥΠΟΔΗΜΑΤΑ|ΕΝΔΥΜΑΤΑ|ΓΥΝΑΙΚΕΙΑ|ΠΑΙΔΙΚΑ|ΕΣΩΡΟΥΧΑ', '', 'white black gold rose grey', 'wb', 8, '', 'lady thin didot tight'],
  ['ΥΦΑΣΜΑΤΑ|ΛΕΥΚΑ ΕΙΔΗ|ΚΟΥΡΤΙΝΕΣ|ΝΥΦΙΚΑ', '', 'cream azure wine white', 'wb', 3, '', 'lady didot'],
  ['ΚΟΣΜΗΜΑΤΑ|ΩΡΟΛΟΓΙΑ|ΧΡΥΣΟΧΟΕΙΟ', '', 'gold wine black', 'wt', 3, '', 'lady didot thin'],
  ['ΖΑΧΑΡΟΠΛΑΣΤΕΙΟ', 'γλυκά · παγωτό', 'rose cream mint brown', 'wtb', 3, 'word', 'brush lady round comic'],
  ['ΑΝΘΟΠΩΛΕΙΟ|ΑΝΘΗ', 'μπουκέτα · φυτά', 'leaf green mint', 'wt', 3, 'word', 'brush comic lady'],
  ['ΚΙΝΗΤΑ – ΕΠΙΣΚΕΥΕΣ|ΥΠΟΛΟΓΙΣΤΕΣ', '', 'sky orange black', 'w', 3, 'word', 'tech round'],
  ['ΚΛΕΙΔΙΑ – ΚΛΕΙΔΑΡΙΕΣ|ΚΛΕΙΔΑΡΑΣ', '', 'yellow red blue', 'ws', 3, 'key', 'tight comic'],
  ['ΧΡΩΜΑΤΑ – ΣΙΔΗΡΙΚΑ|ΣΙΔΗΡΙΚΑ|ΕΡΓΑΛΕΙΑ', '', 'azure yellow red', 'wst', 4, '', 'slab tight fat'],
  ['ΗΛΕΚΤΡΟΛΟΓΙΚΑ|ΦΩΤΙΣΤΙΚΑ', '', 'yellow azure blue', 'wsb', 4, '', 'tight tech plain'],
  ['ΥΔΡΑΥΛΙΚΑ|ΕΙΔΗ ΥΓΙΕΙΝΗΣ|ΑΛΟΥΜΙΝΙΑ|ΤΖΑΜΙΑ – ΚΑΘΡΕΠΤΕΣ', '', 'azure sky white', 'sb', 5, '', 'tight plain soft'],
  ['ΣΥΝΕΡΓΕΙΟ ΑΥΤΟΚΙΝΗΤΩΝ|ΕΛΑΣΤΙΚΑ|ΑΝΤΑΛΛΑΚΤΙΚΑ|ΜΟΤΟΣΥΚΛΕΤΕΣ|ΦΑΝΟΠΟΙΕΙΟ', '', 'yellow red blue white', 's', 9, '', 'tight slab tech fat'],
  ['ΤΑΠΕΤΣΑΡΙΕΣ|ΞΥΛΟΥΡΓΕΙΟ|ΤΥΠΟΓΡΑΦΕΙΟ|ΑΠΟΘΗΚΗ|ΧΟΝΔΡΙΚΗ', '', 'cream white grey', 's', 6, '', 'slab plain didot'],
  ['ΕΠΙΠΛΑ|ΣΤΡΩΜΑΤΑ|ΧΑΛΙΑ|ΠΛΑΚΑΚΙΑ', '', 'red white black orange', 'b', 6, '', 'lady thin tight fat'],
  ['ΦΡΟΝΤΙΣΤΗΡΙΟ|ΞΕΝΕΣ ΓΛΩΣΣΕΣ|ΣΧΟΛΗ ΟΔΗΓΩΝ', '', 'blue yellow orange sky', 'b', 5, '', 'slab comic tight'],
  ['ΑΚΙΝΗΤΑ|ΑΣΦΑΛΕΙΕΣ|ΛΟΓΙΣΤΙΚΟ ΓΡΑΦΕΙΟ|ΤΑΞΙΔΙΑ', '', 'blue teal white', 'wb', 4, '', 'plain thin tech'],
]);
/** What people keep shop with in the parts of town of quarters.js, on top of all that. The last word: what stands outside (see signsMesh in chunk.worker.js). */
const LOCAL = [
  null,
  trades([
    ['ΒΙΒΛΙΟΠΩΛΕΙΟ|ΕΚΔΟΣΕΙΣ|ΠΑΛΙΑ ΒΙΒΛΙΑ|ΚΟΜΙΚΣ', 'αγορά · πώληση · καβγάς', 'wine black cream rosso', 'wtb', 9, '', 'slab didot comic'],
    ['ΔΙΣΚΟΙ|ΒΙΝΥΛΙΑ|ΔΙΣΚΟΙ – ΒΙΝΥΛΙΑ', 'ροκ · ρεμπέτικα · μπάσο', 'black yellow rosso', 'wt', 5, 'word', 'fat tight comic'],
    ['ΚΙΘΑΡΕΣ|ΜΟΥΣΙΚΑ ΟΡΓΑΝΑ|ΕΝΙΣΧΥΤΕΣ', 'επισκευές · μαθήματα', 'black gold wine', 'wtb', 4, 'word', 'slab fat brush'],
    ['ΦΩΤΟΤΥΠΙΕΣ|ΒΙΒΛΙΟΔΕΣΙΕΣ|ΦΩΤΟΤΥΠΙΕΣ – ΠΤΥΧΙΑΚΕΣ', '3 λεπτά η σελίδα', 'yellow azure white', 'ws', 6, 'word', 'tight plain'],
    ['ΚΑΦΕΝΕΙΟ|ΡΑΚΑΔΙΚΟ|ΜΠΑΡ|ΟΙΝΟΜΑΓΕΙΡΕΙΟ', 'ανοιχτά ως αργά', 'black wine teal brown', 'wtb', 9, 'word', 'brush comic slab fat'],
    ['ΤΥΠΟΓΡΑΦΕΙΟ|ΑΦΙΣΕΣ|ΜΕΤΑΞΟΤΥΠΙΕΣ', '', 'cream black grey', 's', 7, '', 'slab tight'],
    ['ΣΤΕΚΙ|ΣΥΛΛΟΓΟΣ ΚΑΤΟΙΚΩΝ|ΣΥΛΛΟΓΙΚΗ ΚΟΥΖΙΝΑ', 'κάθε μέρα εκτός από σήμερα', 'black rosso cream', 'st', 5, '', 'comic fat'],
  ]),
  trades([
    ['ΓΟΥΝΕΣ|ΥΨΗΛΗ ΡΑΠΤΙΚΗ|ΒΡΑΔΥΝΑ', 'κατόπιν ραντεβού', 'black gold cream', 'wb', 6, '', 'lady didot'],
    ['BOUTIQUE|ATELIER|MAISON|COLLECTION', 'Αθήνα · Μύκονος', 'black white cream gold', 'wbt', 9, '', 'thin lady didot'],
    ['ΚΟΣΜΗΜΑΤΑ|ΩΡΟΛΟΓΙΑ|ΔΙΑΜΑΝΤΙΑ', 'από πάππου προς πάππον', 'gold black wine', 'wt', 6, '', 'didot lady thin'],
    ['GALLERY|ΓΚΑΛΕΡΙ|ΑΝΤΙΚΕΣ', 'εγκαίνια κάθε Πέμπτη', 'white black grey', 'wb', 5, '', 'thin slab'],
    ['ΠΛΑΣΤΙΚΗ ΧΕΙΡΟΥΡΓΙΚΗ|ΔΕΡΜΑΤΟΛΟΓΟΣ|ΚΛΙΝΙΚΗ ΜΑΛΛΙΩΝ', 'διακριτικά', 'white mint grey', 'b', 5, '', 'thin round'],
    ['ΑΡΩΜΑΤΑ|ΚΑΛΛΥΝΤΙΚΑ|ΔΕΡΜΑΤΙΝΑ', '', 'cream black rose', 'w', 4, '', 'lady thin'],
    ['ΚΑΦΕ|ΠΑΤΙΣΕΡΙ|BRASSERIE', 'από τις 11, μη βιάζεστε', 'black cream teal', 'wtb', 6, '', 'didot thin lady'],
    ['ΙΔΙΩΤΙΚΗ ΤΡΑΠΕΖΙΚΗ|ΣΥΜΒΟΛΑΙΟΓΡΑΦΕΙΟ|ΑΚΙΝΗΤΑ', '', 'gold white grey', 'b', 3, '', 'didot thin'],
  ]),
  trades([
    ['ΤΑΒΕΡΝΑ|ΨΑΡΟΤΑΒΕΡΝΑ|ΟΥΖΕΡΙ|TAVERNA|ΜΟΥΣΑΚΑΣ', 'traditional Greek food', 'azure cream brown blue', 'wt', 12, '', 'brush didot slab', 'dishes'],
    ['SOUVENIRS|ΕΙΔΗ ΔΩΡΩΝ|ΕΝΘΥΜΙΑ|GREEK ART|ΛΑΪΚΗ ΤΕΧΝΗ', 'magnets · sandals · evil eye', 'azure blue yellow white', 'wt', 13, 'word', 'didot tight comic', 'rack'],
    ['ΣΑΝΔΑΛΙΑ|ΔΕΡΜΑΤΙΝΑ|LEATHER', 'handmade, mostly', 'brown cream', 'wt', 5, 'word', 'slab brush', 'rack'],
    ['ΚΟΜΠΟΛΟΓΙΑ|ΑΣΗΜΙΚΑ|ΚΕΡΑΜΙΚΑ', '', 'gold azure wine', 'wt', 5, '', 'didot lady'],
    ['ROOMS|ΔΩΜΑΤΙΑ|ROOF GARDEN', 'Acropolis view, almost', 'azure white cream', 'tb', 4, 'word', 'thin didot soft'],
    ['ΠΑΓΩΤΟ|GELATO|ΛΟΥΚΟΥΜΑΔΕΣ', '', 'rose mint cream', 'w', 4, 'word', 'round brush'],
    ['ΚΑΦΕΝΕΙΟ', 'από το 1909', 'cream wine azure', 't', 4, '', 'didot brush', 'dishes'],
  ]),
  // the port
  trades([
    ['ΕΙΣΙΤΗΡΙΑ|ΑΚΤΟΠΛΟΪΚΑ ΕΙΣΙΤΗΡΙΑ|FERRY TICKETS|TICKETS – ΕΙΣΙΤΗΡΙΑ', 'Κυκλάδες · Κρήτη · Δωδεκάνησα', 'blue yellow sky white', 'wb', 15, 'word', 'tight plain fat'],
    ['ΝΑΥΤΙΛΙΑΚΟ ΠΡΑΚΤΟΡΕΙΟ|ΝΑΥΤΙΛΙΑΚΗ ΕΤΑΙΡΕΙΑ|SHIPPING AGENCY|ΝΗΟΓΝΩΜΩΝ', 'Πειραιάς · Λονδίνο', 'azure white blue grey', 'b', 9, '', 'plain thin didot'],
    ['ΝΑΥΤΙΛΙΑΚΑ ΕΙΔΗ|ΕΦΟΔΙΑΣΜΟΙ ΠΛΟΙΩΝ|SHIP SUPPLIES|ΣΧΟΙΝΙΑ – ΑΛΥΣΙΔΕΣ', 'σημαίες · σωσίβια · άγκυρες', 'blue yellow azure cream', 'wst', 8, '', 'slab tight'],
    ['ΣΤΟΛΕΣ ΝΑΥΤΙΚΩΝ|ΝΑΥΤΙΚΕΣ ΣΤΟΛΕΣ', 'γαλόνια στο λεπτό', 'azure cream gold', 'wt', 3, '', 'didot slab'],
    ['ΤΥΡΟΠΙΤΕΣ|ΚΑΦΕ – ΣΑΝΤΟΥΙΤΣ|SNACK BAR', 'το πλοίο δεν περιμένει', 'brown yellow red cream', 'wt', 8, 'cup', 'tight brush fat'],
    ['ΞΕΝΟΔΟΧΕΙΟ|HOTEL|ΔΩΜΑΤΙΑ', 'και για λίγες ώρες', 'azure wine blue', 'tb', 4, 'word', 'slab didot tight'],
    ['ΦΥΛΑΞΗ ΑΠΟΣΚΕΥΩΝ|LUGGAGE|ΒΑΛΙΤΣΕΣ', 'μέχρι να γυρίσετε', 'yellow red blue', 'ws', 4, 'word', 'tight plain'],
    ['ΣΥΝΑΛΛΑΓΜΑ|EXCHANGE', '', 'yellow blue green', 'w', 3, 'word', 'tight tech'],
    ['ΜΗΧΑΝΟΥΡΓΕΙΟ|ΕΠΙΣΚΕΥΕΣ ΠΛΟΙΩΝ|ΝΑΥΤΙΚΕΣ ΜΗΧΑΝΕΣ', '', 'azure yellow grey', 's', 9, '', 'slab tight'],
  ]),
  // Πασαλιμάνι
  trades([
    ['CAFE|ΚΑΦΕ|ΚΑΦΕΤΕΡΙΑ', 'μπροστά στα κότερα', 'cream teal black sky white', 'wtb', 14, 'cup', 'round brush thin'],
    ['ΠΑΓΩΤΟ|ΖΑΧΑΡΟΠΛΑΣΤΕΙΟ|ΛΟΥΚΟΥΜΑΔΕΣ', 'χωνάκι για τη βόλτα', 'rose mint cream', 'wt', 7, 'word', 'round brush lady'],
    ['ΕΙΔΗ ΣΚΑΦΩΝ|YACHTING|ΕΙΔΗ ΑΛΙΕΙΑΣ', 'πετονιές · πανιά · σωσίβια', 'azure blue white', 'wbs', 6, '', 'slab thin'],
    ['ΟΥΖΕΡΙ|ΜΕΖΕΔΟΠΩΛΕΙΟ|ΨΑΡΟΤΑΒΕΡΝΑ', 'ό,τι βγάλει το δίχτυ', 'azure cream blue', 'wt', 7, '', 'brush didot slab', 'dishes'],
    ['BAR|COCKTAIL BAR', 'ως το πρωί, αν αντέχετε', 'black gold teal', 'wtb', 6, 'word', 'thin brush round'],
    ['ΕΝΔΥΜΑΤΑ|ΥΠΟΔΗΜΑΤΑ|ΜΑΓΙΟ', '', 'white black rose', 'wb', 5, '', 'thin lady'],
  ]),
  // Μικρολίμανο
  trades([
    ['ΨΑΡΟΤΑΒΕΡΝΑ|ΨΑΡΟΤΑΒΕΡΝΑ|FISH TAVERNA|ΨΑΡΙΑ – ΘΑΛΑΣΣΙΝΑ', 'τα ρωτήσαμε, είναι φρέσκα', 'azure cream blue white', 'wtb', 16, '', 'brush didot slab lady', 'dishes'],
    ['ΟΥΖΕΡΙ|ΘΑΛΑΣΣΙΝΑ|ΟΣΤΡΑΚΑ', 'από το 1951', 'azure cream teal brown', 'wtb', 8, '', 'didot brush', 'dishes'],
    ['CAFE|BAR', 'με θέα τα κατάρτια', 'white black teal', 'wtb', 5, 'cup', 'thin brush round'],
    ['ΠΑΓΩΤΟ|GELATO', '', 'rose mint cream', 'w', 2, 'word', 'round brush'],
  ]),
  // Καστέλλα
  trades([
    ['ΚΑΦΕΝΕΙΟ|ΤΑΒΕΡΝΑ|ΟΥΖΕΡΙ', 'με θέα, αν ανεβείτε', 'cream azure brown', 'wt', 9, '', 'didot brush slab', 'dishes'],
    ['ΦΟΥΡΝΟΣ|ΑΡΤΟΠΟΙΕΙΟ', 'ψωμί · κουλούρια · λαγάνα', 'brown cream', 'wt', 5, 'loaf', 'brush didot'],
    ['ΨΙΛΙΚΑ|ΠΑΝΤΟΠΩΛΕΙΟ', 'κι από το μπαλκόνι με το καλάθι', 'yellow azure cream', 'wt', 5, '', 'slab comic'],
  ]),
  // Νέα Σμύρνη
  trades([
    ['ΖΑΧΑΡΟΠΛΑΣΤΕΙΟ|ΓΛΥΚΑ', 'όπως στη Σμύρνη', 'cream wine rose gold', 'wtb', 8, 'word', 'didot lady brush'],
    ['ΣΟΥΤΖΟΥΚΑΚΙΑ|ΜΙΚΡΑΣΙΑΤΙΚΗ ΚΟΥΖΙΝΑ|ΜΕΖΕΔΟΠΩΛΕΙΟ', 'η συνταγή ήρθε με το καράβι', 'wine cream brown azure', 'wt', 8, '', 'didot slab brush', 'dishes'],
    ['ΠΑΣΤΟΥΡΜΑΣ – ΣΟΥΤΖΟΥΚΙ|ΜΠΑΧΑΡΙΚΑ|ΚΑΦΕΚΟΠΤΕΙΟ', 'από το 1926', 'brown gold cream', 'wt', 5, '', 'didot slab'],
    ['ΚΑΦΕΤΕΡΙΑ|CAFE|ΚΑΦΕ', 'στην πλατεία, όπως πάντα', 'black teal cream', 'wtb', 9, 'cup', 'round thin brush'],
    ['ΧΑΛΙΑ|ΥΦΑΣΜΑΤΑ', '', 'wine cream', 'b', 2, '', 'didot lady'],
  ]),
  // Φάληρο to Γλυφάδα
  trades([
    ['BOUTIQUE|ΜΑΓΙΟ|SWIMWEAR|COLLECTION', 'όλο τον χρόνο καλοκαίρι', 'white black cream gold', 'wbt', 10, '', 'thin lady didot'],
    ['ΚΑΦΕ|BRUNCH|ESPRESSO BAR', 'avocado, φυσικά', 'black white mint cream', 'wtb', 11, 'cup', 'thin round lady'],
    ['ΑΚΙΝΗΤΑ|REAL ESTATE', 'θέα θάλασσα, αν σκύψετε', 'white azure gold', 'wb', 8, '', 'thin plain'],
    ['ΠΑΓΩΤΟ|GELATO|ΖΑΧΑΡΟΠΛΑΣΤΕΙΟ', '', 'rose mint white', 'wt', 6, 'word', 'round lady brush'],
    ['YACHTING|SURF – SUP|ΕΙΔΗ ΘΑΛΑΣΣΗΣ', '', 'azure white sky', 'wbs', 5, '', 'thin slab'],
    ['ΘΑΛΑΣΣΙΝΑ|SUSHI|ΨΑΡΟΤΑΒΕΡΝΑ', 'τραπέζι από χθες', 'black white azure', 'wtb', 6, '', 'thin brush didot', 'dishes'],
    ['PILATES|ΓΥΜΝΑΣΤΗΡΙΟ|SPA|ΑΙΣΘΗΤΙΚΗ', 'για το μαγιό', 'mint white grey rose', 'b', 5, '', 'thin round'],
    ['ΟΠΤΙΚΑ|ΓΥΑΛΙΑ ΗΛΙΟΥ', '', 'black white', 'wb', 4, 'specs', 'thin round'],
  ]),
  // Κουκάκι
  trades([
    ['ΚΑΦΕ|ESPRESSO BAR|BRUNCH', 'πρωινό ως τις πέντε', 'black cream mint teal', 'wtb', 13, 'cup', 'round thin brush slab'],
    ['ΠΛΥΝΤΗΡΙΟ|LAUNDRY|SELF SERVICE LAUNDRY', 'μία κάλτσα χάνεται πάντα', 'azure sky mint white', 'wb', 8, 'word', 'round soft comic'],
    ['ΦΥΛΑΞΗ ΑΠΟΣΚΕΥΩΝ|LUGGAGE STORAGE', 'τις ακούμε που έρχονται', 'yellow orange blue', 'wsb', 5, 'word', 'tight plain round'],
    ['ΚΛΕΙΔΙΑ|ΚΛΕΙΔΙΑ – ΚΛΕΙΔΟΘΗΚΕΣ', 'ο κωδικός είναι 1234', 'yellow red blue', 'ws', 5, 'key', 'tight comic'],
    ['ΔΩΜΑΤΙΑ|ROOMS|APARTMENTS', 'πρώην διαμέρισμα', 'white azure cream', 'tb', 6, 'word', 'thin didot soft'],
    ['ΚΑΦΕΝΕΙΟ', 'το τελευταίο', 'cream azure brown', 't', 6, '', 'didot brush', 'dishes'],
    ['ΤΑΒΕΡΝΑ|ΜΕΖΕΔΟΠΩΛΕΙΟ|ΟΙΝΟΜΑΓΕΙΡΕΙΟ', 'μας βρήκαν κι εμάς', 'cream brown wine azure', 'wt', 8, '', 'brush didot slab', 'dishes'],
    ['ΦΟΥΡΝΟΣ|ΑΡΤΟΠΟΙΕΙΟ', 'με προζύμι, όπως όλοι', 'brown cream yellow', 'wt', 6, 'loaf', 'brush slab soft'],
    ['ΓΚΑΛΕΡΙ|ΕΡΓΑΣΤΗΡΙ ΚΕΡΑΜΙΚΗΣ|ART SPACE', 'πρώην συνεργείο', 'white black grey', 'wts', 6, '', 'thin slab'],
    ['VINTAGE|ΠΑΛΑΙΟΠΩΛΕΙΟ', 'της γιαγιάς σας, ακριβότερα', 'cream rose teal', 'wt', 5, '', 'lady slab comic'],
  ]),
];

const FAMILIES = ['Περδικούλης', 'Καλαμιδάς', 'Μερκουλάκης', 'Σταμπολίδης', 'Τσιρογιάννης', 'Ξυδάκης', 'Μπαρδάκης', 'Δρακουλίδης', 'Κουκουλάς', 'Αλεβιζάκης', 'Ροδοπούλης', 'Λαμπαδάς', 'Τρυφωνίδης', 'Καρυδάς', 'Φουντουλάκης', 'Ζαχαράκης'];
const LETTERS = 'ΓΚΔΝΠΣΑΜΕΘ', GIRLS = ['Βάσω', 'Κική', 'Μαρία', 'Ελένη', 'Σοφία', 'Τούλα', 'Ντίνα', 'Ρένα'];
export const pick = (a, q) => a[Math.min(a.length - 1, Math.floor(q * a.length))];

/** Somebody to keep shop behind a front of sort `on`; r(k) gives its own random numbers, `not` are the trades next door, part: of town. */
export function trade(on, r, not, part) {
  const own = LOCAL[part]?.filter((t) => t.on.includes(on) && !not.includes(t)), fit = own?.length && r(16) < 0.78 ? own : TRADES.filter((t) => t.on.includes(on) && !not.includes(t));
  let q = r(1) * fit.reduce((s, t) => s + t.often, 0);
  const t = fit.find((t) => (q -= t.often) < 0) || fit[0], who = pick(FAMILIES, r(2)), a = pick(LETTERS, r(3));
  const word = pick(t.words, r(4)), firm = r(5) < 0.3 ? `Αφοί ${who.slice(0, -1)}` : r(5) < 0.45 ? `${a}. ${who} & Υιοί` : `${a}. ${who}`;
  const sub = t.sub === '*' ? pick(GIRLS, r(6)) : r(6) < 0.4 ? t.sub : r(6) < 0.85 ? firm : '';
  return { t, word, sub, col: pick(t.cols, r(7)), face: pick(t.faces, r(8)), out: t.out, room: roomOf(word) };
}

/** How a board is made: 0 light box, 1 letters on a dark or coloured band, 2 timber, 3 two colours side by side, 4 painted long ago. */
export const lookOf = (s, r) => (s.col === 'brown' || s.col === 'wine' ? (r(10) < 0.5 ? 2 : 1) : r(10) < 0.42 ? 0 : r(10) < 0.68 ? 1 : r(10) < 0.86 ? 3 : 4);

/** Letters nobody had when boards were of timber or painted by hand. */
const LATER = /^(thin|tech|round|comic|fat)$/;
/** What small letters can be read in, under a word in the others. */
const CALM = /^(didot|slab|soft|tight|lady|comic|thin)$/;
function line(g, text, x, y, size, wide, face, weight = 700) {
  g.font = type(face, size, weight);
  const w = g.measureText(text).width;
  if (w > wide) g.font = type(face, Math.max(size * 0.72, (size * wide) / w), weight);
  g.fillText(text, x, y, wide);
}

/** Paints a board W by H (a pixel is as wide as it is high) at the origin. */
export function paintBoard(g, W, H, { word, sub, col, look, q = 0.5, face = 'plain' }) {
  let [back, ink] = COLOURS[col];
  const font = (look === 2 || look === 4) && LATER.test(face) ? (q < 0.5 ? 'didot' : 'slab') : face, small = CALM.test(font) ? font : 'plain';
  if (look === 4) back = '#ddd5c2';
  g.fillStyle = back;
  g.fillRect(0, 0, W, H);
  let x0 = 0;
  if (look === 2) {
    g.fillStyle = 'rgba(0,0,0,.28)';
    for (let y = H / 4; y < H - 1; y += H / 4) g.fillRect(0, y, W, 1.5);
    g.strokeStyle = ink;
    g.lineWidth = 1.5;
    g.strokeRect(5, 5, W - 10, H - 10);
  } else if (look === 3) {
    x0 = Math.min(W * 0.24, H * 1.1);
    g.fillStyle = ink;
    g.fillRect(0, 0, x0, H);
    g.fillStyle = back;
    g.beginPath(), g.arc(x0 / 2, H / 2, H * 0.27, 0, 6.3), g.fill();
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.font = type(font, H * 0.38);
    g.fillText((sub.match(/[Α-Ω]/) || word)[0], x0 / 2, H * 0.63);
  } else if (look === 0) {
    g.strokeStyle = 'rgba(60,62,64,.75)';
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, W - 3, H - 3);
    if (q > 0.6 && !sub) (g.fillStyle = ink), g.fillRect(3, H - 9, W - 6, 5);
  }
  g.fillStyle = look === 4 ? pick(['#7d2a24', '#27406f', '#2f2c28'], q) : ink;
  const mid = x0 + (W - x0) / 2, wide = W - x0 - 18;
  if (sub && W > H * 5.2 && q < 0.65) {
    // the trade on the left, the family on the right
    g.textAlign = 'left', line(g, word, x0 + 12, H * 0.68, H * 0.52, wide * 0.62, font);
    g.textAlign = 'right', line(g, sub, W - 12, H * 0.65, H * 0.3, wide * 0.32, small, 500);
  } else if (sub) {
    g.textAlign = 'center', line(g, word, mid, H * 0.57, H * 0.48, wide, font);
    line(g, sub, mid, H * 0.86, H * 0.24, wide, small, 500);
  } else g.textAlign = 'center', line(g, word, mid, H * 0.7, H * 0.58, wide, font);
  if (look !== 4) return;
  // sixty summers
  for (let k = 0; k < 14; k++) (g.fillStyle = `rgba(${k % 2 ? '221,213,194' : '120,100,76'},${0.12 + 0.02 * k})`), g.fillRect(fract(q * 7.7 + k * 0.618) * W, fract(k * 0.37 + q) * H * 0.7, 2 + (k % 3), H * (0.3 + 0.05 * k));
}

/** The small sign that sticks out from the wall. */
export function paintBlade(g, S, { word, col, out, face = 'plain' }) {
  const [back, ink] = COLOURS[col];
  g.fillStyle = back;
  g.fillRect(0, 0, S, S);
  g.strokeStyle = g.fillStyle = ink;
  g.lineWidth = S * 0.035;
  g.strokeRect(S * 0.05, S * 0.05, S * 0.9, S * 0.9);
  g.lineWidth = S * 0.055;
  g.textAlign = 'center';
  const ring = (x, y, a, b = a, t0 = 0, t1 = 6.3) => (g.beginPath(), g.ellipse(x * S, y * S, a * S, b * S, 0, t0, t1));
  if (out === 'cup') {
    ring(0.46, 0.4, 0.2, 0.26, 0, 3.15), g.fill(), ring(0.67, 0.48, 0.08), g.stroke();
    g.fillRect(S * 0.22, S * 0.7, S * 0.5, S * 0.05);
    for (const x of [0.38, 0.54]) g.fillRect(x * S, S * 0.2, S * 0.035, S * 0.14);
  } else if (out === 'loaf') {
    ring(0.5, 0.5, 0.34, 0.19), g.fill();
    g.strokeStyle = back;
    for (const x of [0.32, 0.46, 0.6]) g.beginPath(), g.moveTo(x * S, S * 0.6), g.lineTo((x + 0.09) * S, S * 0.38), g.stroke();
  } else if (out === 'specs') {
    ring(0.29, 0.5, 0.16), g.stroke(), ring(0.71, 0.5, 0.16), g.stroke();
    ring(0.5, 0.48, 0.06, 0.05, 3.14, 6.3), g.stroke();
  } else if (out === 'key') {
    ring(0.32, 0.36, 0.14), g.stroke();
    g.beginPath(), g.moveTo(S * 0.42, S * 0.46), g.lineTo(S * 0.76, S * 0.8), g.moveTo(S * 0.66, S * 0.7), g.lineTo(S * 0.75, S * 0.61), g.stroke();
  } else if (out === 'pole') {
    ['#b3202a', '#ffffff', '#1c3f8f', '#ffffff'].forEach((c, k) => { for (let y = k; y < 12; y += 4) (g.fillStyle = c), g.beginPath(), [[0.36, 0], [0.64, -0.12], [0.64, -0.045], [0.36, 0.075]].forEach(([x, d]) => g.lineTo(x * S, S * Math.max(0.1, Math.min(0.9, 0.1 + y * 0.075 + d)))), g.fill(); });
  } else {
    const at = word.split(/ – | /), n = Math.min(at.length, 3);
    for (let k = 0; k < n; k++) line(g, at[k], S / 2, S * (0.56 + (k - (n - 1) / 2) * 0.27), S * 0.24, S * 0.82, face);
  }
}

/** The cross of a pharmacy, in rings of small lamps. */
export function paintCross(g, S) {
  g.fillStyle = '#06331c';
  g.fillRect(0, 0, S, S);
  g.lineWidth = S * 0.045;
  for (const [d, c] of [[0.05, '#19e07a'], [0.13, '#0fae5c'], [0.21, '#8dffc4']]) {
    const a = 1 / 3 + d * 0.72, z = 1 - d, b = 1 - a;
    g.strokeStyle = c;
    g.beginPath();
    for (const [x, y] of [[a, d], [b, d], [b, a], [z, a], [z, b], [b, b], [b, z], [a, z], [a, b], [d, b], [d, a], [a, a]]) g.lineTo(x * S, y * S);
    g.closePath(), g.stroke();
  }
}

// ---------------------------------------------------------------- traffic signs, as in the Greek highway code
const ROUND = Array.from({ length: 12 }, (_, k) => [Math.cos((k + 0.5) * Math.PI / 6), Math.sin((k + 0.5) * Math.PI / 6)]), OCT = Array.from({ length: 8 }, (_, k) => [Math.cos((k + 0.5) * Math.PI / 4) / 0.924, Math.sin((k + 0.5) * Math.PI / 4) / 0.924]);
const DOWNWARD = [[0, -0.86], [0.99, 0.86], [-0.99, 0.86]], BOX = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
/** Kinds as in tools/signs.mjs: outline and half the width in metres. */
export const PLATES = { 1: [OCT, 0.33], 2: [DOWNWARD, 0.42], 3: [ROUND, 0.32], 4: [BOX, 0.29], 5: [ROUND, 0.3], 6: [ROUND, 0.3], 7: [ROUND, 0.32], 8: [BOX, 0.31], 9: [ROUND, 0.31] };

/**
 * How much higher the names of a corner hang when a traffic sign hides one of them: over its plate, as seen from a cab.
 * name: [x, z, way of the one, its two texts, way of the other, its two texts], sign: [x, z, way of the traffic, plates], as in the pieces of the map.
 */
export function lift(name, traffic) {
  for (const [x, z, a, on] of traffic || []) {
    const u = (x - name[0]) / 50, v = (z - name[1]) / 50, plate = PLATES[on[0][0]];
    if (!plate || Math.hypot(u, v) > 4) continue;
    // each name is read by those who come along the other street
    for (const [way, from] of [[name[2], name[5]], [name[5], name[2]]]) {
      const c = Math.cos(from / 1000), s = Math.sin(from / 1000), p = Math.cos(way / 1000), q = Math.sin(way / 1000), wide = q * c - p * s, half = plate[1] * Math.abs(Math.cos((a - from) / 1000));
      if (Math.abs(wide) < 0.5 || half < 0.1) continue; // one of the two is seen from its edge
      const along = (v * c - u * s) / wide, e = half / Math.abs(wide), deep = u * c + v * s - along * (p * c + q * s);
      if (Math.abs(deep) < 2.5 && along + e > 0.16 && along - e < 1.4) return 1.12; // the name reaches from 0.06 to 1.5 m beside its post
    }
  }
  return 0;
}
// darker than on paper: in full sun the picture bleaches whatever is bright
const BLUE = '#0b3f8c', RED = '#9a0d14', PALE = '#d3d4d1';

/** One sign on S by S pixels. The colour goes on to the corners, which its outline cuts off. */
export function paintPlate(g, S, kind, value) {
  const c = S / 2, fill = (col) => ((g.fillStyle = col), g.fillRect(0, 0, S, S)), disc = (r, col) => ((g.fillStyle = col), g.beginPath(), g.arc(c, c, r * c, 0, 7), g.fill());
  const shape = (col, ...pts) => ((g.fillStyle = col), g.beginPath(), pts.forEach(([x, y]) => g.lineTo(x * S, y * S)), g.fill());
  g.textAlign = 'center';
  if (kind === 1) {
    const oct = (r, col) => shape(col, ...OCT.map(([x, y]) => [0.5 + x * r * 0.5, 0.5 + y * r * 0.5]));
    fill(PALE), oct(0.93, RED);
    g.fillStyle = PALE, g.font = `700 ${S * 0.33}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`, g.fillText('STOP', c, S * 0.615, S * 0.8);
  } else if (kind === 2) fill(RED), shape(PALE, [0.5, 0.75], [0.8, 0.2], [0.2, 0.2]);
  else if (kind === 3) fill(PALE), disc(0.93, RED), (g.fillStyle = PALE), g.fillRect(S * 0.15, S * 0.41, S * 0.7, S * 0.18);
  else if (kind === 4) fill(PALE), (g.fillStyle = BLUE), g.fillRect(S * 0.04, S * 0.04, S * 0.92, S * 0.92), shape(PALE, [0.5, 0.12], [0.76, 0.42], [0.59, 0.42], [0.59, 0.88], [0.41, 0.88], [0.41, 0.42], [0.24, 0.42]);
  else if (kind === 5 || kind === 6) {
    fill(RED), disc(0.77, BLUE);
    g.save(), g.beginPath(), g.arc(c, c, c * 0.8, 0, 7), g.clip(), (g.strokeStyle = RED), (g.lineWidth = S * 0.095);
    for (const a of kind === 5 ? [1] : [1, -1]) g.beginPath(), g.moveTo(0, a > 0 ? 0 : S), g.lineTo(S, a > 0 ? S : 0), g.stroke();
    g.restore();
  } else if (kind === 7) fill(RED), disc(0.74, PALE), (g.fillStyle = '#15171a'), (g.font = `700 ${S * 0.42}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`), g.fillText(value, c, S * 0.65, S * 0.6);
  else if (kind === 8) {
    fill(PALE), (g.fillStyle = BLUE), g.fillRect(S * 0.04, S * 0.04, S * 0.92, S * 0.92), shape(PALE, [0.5, 0.14], [0.88, 0.82], [0.12, 0.82]);
    // somebody on the stripes
    g.fillStyle = g.strokeStyle = '#15171a', g.lineCap = 'round', g.beginPath(), g.arc(S * 0.51, S * 0.35, S * 0.038, 0, 7), g.fill();
    for (const [w, ...pts] of [[0.06, [0.5, 0.42], [0.49, 0.55]], [0.038, [0.49, 0.55], [0.55, 0.64], [0.56, 0.73]], [0.038, [0.49, 0.55], [0.45, 0.64], [0.39, 0.71]], [0.028, [0.42, 0.53], [0.49, 0.43], [0.57, 0.51]]])
      (g.lineWidth = w * S), g.beginPath(), pts.forEach(([x, y]) => g.lineTo(x * S, y * S)), g.stroke();
    for (let k = 0; k < 5; k++) g.fillRect(S * (0.21 + k * 0.125), S * 0.755, S * 0.07, S * 0.035);
  } else if (kind === 9) fill(BLUE), (g.strokeStyle = PALE), (g.lineWidth = S * 0.03), g.beginPath(), g.arc(c, c, c * 0.95, 0, 7), g.stroke(), g.save(), g.translate(c, c), g.rotate(Math.PI * 0.75), shape(PALE, [0, -0.36], [0.23, -0.08], [0.085, -0.08], [0.085, 0.34], [-0.085, 0.34], [-0.085, -0.08], [-0.23, -0.08]), g.restore();
}

/** Where an avenue leaves the map: yellow, like all that is only there for the time being. */
export function paintEnd(g, W, H) {
  const low = H * 0.76;
  (g.fillStyle = '#15171a'), g.fillRect(0, 0, W, H), (g.fillStyle = '#f2b91d'), g.fillRect(5, 5, W - 10, low - 5);
  (g.fillStyle = '#15171a'), (g.textAlign = 'center');
  line(g, 'ΤΕΛΟΣ ΔΡΟΜΟΥ', W / 2, H * 0.32, 38, W - 24, 'plain');
  line(g, 'Η συνέχεια', W / 2, H * 0.51, 24, W - 24, 'plain', 500), line(g, 'σε επόμενη εργολαβία', W / 2, H * 0.68, 24, W - 24, 'plain', 500);
  g.save(), g.beginPath(), g.rect(5, low + 4, W - 10, H - low - 9), g.clip(), (g.fillStyle = PALE), g.fillRect(0, low, W, H - low), (g.fillStyle = RED);
  for (let x = -H; x < W; x += 44) g.beginPath(), g.moveTo(x, H), g.lineTo(x + 22, H), g.lineTo(x + 22 + H - low, low), g.lineTo(x + H - low, low), g.fill();
  g.restore();
}

/** The big blue ones: an arrow and a place on each line, Greek above, Latin below. */
export function paintWay(g, W, H, lines) {
  g.fillStyle = '#ffffff', g.fillRect(0, 0, W, H);
  g.fillStyle = BLUE, g.fillRect(5, 5, W - 10, H - 10);
  const row = (H - 10) / lines.length;
  lines.forEach(([dir, greek, latin], k) => {
    const y = 5 + row * k, right = dir === 'r', x = right ? W - 36 : 36, s = right ? 1 : -1;
    g.fillStyle = '#ffffff';
    if (k) g.fillRect(5, y - 1.5, W - 10, 3);
    g.save(), g.translate(x, y + row / 2), g.rotate(right ? Math.PI / 2 : dir === 'l' ? -Math.PI / 2 : 0), g.beginPath();
    for (const [a, b] of [[0, -25], [17, -5], [6, -5], [6, 25], [-6, 25], [-6, -5], [-17, -5]]) g.lineTo(a, b);
    g.fill(), g.restore();
    g.textAlign = right ? 'right' : 'left';
    const tx = x - s * 32;
    line(g, greek, tx, y + row * 0.5, 34, W - 86, 'plain');
    line(g, latin, tx, y + row * 0.85, 24, W - 86, 'plain', 500);
  });
}
