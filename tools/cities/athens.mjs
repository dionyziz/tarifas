// Athens, for the tools that make its map: what no map data says, and what this city has that others do not. See index.mjs.
import { SITE, inside } from '../../src/cities/athens/airfield-plan.js';
import * as G from '../geo.mjs';
import { KOLONAKI, PLAKA, quarter } from '../../src/world/quarters.js';

const acropolis = [G.toX(23.7266), G.toZ(37.9715)], plaka = [G.toX(23.7305), G.toZ(37.9727)];
export default {
  /** Has models of its own. */
  unbuilt: /Παρθενών|Ερέχθειο|Προπύλαια/,
  /** Quarters of old houses. */
  old: (cx, cz) => Math.hypot(cx - plaka[0], cz - plaka[1]) < 430,
  /** Stone-fronted hotels, banks and offices of the old centre. r: this house's own chance. */
  grand: (name, area, cx, cz, style, r) => (/Μεγάλη Βρεταννία|King George|Athens Capital|Εθνική Τράπεζα|Τράπεζα της Ελλάδος|Athens Plaza|Εμπορική/.test(name) && area > 150) || ((style === 0 || style === 2) && area > 260 && Math.hypot(cx + 330, cz + 330) < 640 && r > 0.8),
  /** Where nothing has more than a ground floor: on the Acropolis and on top of Lycabettus. */
  low: (cx, cz) => Math.hypot(cx - acropolis[0], cz - acropolis[1]) < 190 || Math.hypot(cx - 757, cz + 700) < 130,
  /** How much of a centre a place is, from 0 to 1: houses are taller there. Or `levels`, where something is known: how many floors a house of flats has. */
  dense: (cx, cz) => Math.max(0, 1 - Math.hypot(cx, cz) / 4200),
  /** The shape of the land where the data gets it wrong. h: heights on the grid of the sheet. */
  land(h, { x0: GX, z0: GZ, nx: HNX, nz: HNZ }) {
    // Lycabettus is a steep cone of 277 m; at this scale the data keeps only 237 of them.
    for (let j = 0; j < HNZ; j++)
      for (let i = 0; i < HNX; i++) {
        const r = Math.hypot(GX + i * G.CELL - 748, GZ + j * G.CELL + 722) / 270;
        if (r < 1) h[j * HNX + i] = Math.round((h[j * HNX + i] + 36 * (1 - r) ** 2 * (1 + 2 * r)) * 10) / 10;
      }
    // The marble stadium lies level in its hollow; blurred data would run a slope through it.
    const C = [591.2, 862.6], d = [-0.5165, -0.8563], level = G.makeHeight(h, { x0: GX, z0: GZ, nx: HNX, nz: HNZ })(C[0] + d[0] * 196, C[1] + d[1] * 196);
    for (let j = 0; j < HNZ; j++)
      for (let i = 0; i < HNX; i++) {
        const x = GX + i * G.CELL - C[0], z = GZ + j * G.CELL - C[1], t = x * d[0] + z * d[1], r = Math.abs(x * d[1] - z * d[0]), out = t < 0 ? Math.hypot(t, r) : r;
        if (t > 205 || out > 60) continue;
        const k = j * HNX + i, m = Math.min(1, (60 - out) / 14);
        h[k] = Math.round((h[k] * (1 - m) + level * m) * 10) / 10;
      }
  },
  /** Land that is higher than its surroundings, which the source has not seen: [line, metres, how far to either side it is flat, and how far until nothing is left of it]. */
  mounds: [
    [[[-4780, 3622], [-4925, 3585], [-5110, 3552]], 5.9, 40, 120], // the esplanade of Faliro, which Poseidonos runs under. Without it the road there would be lower than the sea
  ],
  /** To see at a glance whether the hills are right: name, lat, lon. */
  peaks: [['Syntagma', 37.9755, 23.7348], ['Lycabettus', 37.9819, 23.7437], ['Acropolis', 37.9715, 23.7266]],
  /** Places anybody in town knows: name on the map, what it is there, where to, in English, and where when the name is not enough. Names are matched in the map data, so the spots are real. */
  famous: [
    ['Ομόνοια', 'station', 'στην Ομόνοια', 'Omonia'],
    ['Σύνταγμα', 'station', 'στο Σύνταγμα', 'Syntagma'],
    ['Μουσείο Ακρόπολης', 'museum', 'στο Μουσείο Ακρόπολης', 'the Acropolis Museum'],
    ['Ευαγγελισμός', 'station', 'στον Ευαγγελισμό', 'Evangelismos'],
    ['Μοναστηράκι', 'station', 'στο Μοναστηράκι', 'Monastiraki'],
    ['Εθνικό Αρχαιολογικό Μουσείο', 'museum', 'στο Αρχαιολογικό Μουσείο', 'the National Archaeological Museum'],
    ['Βικτώρια', 'station', 'στην πλατεία Βικτωρίας', 'Victoria Square'],
    ['Πλατεία Αττικής', '', 'στην πλατεία Αττικής', 'Attiki Square'],
    ['Πλατεία Αμερικής', '', 'στην πλατεία Αμερικής', 'Amerikis Square'],
    ['Θησείο', 'station', 'στο Θησείο', 'Thissio'],
    ['Κεραμεικός', 'station', 'στο Γκάζι, στο μετρό του Κεραμεικού', 'Gazi, by Kerameikos metro'],
    ['Μεταξουργείο', 'station', 'στο Μεταξουργείο', 'Metaxourgio'],
    ['Πανεπιστήμιο', 'station', 'στα Προπύλαια, στο Πανεπιστήμιο', 'the University, at Propylaia'],
    ['Μέγαρο Μουσικής Αθηνών', '', 'στο Μέγαρο Μουσικής', 'the Athens Concert Hall'],
    ['Εθνική Πινακοθήκη - Μουσείο Αλέξανδρου Σούτσου', '', 'στην Εθνική Πινακοθήκη', 'the National Gallery'],
    ['Ζάππειον Μέγαρο', '', 'στο Ζάππειο', 'Zappeion'],
    ['Βουλή των Ελλήνων', '', 'στη Βουλή', 'the Parliament'],
    ['Μουσείο Μπενάκη', 'museum', 'στο Μουσείο Μπενάκη', 'the Benaki Museum'],
    ['Παναθηναϊκό Στάδιο', '', 'στο Καλλιμάρμαρο', 'the Panathenaic Stadium', [37.9683, 23.7411], [37.9696, 23.7401]],
    ['Βαρβάκειος Αγορά', '', 'στη Βαρβάκειο Αγορά', 'the Varvakios Market'],
    ['Αμπελόκηποι', 'station', 'στους Αμπελοκήπους, στο μετρό', 'Ambelokipi metro'],
    ['Νέος Κόσμος', 'station', 'στον Νέο Κόσμο, στο μετρό', 'Neos Kosmos metro'],
    ['Πανόρμου', 'station', 'στην Πανόρμου, στο μετρό', 'Panormou metro'],
    ['Άγιος Νικόλαος', 'station', 'στον Άγιο Νικόλαο, στον ηλεκτρικό', 'Agios Nikolaos station'],
    ['Κάτω Πατήσια', 'station', 'στα Κάτω Πατήσια, στον ηλεκτρικό', 'Kato Patisia station'],
    ['Σταθμός Λαρίσης', 'station', 'στον Σταθμό Λαρίσης', 'Larissa Station'],
    ['Πεδίον Άρεως', 'park', 'στο Πεδίον του Άρεως', 'Pedion tou Areos park'],
    ['Δημοτική Αγορά Κυψέλης', '', 'στη Δημοτική Αγορά Κυψέλης', 'the Kypseli Municipal Market'],
    ['Πλατεία Εξαρχείων', '', 'στην πλατεία Εξαρχείων', 'Exarchia Square', [37.9863, 23.7346]],
    ['Πλατεία Μαβίλη', '', 'στην πλατεία Μαβίλη', 'Mavili Square'],
    ['Πλατεία Βαρνάβα', '', 'στην πλατεία Βαρνάβα, στο Παγκράτι', 'Varnava Square in Pangrati'],
    ['Πλατεία Κλαυθμώνος', '', 'στην πλατεία Κλαυθμώνος', 'Klafthmonos Square'],
    ['Πλατεία Δεξαμενής', '', 'στη Δεξαμενή, στο Κολωνάκι', 'Dexameni in Kolonaki', [37.9793, 23.7434]],
  ],
  /** Streets known for their tall trees. */
  tall: /^(Αθηνάς|Σταδίου|Πανεπιστημίου|Ακαδημίας|Πατησίων|Βασιλίσσης (Σοφίας|Αμαλίας|Όλγας)|Βασιλέως Κωνσταντίνου|Αλεξάνδρας)$/,
  /** Avenues with a guard rail down the middle (tools/dividers.mjs), by what the map calls them, and what stands there: red and white with palms (1), plain steel (0), or a hedge (16), where OpenStreetMap has one nearly all the way. */
  divided: [
    { name: /^Ανδρέα Συγγρού$/, kind: 1 },
    { name: /^(Λεωφόρος |Ακτή |Παλαιά |Παλαιά Λεωφόρος )?Ποσειδώνος$/, kind: 0 },
    { name: /^Βουλιαγμένης$/, kind: 0 },
    { name: /^Πειραιώς$/, kind: 0 },
    { name: /^Αλίμου$/, kind: 16 },
    { name: /^Αμφιθέας$/, kind: 16 },
    { name: /^Ελευθερίας$/, kind: 16 },
    { name: /^$/, kind: 0, ramps: true }, // those where Συγγρού meets Ποσειδώνος (tools/delta.mjs)
  ],
  /** Cinemas under the open sky: they play in summer only. The map does not say which ones these are. */
  openAir: ['Σινέ Παρί', 'Ζέφυρος', 'ΒΟΞ', 'Παναθήναια', 'Cine Αθηναία', 'Σινέ Άνεσις (Θερινός)', 'Ελληνίς Cinemax', 'Όασις', 'Αλέκα', 'Cine Αργυρούπολη'],
  /** Open ground where others have been at work: the National Garden, the library of Gennadius with the schools beside it (grounds.js), and the old airport. tools/greens.mjs plants nothing there. */
  tended: (x, z) => SITE.some((r) => inside(r, x, z)) || [[-160, -60, 570, 680], [1078, -555, 1240, -305]].some(([w, n, e, s]) => x > w && x < e && z > n && z < s),
  /** On how many of the streets round a place there are wooden poles with cables (tools/poles.mjs, which says how that was counted). None in Πλάκα, Κολωνάκι and round Syntagma, where they lie under the street, and on all of them west of the Kifisos. */
  poles: (x, z, cls) => {
    const far = Math.hypot(x, z) / 1000;
    if (far < 1.1 || [KOLONAKI, PLAKA].includes(quarter(x, z))) return 0;
    return x < -4750 ? 1 : (far < 2 ? 0.35 : far < 4 ? 0.5 : 0.8) * (cls === 3 ? 1.6 : 1);
  },
  /** What is painted in the bus lanes. */
  buses: 'ΟΑΣΑ',
  metro: {
    /** Lines of every station, for the coloured stripe on its sign. Those not named are on line 2. */
    lines: {
      'Περισσός': [1], 'Άνω Πατήσια': [1], 'Άγιος Ελευθέριος': [1], 'Κάτω Πατήσια': [1], 'Άγιος Νικόλαος': [1], 'Βικτώρια': [1], 'Θησείο': [1], 'Πετράλωνα': [1],
      'Ταύρος-Ελευθέριος Βενιζέλος': [1], 'Καλλιθέα': [1], 'Αττική': [1, 2], 'Ομόνοια': [1, 2], 'Μοναστηράκι': [1, 3], 'Σύνταγμα': [2, 3], 'Ευαγγελισμός': [3], 'Μέγαρο Μουσικής': [3],
      'Αμπελόκηποι': [3], 'Πανόρμου': [3], 'Κατεχάκη': [3], 'Εθνική Άμυνα': [3], 'Κεραμεικός': [3], 'Ελαιώνας': [3],
      'Μανιάτικα': [3], 'Νίκαια': [3], 'Δημοτικό Θέατρο': [3], 'Πειραιάς': [1, 3], 'Φάληρο': [1], 'Μοσχάτο': [1],
    },
    line: [2],
    latin: { 'Σταθμός Λαρίσης': 'Larissa Station', 'Ταύρος-Ελευθέριος Βενιζέλος': 'Tavros', 'Θησείο': 'Thissio', 'Ομόνοια': 'Omonia', 'Αττική': 'Attiki' },
    short: { 'Ταύρος-Ελευθέριος Βενιζέλος': 'Ταύρος' },
    // Under the streets, but from the days of the old line: green iron railings instead of marble.
    old: new Set(['Βικτώρια', 'Ομόνοια', 'Αττική']),
    // Stations above the ground, or with a house of their own: no stairs in the pavement, only the sign by the door.
    house: new Set(['Θησείο', 'Πετράλωνα', 'Ταύρος-Ελευθέριος Βενιζέλος', 'Καλλιθέα']),
    // What already stands in the modelled squares (src/cities/athens/syntagma.js): lamps at the corners.
    posts: [-42, -26, 38, 54].flatMap((x) => [-15, 1].map((z) => [x, z])).concat([-30, -8, 18, 40].flatMap((x) => [-46, 32].map((z) => [x, z]))),
    // Line 1 comes out of the ground: stations with platforms on both sides of two tracks, in a cutting, or up on a wall.
    // up: metres from the street to the rails. t: the ways of the two tracks, p: of the platforms, gone: outlines on the map that these stand
    // for, hall: houses beside the tracks, ways or corners.
    open: {
      'Θησείο': { t: [[23200036, 23200035], [219293727, 219484466]], p: [194191467, 194191468], gone: ['w219293729'], hall: [[[-1241.5, -144.1], [-1240.4, -151.7], [-1226.2, -149.4], [-1227.4, -142.1]]], look: 'iron' },
      'Πετράλωνα': { t: [[23200029], [88213225]], p: [218656699, 218656700], gone: ['w218656682'], hall: [218656682] },
      'Ταύρος-Ελευθέριος Βενιζέλος': { t: [[23180531], [88213227]], p: [218656698], up: 4.6, island: true, gone: ['w218656683'] },
      'Καλλιθέα': { t: [[23180531], [217199194]], p: [217199198, 217199199], gone: ['w217199202', 'w217199205', 'w217199206', 'w217199207', 'w217199208'], look: 'towers' },
      'Αττική': { t: [[32225904, 1051862652], [82572005, 1051862651]], p: [82572013, 82572015], gone: ['w82572006', 'w292998816'], hall: [82572004, 292998816], look: 'arch' },
      'Άγιος Νικόλαος': { t: [[41804466], [82215212]], p: [82572008, 82572014], gone: ['r7388168', 'r7388169'] },
      'Κάτω Πατήσια': { t: [[82215218], [993478200]], look: 'vault' },
      'Άγιος Ελευθέριος': { t: [[42163734], [82213946]], p: [82215210, 82215217] },
      'Άνω Πατήσια': { t: [[42137749, 1051706431], [82214022, 1108033622]], p: [82215209, 82215215], up: 5.4 },
      'Περισσός': { t: [[41958161], [82213956]], p: [82215211, 82215219] },
    },
  },
  signs: {
    // What the boards point to: Greek, Latin, longitude, latitude, how it may be misspelt in the map
    places: {
      centre: ['Κέντρο', 'Centre', 23.7348, 37.9757, /^(Αθήνα|Κέντρο|Σύνταγμα|Ομόνοια)$/], piraeus: ['Πειραιάς', 'Pireas', 23.6465, 37.9430, /^Πειραι[άα]ς/], lamia: ['Λαμία', 'Lamia', 23.76, 38.16, /^Λαμ[ίι]α/],
      corinth: ['Κόρινθος', 'Korinthos', 23.55, 38.03, /^Κ[όο]ρινθο/], glyfada: ['Γλυφάδα', 'Glyfada', 23.7530, 37.8650, /^(Γλυφάδα|Άλιμος)/], kifisia: ['Κηφισιά', 'Kifisia', 23.8110, 38.0740, /^Κηφισι[άα]/],
      lavrio: ['Λαύριο', 'Lavrio', 23.90, 37.99, /^Λα[ύυ]ριο/], airport: ['Αεροδρόμιο', 'Airport', 23.9440, 37.9360, /Αεροδρ|Βενιζ[έε]λος/], aigaleo: ['Αιγάλεω', 'Egaleo', 23.6810, 37.9920, /^Αιγάλ/],
      peristeri: ['Περιστέρι', 'Peristeri', 23.6910, 38.0150, /^Περιστέρι/], patisia: ['Πατήσια', 'Patissia', 23.7370, 38.0280, /^Πατήσια/], ionia: ['Ν. Ιωνία', 'N. Ionia', 23.7550, 38.0400, /Ιων[ίι]α/],
      kallithea: ['Καλλιθέα', 'Kallithea', 23.7020, 37.9560, /^Καλλιθέα/], galatsi: ['Γαλάτσι', 'Galatsi', 23.7560, 38.0160, /^Γαλάτσι/], kesariani: ['Καισαριανή', 'Kesariani', 23.7680, 37.9680, /^Καισαριανή/],
      chalandri: ['Χαλάνδρι', 'Chalandri', 23.7990, 38.0210, /^Χαλάνδρι/], rafina: ['Ραφήνα', 'Rafina', 24.0060, 38.0220, /^Ραφήνα/],
    },
    // The avenues that have boards, and where one gets on them
    avenues: [
      [/Συγγρού$/, 'piraeus glyfada centre'], [/^(Λεωφόρος )?Κηφισίας$/, 'kifisia lamia centre'], [/Μεσογείων$/, 'lavrio airport centre'], [/^Πειραιώς/, 'piraeus centre'], [/^(28ης Οκτωβρίου|Πατησίων)/, 'patisia centre'],
      [/Βασιλίσσης Σοφίας$/, 'kifisia lavrio centre'], [/^Λεωφόρος Αθηνών$/, 'corinth centre'], [/Κηφισού$/, 'lamia piraeus'], [/Βουλιαγμένης$/, 'glyfada centre'], [/Αλεξάνδρας$/, 'kifisia lavrio patisia centre'], [/^Αχαρνών$/, 'lamia centre'],
      [/^Λιοσίων$/, 'lamia centre'], [/^Ιερά Οδός$/, 'aigaleo corinth centre'], [/^Λένορμαν$/, 'peristeri centre'], [/Βασιλέως Κωνσταντίνου$/, 'kifisia piraeus glyfada'], [/Αμαλίας$/, 'piraeus glyfada centre'], [/Γαλατσίου$/, 'galatsi patisia'],
      [/^Αθήνα - Θεσσαλονίκη/, 'lamia piraeus'], [/Ηρακλείου$/, 'ionia centre'], [/Καλλιρρόης$/, 'piraeus kallithea'], [/Θησέως$/, 'kallithea centre'],
    ],
  },
  /** Where districts of the south have their middle: Greek, Latin, longitude, latitude. The boards of the map (tools/signs.mjs) are older than the south and send everybody to Piraeus and Glyfada, past all of these: tools/avenues.mjs. */
  districts: [
    ['Ν. Σμύρνη', 'N. Smyrni', 23.7147, 37.9447], ['Π. Φάληρο', 'P. Faliro', 23.701, 37.931], ['Καλλιθέα', 'Kallithea', 23.702, 37.956], ['Μοσχάτο', 'Moschato', 23.681, 37.954], ['Ταύρος', 'Tavros', 23.696, 37.965], ['Δάφνη', 'Dafni', 23.737, 37.95],
    ['Αγ. Δημήτριος', 'Ag. Dimitrios', 23.734, 37.934], ['Ηλιούπολη', 'Ilioupoli', 23.76, 37.9315], ['Άλιμος', 'Alimos', 23.7237, 37.9105], ['Αργυρούπολη', 'Argyroupoli', 23.75, 37.904], ['Ελληνικό', 'Elliniko', 23.746, 37.893], ['Γλυφάδα', 'Glyfada', 23.753, 37.865],
    ['Πειραιάς', 'Pireas', 23.6465, 37.943], ['Νίκαια', 'Nikea', 23.646, 37.966], ['Κερατσίνι', 'Keratsini', 23.62, 37.963], ['Δραπετσώνα', 'Drapetsona', 23.625, 37.948], ['Ρέντης', 'Rentis', 23.668, 37.962],
  ],
  /** Places that every driver has to find, and where those come from who look for them beyond the districts above: tools/avenues.mjs puts up boards where one turns off for them and the map has none. */
  guides: [['Πειραιάς', 'Pireas', 23.6465, 37.943, 900, Infinity], ['Λιμάνι', 'Port', 23.6446, 37.9443, 100, 3000]],
  outskirts: [[23.758, 37.988], [23.747, 37.967], [23.739, 38.002], [23.692, 38.013], [23.728, 38.013], [23.767, 37.968], [23.678, 37.987], [23.8, 38.02]],
  /** The board on Syngrou before the last way across to the other side: it goes under the avenue and round, too far for the rule there, but there is no other. */
  across: { '-2800 3248': 'Ν. Σμύρνη' },
  /** Paved places that the map leaves blank: the marble court behind the gate of the First Cemetery. */
  courts: [[[61, 1216], [48, 1224], [50, 1231], [57.5, 1231], [84, 1301], [88, 1302], [127, 1267], [101, 1232], [106, 1220], [100, 1207], [114, 1201], [110, 1192], [78, 1208]]],
  wild: {
    suburbs: -4800, // west of this are Piraeus and its workshops, where a small empty place is a yard
    port: [[-8600, 3300, 1150], [-9700, 3400, 900], [-10500, 2500, 1300]], // here it is all concrete: x, z, how far around
  },
  boats: {
    // Where the large yachts are, and the port, where nobody moors a small boat: x, z, how far around; and at which share of the quays there are none
    rich: [[-4600, 4830, 420, 0.6], [-7560, 4330, 330, 0.8]],
    port: [-8700, 3200, 900],
  },
  /** The famous houses: its own list in famous.mjs, and that of the south in seaside.mjs. */
  landmarks: null,
};
