// Thessaloniki, for the tools that make its map: what no map data says, and what this city has that others do not. What each of these is: athens.mjs.
import * as G from '../geo.mjs';
import { LEVEL, MIDDLE, ONWARD } from '../../src/cities/thessaloniki/seafront-plan.js';
import { LANDMARKS } from './thessaloniki-landmarks.mjs';
import { SPELT, latin } from './thessaloniki-names.mjs';

const inside = (ring) => (x, z) => G.pointInRing(x, z, ring);
/** Inside the walls, above Ολυμπιάδος: what the fire of 1917 left. */
const upper = inside([[130, -1250], [420, -1060], [700, -890], [980, -640], [1240, -430], [1430, -430], [1560, -700], [1650, -900], [1900, -1220], [1830, -1420], [1650, -1400], [1330, -1230], [1050, -1400], [640, -1480], [300, -1420]]);
/** The old oil market by the port, and the streets round the covered markets. */
const ladadika = inside([[-430, -330], [-330, -420], [-215, -350], [-190, -240], [-300, -190], [-440, -250]]);
/** From the station to the Fair, and the front rows down to the Μέγαρο: blocks of flats from wall to wall. */
const centre = inside([[-1300, -1500], [-300, -1250], [420, -1060], [1240, -430], [1500, 200], [1500, 1500], [1400, 4300], [600, 4300], [600, 800], [-400, 100], [-1500, -700]]);
/** Villas with gardens. */
const panorama = inside([[6300, 3900], [7000, 3300], [8500, 3300], [8500, 5800], [6900, 5800], [6300, 5100]]);

/** How many floors a block of flats has, in quarters of a floor (0 to z), a letter for each square of 250 m. From the houses whose floors OpenStreetMap knows and the
    heights of the Copernicus surface model, by tools/planet/heights.py. */
const FLOORS = `
b8anoif899bdddbbec99cefhhgcdfdcceehbbcdhmiilljinnfeeddd
8agjbhf9cdbcgheeiiebdefehfde88b979niccbflkmjjjgedcddddd
hhid4dbacbdbceedfigddeeejhfe444979nleecfhnlgddeea9bcccc
khfa8b99bbbccdgcellfbcfghedgf69988mmeheefhlc89dda98ccbc
okfc8ec8befhiihfdmqibcihikddc9998dnlcfeccb9968cca77abba
ehfabegdbfggjihifhmjcefgjkdcaa999fikccdaccccia99bcccaaa
cbcbbdfefiehjgghifjebgffcbbcba98cdikceeadhfbebaaghheaaa
cdcddeilknkmonokpkgdfnhc999aeecdcdeeffeaikhb767bhhhb9aa
fmffffjlkjkkmnplnohgengbgjbafedd8ccdiebcabbc757449e9999
eheifhjnnklkkmrrnmggnlhdfib79aba8dcekfcbbc9ba8944448999
adgnlkiolhgljklmljhilljjihc889aa9ff9ddcaikeaa9874449988
ddcklhlkkehhikjlkjglgbeqkjdcacba8ghid7degmhbba777669999
ddbaffnlkdgjkjgjhenpmgmmlmiccilfdnlmjimjfeeefc776669a9a
fccbadmnnfgjjighjlnmkgigjnffglslfrokojqmoghhid44467bbbc
geedafgkjefkgdflmomifffglljgnzuqgekfhknsrljicb5445bcccd
eedaahjhjmnmjgmololjhhkohmoksysidioggkirnnkdbbb44ccdeff
bdgjdejikomlnkqnpojtoofkrinuonqfbsurjfhlgffdccclfgfffb9
edggfeefdlmijoolonimltrkkrljjjmebxwrmikkkjigmnwzzkaa989
dceca9bdchjiiknlknklmpsorlmorxwsjytpljlmiigghdvzzfaaa88
eddb849eeefehilmlmlkknrnoqsuzytpjjjstnljgeffbdpxrfabb98
ea98547bhhednnnqnompuzznoqonqqmijjjrttgfddegfdjedkdccc9
ea54477dgfimsmltuqopnmqiniihhkhikjjqttfffddgcipllmkfbfa
8774478ddfgimegpwrtnttjghhefnmhjkjjnttffffeccnqpomslfhl
4474488668bcghfdkjqtvxsqjjhlywd9cijltoffffebeopnfjlmhhh
444449666ab68cb9cdxzoxxwvmhlzwba98jkjhgffhlmmnnlillhifb
44499a666ce44597cjwsouqxwvfeioe9888jiigfgjmnjkkifeeefdc
ccb99ac66eg44444dropuxyzytipyqnj888djjjhjlmnkjlkfa89ade
ccba9bbcccc54444ceflvzzzzzipmlom888669jjimmnmmmlc98agdf
ccba9abccbcbc747dcdfzzzzzzegmihglf7666fjlkmmlklea97aecg
ccba9abbbccbcceioccezzzzxpdegedfjjf6667lmljikigb9869bcf
cbba9abbbcbacdglprsxzzwrkgdghginmml6669onlkieffecb8cccb
cbba9abbbbbacfjmqtyzzqnszztpkkrmljhc76npnkc9decc888bcc7
cbba9abbbbaacgkpsvzzyxlvzzwpllpospqog994bd8778dc888899b
ccbaaabbbbabeimruyttts68hoornmilnnpllbb8ad9777ca88888fg
ccaa9abbbaabgjorpnoppncfosqtspolkmnmnjnjied8754c88888hh
ccaa9abbbaachjjklmmnobagtytwsomolnqrqptpnecb444a88889aa
cba99abbaaadhlnnnnnooaacnorrspjkkppssolkmb8a446lfcacaaa
cbaaaabbaabloppppooopaaennrrmonlionopikjj9adbekjgeddaaa
cbaaaaabcejloqqqrrrrq7alurstsropnnoonikljfhgffgggmghaaa
cbaaabdfkllkklorssttu8bkqmrsttopjkokghjijfcccbdgnmghhgi
cbabdgjkkklllklnptuuvuwxwqvqrrrqohhgfehhhebcccdipdfggoo
cbceiijjjkkllllllnqturswywutvupmnlkkffhhdefgeeggdddddlp
cegiiiiijjjkkllllllmrsrosxtnrpkklmpjhjhhgjjehhhdcda7dfo
eghhhhiiiijjjklllmlmggjmonpoppmhfkmhihgdcegfikkkjffkkjh
hhhhhhhhhiiijjjkllmfijmpmjlonlifgjidcefdddehihimposmihe
gghhhhhhhhhiiiijklighllolpospkjhggea887acbceeeglpkolddd
ggggggghhhhhhhhiihhhinojpuwzuoiecdcb7778accdcdhlqhnphgg
fggggggggggghhhhhkihjolnsvushnlddcdc89989abbagjiijmqpke
fffffffffffffggginlhdkonnoonjpredaaaacbabbcigijihmlplij
eeeeeeeffffffeeefihebclmlntpmlmjeaa96aabccimkiijmmlkhdj
eeeeeeeeeeeeeeeeeccdeipnoosmihihnfaab978bdlmlllkopleijg
eeeeeeeeeeeeeeeeeccdeipnmkjfefeehg9acb9789kmikkoqkkijml
eeeeeeeeeeeeeeeeffdedfmqmljjhjgeddcdddgd89knnkjslffjopq
eeeeeeeeeeeeeeefghidb8cnkjkplllihcdd9cgicaikjjoqfccgppp
eeeeeeeeeeeeeefhhijk557hegqpjiljicedcdggfbcbdejlhedcoa9
eeeeeeeeeeeefghhijkkm66aelmniefgdcegedfhkee999deeddd889
eeeeeeeeeeefghhijjkmmkieijlmgcccbcdedeilheeb98aabcb6888
eeeeeeeeefgghiijjjkljijjijkgdgddehfda9eeefcbaaaaab98a88
eeeeeeeffghhhjjjjkjjijkkihc9ckheggdbbcc58ecbcbccabaab75
eeeeeffgghhiijjjjiiiikkkkc89fonceddaefg689abcccdbcbbacb
eeefffgghhijjjjjiihijkjkjieamqe4dddcdcb89aaedcddcca99cb
efffgghhhijjjjjhghijjjkjiihghq48eedca99a778dedddedbbdbb
gfegghhhijjjjjhfhijjjkkiihhfeeddddcdc89678bcdcghggda9cc
iihhfghijjjjjgfhijjjjjjiihgeedddb99aeca67cccbbfkhjea9ad
iiiiiijiggjigeghjjjjjjiiihfdccbbbaaadb978a89bdikknhabcc
iiiiiijjkjhgfegijjjjjiiihgccbaaaa988a7785789acklmoieded
iiiiiiijkkihgfeddghgghhgebaa99986778ba668d878ailjjigfa6
iiiiiiijkkjhggeedcbacccb9998888866799a9bab768aegggfgh94
iiiiiiijkkjihgfedcbbaaaa999988887766699bcghdbcffeffficd
iiiiiiiijkkjhggeedcbaaaaaa99999886569a7acehcccbecchddfg
iiiiiiiijkkjihgeedcbaaaaaaaa97899cddb97988a9b9aa7899acd
iiiiiiiijkkjjhgfedccbaaa9aaa778998cdb89999abcba6677abab
iiiiiiiiijkkjiggeddcbaa99aaaa7899799889baa9acc97778hgcb
iiiiiiiiijkkjjhgfddcbaa999aaab9b9699c8aedca9dd98777ffeg
iiiiiiiiijkkkjigfeddbaa998aaabbchcahi9bec9aa9ba97974dbc
iiiiiiiiiikkkjjhgeddcbbb877aabblxa9qj9bbbbabdca47c94468
iiiiiiiiiikkkjjigeeddcccb66acbbub89oc698bcacgc648ca4444
iiiiiiiiiijkkkkjhd879cccc549aaa4444545aa7777b4446dc5444
iiiiiiiiiiikkkjjib989cccc74777844446edaa8cd7a6444444444
iiiiiiiiiiikljjjjfa9aaccc4467abc4447ddb57cd974444444444
iiiiiiiiiihjkkjjkjdba97744478bbaa747ab85479995654444444
iiiiiiiigfhjklkkkljfb456445778758867cca855888cb75444674`.trim().split('\n');
const story = (i, j) => parseInt(FLOORS[Math.min(Math.max(j, 0), FLOORS.length - 1)][Math.min(Math.max(i, 0), FLOORS[0].length - 1)], 36) / 4;
/** What lies between a road along the water and the water: the port, whose nameless buildings are sheds; the new promenade and the cape of Καραμπουρνάκι; the clubs and tavernas on the beach of Αρετσού. No flats stand there, though the map does not say so. */
const QUAYS = [
  ['port', [[-286, -143], [-308, -158], [-338, -182], [-399, -238], [-456, -290], [-497, -363], [-529, -434], [-557, -476], [-624, -551], [-744, -678], [-829, -782], [-906, -790], [-1101, -812], [-1270, -832], [-1599, -870], [-1892, -944], [-2122, -1040], [-2418, -1151], [-2600, -1256], [-3200, 0], [-290, 100]]],
  ['walk', [[700, 690], [980, 992], [959, 1088], [962, 1191], [1006, 1352], [1049, 1506], [1047, 1637], [1029, 1765], [1008, 1923], [979, 2144], [944, 2386], [924, 2525], [907, 2665], [884, 2828], [854, 3002], [825, 3173], [812, 3244], [650, 3244], [650, 800]]],
  ['walk', [[-60, 5050], [-60, 5330], [-400, 5400], [-400, 5000]]],
  ['walk', [[-34, 5866], [25, 5892], [70, 5913], [145, 5964], [217, 6022], [326, 6108], [426, 6188], [531, 6273], [606, 6334], [714, 6422], [823, 6510], [938, 6611], [1058, 6709], [1126, 6781], [1166, 6842], [1204, 6910], [1257, 7000], [1400, 7090], [1530, 7400], [1000, 7700], [-500, 6400], [-400, 5800]]],
];
const quay = (x, z) => QUAYS.find(([, ring]) => G.pointInRing(x, z, ring))?.[0];
/** The four squares round a place, mixed. */
function levels(x, z) {
  const u = (x - G.X0) / G.CHUNK - 0.5, v = (z - G.Z0) / G.CHUNK - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const n = (story(i, j) * (1 - a) + story(i + 1, j) * a) * (1 - b) + (story(i, j + 1) * (1 - a) + story(i + 1, j + 1) * a) * b;
  return quay(x, z) ? 1.2 : panorama(x, z) ? Math.min(n, 2.6) : z > 12000 ? Math.min(n, 3.6) : n; // Περαία, across the water, is a place of low houses
}

/** Metres in the world as the latitude and longitude that `famous` takes. */
const at = (x, z) => [G.toLat(z), G.toLon(x)];

/** Νίκης has had three lanes since 11 February 2025, when the bicycles went back from its right-hand lane onto the quay; the map still has two. 8.6 m from kerb to kerb, and all of
    what it gains towards the water: the other pavement has the tables of the cafés. */
const NIKIS = { tags: { lanes: '3' }, hw: 4.3, aside: 0.7 };

export default {
  spelt: SPELT, latin, // names that the map data has wrong, in Greek and in Latin letters
  /** Streets that are not as the map data says any more, by their number there: what its tags say now, how far the kerb is from the middle, and how far the middle has moved to the right. */
  newer: {
    14781932: NIKIS, 145891769: NIKIS, 681830751: NIKIS, 412046197: NIKIS, 1085150641: NIKIS,
    132270812: { tags: { highway: 'living_street' }, hw: 2.4 }, // the lane beside Βασιλίσσης Όλγας is the only way to Αγλαΐας Σχινά and the ΙΚΑ there: as a service road no cab is led through it
  },
  unbuilt: /(?!)/, // all of them are in thessaloniki-landmarks.mjs, and need their walls
  old: (cx, cz) => upper(cx, cz) || ladadika(cx, cz),
  grand: (name, area, cx, cz, style, r) => (/Electra Palace|Ολύμπιον|Μέγαρο Λόγγου|Ιονική|Εθνική Τράπεζα|Τράπεζα της Ελλάδος/.test(name) && area > 150) || ((style === 0 || style === 2) && area > 240 && cz > -520 && cz < 420 && cx > -420 && cx < 760 && r > 0.84),
  low: () => false,
  shed: (cx, cz) => quay(cx, cz) === 'port',
  levels,
  land() {},
  mounds: [],
  /** The quay along Νίκης and the new promenade are level. The source has waves of 15 cm there every 25 m, and a street that leans to the water. */
  flats: [[MIDDLE, 40, 120], [ONWARD, 35, 60]].map(([line, ...wide]) => [Array.from({ length: line.length / 2 }, (_, k) => line.slice(k * 2, k * 2 + 2)), LEVEL, ...wide]),
  /** Πλατεία Αριστοτέλους has its lawns and beds in the map, and the knee-high rails round them are no fences. */
  tended: (x, z) => x > -45 && x < 80 && z > -45 && z < 80,
  peaks: [['Επταπύργιο', ...at(1810, -1300)], ['Άγιος Δημήτριος', ...at(618, -681)], ['Τούμπα', ...at(3100, 2100)], ['Πανόραμα', ...at(7600, 4900)], ['Σέιχ Σου', ...at(3700, 0)]],
  /** Olympus stands far away, and everybody knows its outline: tools/hills.mjs. */
  ridges: 0.0025,
  // the same places, said the same way, as `places` in src/cities/thessaloniki/talk.js
  famous: [
    ['Λευκός Πύργος', '', 'στον Λευκό Πύργο', 'the White Tower'],
    ['Πλατεία Αριστοτέλους', '', 'στην Αριστοτέλους', 'Aristotelous Square', at(20, 20)],
    ['Αψίδα Γαλερίου (Καμάρα)', '', 'στην Καμάρα', 'the Arch of Galerius'],
    ['Ροτόντα', '', 'στη Ροτόντα', 'the Rotunda', at(1038, -88)],
    ['Ιερός Ναός Αγίου Δημητρίου', '', 'στον Άγιο Δημήτριο', 'Agios Dimitrios church'],
    ['Αγία Σοφία', '', 'στην Αγία Σοφία', 'Agia Sofia church', at(547, -23)],
    ['Πλατεία Μοριχόβου', '', 'στα Λαδάδικα', 'Ladadika', at(-327, -321)],
    ['Επιβατικός Σταθμός', '', 'στο λιμάνι', 'the port', at(-470, -180), at(-420, -270)],
    ['Νέος Σιδηροδρομικός Σταθμός', 'station', 'στον Σταθμό, στα τρένα', 'the railway station'],
    ['Υπεραστικός Σταθμός ΚΤΕΛ Μακεδονία', '', 'στα ΚΤΕΛ Μακεδονία', 'the Macedonia bus station'],
    ['Κεντρική Είσοδος ΔΕΘ', '', 'στη ΔΕΘ', 'the International Fair', at(1090, 260)],
    ['Αριστοτέλειο Πανεπιστήμιο', '', 'στο Αριστοτέλειο', 'the Aristotle University'],
    ['Πύργος Αλύσεως', '', 'στα Κάστρα', 'the old walls'],
    ['Ομπρέλες', '', 'στις Ομπρέλες, στην παραλία', 'the Umbrellas', at(909, 1178)],
    ['Αγορά Μοδιάνο', '', 'στο Μοδιάνο', 'Modiano Market', at(101, -298)],
    ['Καπάνι (Αγορά Βλάλη)', '', 'στο Καπάνι', 'Kapani Market'],
    ['Μπιτ Παζάρ', '', 'στο Μπιτ Παζάρ', 'Bit Bazaar'],
    ['Πλατεία Ναυαρίνου', '', 'στη Ναυαρίνου', 'Navarinou Square'],
    ['Πλατεία Δημοκρατίας', '', 'στον Βαρδάρη', 'Vardaris Square', at(-412, -894)],
    ['Τσιμισκή με Αγίας Σοφίας', '', 'στην Τσιμισκή', 'Tsimiski', at(400, 100)],
    ['Αθλητικό κέντρο ΧΑΝΘ "Μίμης Τσικίνας"', '', 'στη ΧΑΝΘ', 'the YMCA'],
    ['Πλατεία Συντριβανίου', '', 'στο Συντριβάνι', 'Syntrivani Square'],
    ['Μέγαρο Λόγγου', '', 'στο Κόκκινο Σπίτι', 'the Red House'],
    ['Μπέη Χαμάμ', '', 'στα λουτρά Παράδεισος, στην Εγνατία', 'the Bey Hamam'],
    ['Ρωμαϊκή Αγορά', '', 'στην Αρχαία Αγορά', 'the Roman Forum'],
    ['Μητροπολιτικός Ναός Αγίου Γρηγορίου Παλαμά', '', 'στη Μητρόπολη', 'the Cathedral'],
    ['Ιερός Ναός Παναγίας Αχειροποιήτου', '', 'στην Αχειροποίητο', 'Acheiropoietos church'],
    ['Παναγία Χαλκέων', '', 'στην Παναγία Χαλκέων', 'Panagia Chalkeon church'],
    ['Αρχαιολογικό Μουσείο Θεσσαλονίκης', 'museum', 'στο Αρχαιολογικό Μουσείο', 'the Archaeological Museum'],
    ['Μουσείο Βυζαντινού Πολιτισμού', 'museum', 'στο Βυζαντινό Μουσείο', 'the Museum of Byzantine Culture'],
    ['Μέγαρο Μουσικής', '', 'στο Μέγαρο Μουσικής', 'the Concert Hall', at(649, 3805)],
    ['Κρατικό Θέατρο Βορείου Ελλάδος', '', 'στο Κρατικό Θέατρο', 'the National Theatre of Northern Greece'],
    ['Βασιλικό Θέατρο', '', 'στο Βασιλικό Θέατρο', 'the Royal Theatre'],
    ['Ολύμπιον', '', 'στο Ολύμπιον', 'the Olympion cinema'],
    ['Μύλος', '', 'στον Μύλο', 'Mylos', at(-1850, -1160)],
    ['Βίλκα', '', 'στη Βίλκα', 'Vilka', at(-1560, -1190)],
    ['ΦΙΞ', '', 'στο ΦΙΞ', 'the old FIX brewery', at(-2088, -965)],
    ['Βίλα Αλλατίνι', '', 'στη Βίλα Αλλατίνι', 'Villa Allatini', at(1390, 4540)],
    ['Casa Bianca', '', 'στην Κάζα Μπιάνκα', 'Casa Bianca', at(1273, 3999)],
    ['Θέατρο Δάσους', '', 'στο Θέατρο Δάσους', 'the Forest Theatre'],
    ['Πανεπιστημιακό Νοσοκομείο ΑΧΕΠΑ', '', 'στο ΑΧΕΠΑ', 'AHEPA Hospital'],
    ['Γενικό Νοσοκομείο Θεσσαλονίκης "Ιπποκράτειο"', '', 'στο Ιπποκράτειο', 'Ippokrateio Hospital'],
    ['Θεαγένειο Αντικαρκινικό Νοσοκομείο Θεσσαλονίκης', '', 'στο Θεαγένειο', 'Theageneio Hospital'],
    ['Νοσοκομείο Γεώργιος Γεννηματάς', '', 'στο Γεννηματάς', 'Gennimatas Hospital'],
    ['Γενικό Νοσοκομείο Παπαγεωργίου', '', 'στο Παπαγεωργίου', 'Papageorgiou Hospital'],
    ['424 Γενικό Στρατιωτικό Νοσοκομείο Εκπαιδεύσεως', '', 'στο 424', 'the 424 Military Hospital'],
    ['Δικαστικό Μέγαρο Θεσσαλονίκης', '', 'στα Δικαστήρια', 'the Courthouse'],
    ['Δημαρχείο Θεσσαλονίκης', '', 'στο Δημαρχείο', 'the City Hall'],
    ['Διοικητήριο', '', 'στο Διοικητήριο', 'the Government House', at(327, -931)],
    ['Πανεπιστήμιο Μακεδονίας', '', 'στο Πανεπιστήμιο Μακεδονίας', 'the University of Macedonia'],
    ['Στάδιο Τούμπας', '', 'στην Τούμπα, στο γήπεδο', 'Toumba Stadium', at(2680, 2080)],
    ['Γήπεδο Χαριλάου "Κλεάνθης Βικελίδης"', '', 'στο γήπεδο του Άρη', 'the Aris stadium'],
    ['Εθνικό Καυτατζόγλειο Στάδιο', '', 'στο Καυτανζόγλειο', 'Kaftanzoglio Stadium'],
    ['Αλεξάνδρειο Μέλαθρο', '', 'στο Παλέ ντε Σπορ', 'the Palais des Sports'],
    ['Επταπύργιο', '', 'στο Γεντί Κουλέ', 'Yedi Kule'],
    ['Καθολικό Βλατάδων', '', 'στη Μονή Βλατάδων', 'Vlatadon Monastery'],
    ['Πλατεία Τερψιθέας', '', 'στην πλατεία Τερψιθέας', 'Terpsithea Square', at(815, -1053)],
    ['Κήποι του Πασά', '', 'στον Κήπο του Πασά', "the Pasha's Garden"],
    ['Πλατεία Χαριλάου', '', 'στου Χαριλάου', 'Charilaou'],
    ['Ντεπώ', '', 'στο Ντεπώ', 'Depot', at(1230, 4080)],
    ['Ποσειδώνιο Κολυμβητήριο', '', 'στο Ποσειδώνιο', 'the Poseidonio sports centre'],
    ['Πλατεία Σκρα', '', 'στην πλατεία Σκρα, στην Καλαμαριά', 'Skra Square', at(652, 6243)],
    ['Μαρίνα Θεσ/νίκης', '', 'στην Αρετσού', 'Aretsou', at(700, 6480)],
    ['Νέα Κρήνη', 'station', 'στη Νέα Κρήνη', 'Nea Krini', at(1500, 6950)],
    ['Παλατάκι (Κυβερνείο)', '', 'στο Παλατάκι, στο Καραμπουρνάκι', 'the Palataki'],
    ['Αερολιμένας Μακεδονία', '', 'στο αεροδρόμιο', 'the airport', at(2950, 11920), at(2947, 11904)],
  ],
  tall: /^(Λεωφόρος Στρατού|Στρατού|Εθνικής Αμύνης|Βασιλέως Γεωργίου Α΄?|Βασιλίσσης Όλγας|Μεγάλου Αλεξάνδρου|Δεσπεραί|Ανθέων|Αγγελάκη|Τρίτης Σεπτεμβρίου|Γ' Σεπτεμβρίου)$/,
  /** Colder winters than in Athens: of the 45,000 trees in the streets most lose their leaves, and only 1,350 are bitter oranges. slim: where a crown has no room before the balconies, a privet (kind 8 here).
      See tools/streets.mjs and tools/chunk-worker.mjs, and `trees` in src/cities/thessaloniki/ground.js. */
  trees: { avenue: [0.6, 1], main: [0.35, 0.98], small: [0.12, 0.96], single: [0.45, 0.98], grove: [0.32, 0.42, 0.425, 0.72, 0.74], slim: 8 },
  /** Rows of trees that somebody has drawn as a line are planted: 62 km of them. */
  rows: true,
  /** Streets with a tree every few metres on both sides, as on photos of 2026. */
  leafy: /^(Εγνατία|Ιωάννη Τσιμισκή|Εθνικής Αμύνης|Παύλου Μελά|Αγίας Σοφίας|Στρατού|Κωνσταντίνου Καραμανλή|Αλεξάνδρου Παπαναστασίου|Βασιλίσσης Όλγας)$/,
  /** Dark and dense in every season: privets. */
  evergreen: /^Εγνατία$/,
  /** Main streets that ran along one side of their gap, with a metre of pavement there and nine across from it: they go to the middle as the small ones do (tools/middle.mjs). Two carriageways with an island between them stay. */
  central: (name, one) => (one
    ? /^(Ιωάννη Τσιμισκή|Βασιλίσσης Όλγας|Βασιλέως Γεωργίου|Δελφών)$/
    : /^(Εγνατία|Αλεξάνδρου Παπαναστασίου|Παπάφη|Ελευθερίου Βενιζέλου|Πόντου|Ακροπόλεως|Κλαυθμώνος|Αγίας Σοφίας|Βασιλέως Γεωργίου|Πασαλίδη|Ολυμπιάδος|Στρατού|Κασσάνδρου|Περικλέους|Γεωργίου Παπανδρέου|28ης Οκτωβρίου|Καλλιθέας|Ανδρέα Παπανδρέου|Μεταμορφώσεως|Γρηγορίου Λαμπράκη|Μαρμαρά|Καυκάσου|Γρηγορίου Κολωνιάρη)$/).test(name),
  /** Two lanes each way say the map's tags, one is what is left there: cars stand along the kerb on its whole length, on photos and by what those say who drive there. */
  lined: /^Αλεξάνδρου Παπαναστασίου$/,
  treeless: /^(Νίκης|Μητροπολίτου Ιωσήφ|Καλαποθάκη|Πλατεία Αριστοτέλους)$/,
  /** The map has 19 kiosks in all: tools/kiosks.mjs puts more where there is room. */
  kiosks: { many: 110, apart: (x, z) => 170 + 0.07 * Math.hypot(x - 400, z + 100) },
  divided: [
    { name: /^(Περιφερειακή Οδός Θεσσαλονίκης|Εσωτερική Περιφερειακή Οδός Θεσσαλονίκης|Μίκη Θεοδωράκη|Παλαιού Σταθμού|Δυτική Είσοδος Θεσσαλονίκης)$/, kind: 0 },
    { name: /^(Εθνική Οδός Μουδανιών|Θεσσαλονίκης - (Περαίας|Πολυγύρου)|Αεροδρομίου|(Λεωφόρος )?Γεωργικής Σχολής)$/, kind: 0 },
    { name: /^(Μοναστηρίου|Νέα Μοναστηρίου|26ης Οκτωβρίου|Δενδροποτάμου|Κωνσταντίνου Καραμανλή)$/, kind: 0 },
  ],
  openAir: ['Θερινός Κινηματογράφος Ναταλί', 'Σινέ Άλεξ'],
  /** Wooden poles: none within the walls below Ολυμπιάδος nor along the sea, where the cables lie under the street; many in the upper town, on the slopes above it and in the villages that the city has swallowed. */
  poles: (x, z) => (upper(x, z) ? 0.6 : panorama(x, z) ? 0.75 : centre(x, z) ? 0 : z < -2000 || x > 4200 || z > 7600 ? 0.6 : 0.3),
  buses: 'ΟΑΣΘ',
  psv: true,
  steady: true,
  laned: true,
  /** Buses have a lane of their own along the whole of Εγνατία, both ways (cameras watch it); the mappers have drawn it from Βενιζέλου on. */
  shared: (t) => (t.name === 'Εγνατία' && t.lanes === '6' && t.oneway !== 'yes' ? 3 : 0),
  metro: {
    // One trunk, and since 27 August 2026 the branch to Καλαμαριά: line 2
    lines: Object.fromEntries([
      ...['Νέος Σιδηροδρομικός Σταθμός', 'Δημοκρατίας', 'Βενιζέλου', 'Αγίας Σοφίας', 'Σιντριβάνι', 'Πανεπιστήμιο', 'Παπάφη', 'Ευκλείδης', 'Φλέμινγκ', 'Ανάληψη', '25ης Μαρτίου'].map((name) => [name, [1, 2]]),
      ...['Νομαρχία', 'Καλαμαριά', 'Αρετσού', 'Νέα Κρήνη', 'Μίκρα'].map((name) => [name, [2]]),
    ]),
    line: [1],
    latin: { 'Νέος Σιδηροδρομικός Σταθμός': 'New Railway Station', '25ης Μαρτίου': '25 Martiou' },
    short: { 'Νέος Σιδηροδρομικός Σταθμός': 'Νέος Σιδ. Σταθμός' },
    old: new Set(),
    house: new Set(),
    posts: [],
    open: {},
    // the newest stations have no stairs in the map yet: on the pavement beside them
    doors: {
      'Νομαρχία': [[1381.5, 4529.8, 2.39], [1399.8, 4584.4, 2.97]],
      'Νέα Κρήνη': [[1766.1, 6712.2, 0.83], [1747.7, 6743.9, -2.35]],
      'Μίκρα': [[2204.7, 7191.4, -2.29], [2186.9, 7220.3, 0.82]],
    },
  },
  signs: {
    places: {
      centre: ['Κέντρο', 'Centre', 22.9440, 40.6335, /^(Θεσσαλον[ίι]κη.*(Κ[έε]ντρο)?|Κ[έε]ντρο)$/i], airport: ['Αεροδρόμιο', 'Airport', 22.9760, 40.5210, /Αεροδρ|^Μακεδον[ίι]α$/i],
      athens: ['Αθήνα', 'Athina', 22.7300, 40.6200, /^Αθ[ήη]να/i], katerini: ['Κατερίνη', 'Katerini', 22.7300, 40.6200, /^Κατερ[ίι]νη/i], edessa: ['Έδεσσα', 'Edessa', 22.7200, 40.6900, /^[ΈΕ]δεσσα/i],
      serres: ['Σέρρες', 'Serres', 22.9800, 40.7700, /^Σ[έε]ρρες/i], kilkis: ['Κιλκίς', 'Kilkis', 22.9000, 40.7700, /^Κιλκ[ίι]ς/i], kavala: ['Καβάλα', 'Kavala', 23.0600, 40.7600, /^Καβ[άα]λα/i],
      chalkidiki: ['Χαλκιδική', 'Chalkidiki', 23.0700, 40.4700, /^Χαλκιδικ[ήη]/i], moudania: ['Ν. Μουδανιά', 'N. Moudania', 23.0600, 40.4600, /Μουδανι[άα]/i], polygyros: ['Πολύγυρος', 'Polygyros', 23.1000, 40.5200, /^Πολ[ύυ]γυρος/i],
      evosmos: ['Εύοσμος', 'Evosmos', 22.9080, 40.6690, /Ε[ύυ]οσμος/i], evkarpia: ['Ευκαρπία', 'Efkarpia', 22.9480, 40.6830, /^Ευκαρπ[ίι]α/i], polichni: ['Πολίχνη', 'Polichni', 22.9480, 40.6610, /^Πολ[ίι]χνη/i],
      stavroupoli: ['Σταυρούπολη', 'Stavroupoli', 22.9330, 40.6650, /^Σταυρο[ύυ]πολη/i], oreokastro: ['Ωραιόκαστρο', 'Oreokastro', 22.9170, 40.7200, /^Ωραι[όο]καστρο/i], neapoli: ['Νεάπολη', 'Neapoli', 22.9400, 40.6530, /^Νε[άα]πολη/i],
      kordelio: ['Κορδελιό', 'Kordelio', 22.8950, 40.6680, /^(Ν[έε]ο )?Κορδελι[όο]/i], kalamaria: ['Καλαμαριά', 'Kalamaria', 22.9500, 40.5820, /^Καλαμαρι[άα]/i], toumba: ['Τούμπα', 'Toumba', 22.9760, 40.6130, /Το[ύυ]μπα/i],
      charilaou: ['Χαριλάου', 'Charilaou', 22.9690, 40.6030, /^Χαριλ[άα]ου/i], pylaia: ['Πυλαία', 'Pylea', 22.9900, 40.6000, /^Πυλα[ίι]α/i], panorama: ['Πανόραμα', 'Panorama', 23.0310, 40.5880, /^Παν[όο]ραμα/i],
      thermi: ['Θέρμη', 'Thermi', 23.0190, 40.5470, /^Θ[έε]ρμη/i], peraia: ['Περαία', 'Perea', 22.9250, 40.5020, /^(Περα[ίι]α|Ν\. ?Μηχανι[ώω]να|Επανομ[ήη]|Επανωμη)/i],
      port: ['Λιμάνι', 'Port', 22.9320, 40.6350, /Λιμ[άα]νι|Προβλ[ήη]τα/i], ktel: ['ΚΤΕΛ', 'Bus Station', 22.9020, 40.6545, /^ΚΤΕΛ/i], market: ['Κεντρική Αγορά', 'Central Market', 22.8960, 40.6500, /Κεντρικ[ήη] Αγορ[άα]/i], kalochori: ['Καλοχώρι', 'Kalochori', 22.8600, 40.6440, /^Καλοχ[ώω]ρι/i],
    },
    avenues: [
      [/^Εγνατία$/, 'athens airport centre'], [/^Μοναστηρίου$/, 'edessa athens centre'], [/^Νέα Μοναστηρίου$/, 'edessa athens centre'], [/^26ης Οκτωβρίου$/, 'athens katerini centre'], [/^Παλαιού Σταθμού$/, 'athens katerini port'],
      [/Τσιμισκή$/, 'airport chalkidiki centre'], [/^(Λεωφόρος )?Νίκης$/, 'port athens'], [/^Αγίου Δημητρίου$/, 'neapoli centre'], [/Κωνσταντίνου Καραμανλή$/, 'airport chalkidiki centre'], [/Βασιλίσσης Όλγας$/, 'centre'],
      [/Γεωργίου Παπανδρέου$/, 'kalamaria airport'], [/^Μεγάλου Αλεξάνδρου$/, 'kalamaria airport centre'], [/^Βούλγαρη$/, 'charilaou kalamaria'], [/^Εθνικής Αντιστάσεως$/, 'airport thermi centre'], [/Γεωργικής Σχολής$/, 'airport thermi centre'],
      [/^Περιφερειακή Οδός/, 'chalkidiki airport kavala athens'], [/^Εσωτερική Περιφερειακή/, 'athens evosmos kavala'], [/^Εθνική Οδός Μουδανιών$/, 'chalkidiki airport centre'], [/^Εγνατία Οδός$/, 'kavala edessa athens'], [/^Δυτική Είσοδος/, 'athens katerini centre'],
      [/^Μίκη Θεοδωράκη$/, 'serres kilkis stavroupoli centre'], [/^Λαγκαδά$/, 'serres stavroupoli centre'], [/^Δενδροποτάμου$/, 'evosmos port'], [/^Ανδρέα Παπανδρέου$/, 'evosmos centre'], [/^Παπανικολάου$/, 'polichni centre'],
      [/^Θεσσαλονίκης - (Πολυγύρου|Περαίας)/, 'polygyros peraia centre'], [/^Αεροδρομίου$/, 'airport centre'], [/^Αλεξάνδρου Παπαναστασίου$/, 'charilaou centre'], [/^Γρηγορίου Λαμπράκη$/, 'toumba centre'], [/^Επταπυργίου$/, 'neapoli centre'], [/^Πανοράματος$/, 'panorama centre'],
    ],
  },
  courts: [],
  /** Roads without pavements: the ring roads, the way to the airport and to Χαλκιδική, the motorways. */
  fast: (t) => /^(motorway|trunk)/.test(t.highway || '') && (/^motorway/.test(t.highway) || t.motorroad === 'yes' || t.expressway === 'yes' || parseInt(t.maxspeed) >= 80),
  wild: {
    suburbs: -5250,
    lawn: (x, z) => quay(x, z) === 'walk',
    port: [[-500, -90, 260], [-1000, -420, 520], [-1700, -560, 520], [-2350, -760, 480]],
  },
  boats: {
    rich: [[640, 6480, 420, 0.75]],
    port: [-1500, -300, 1450],
  },
  round: true,
  /** What the map has as a building and is below the ground: the halls of the metro, which are drawn across the streets above them, and the toilets under Αριστοτέλους. */
  sunk: (t) => (t.location === 'underground' && +t.layer < -1) || (t.amenity === 'toilets' && t.level === '-1'),
  /** The airport's terminal: its outline has the roofs over both roads to the departures in it. */
  walled: { r18101730: ['w1317852977', 'w1319271186', 'w1319271187', 'w1317852976'] },
  passable: true,
  /** Εγνατία at Παναγίας Δεξιάς: OpenStreetMap has lights for people on the side street, and none on the avenue; drivers say that there are none. */
  unlit: [[1004, 96.8]],
  /** All the big streets had their green together there and stood in each other's way: tools/swaps.mjs. Of 270 junctions tried in the traffic model these eight get much better:
      together 45 % more cars get through, and waits of over a minute fall by 63 %. */
  swaps: [
    [1882, 1969, 'Κωνσταντίνου Καραμανλή'], [1898, 2026, 'Κωνσταντίνου Καραμανλή'], [1859, 1463, 'Κωνσταντίνου Καραμανλή'], [1511, 1571, 'Αλεξάνδρου Παπαναστασίου'],
    [225, -894, 'Καραολή και Δημητρίου των Κυπρίων'], [-325, -1266, 'Αγίου Δημητρίου'], [-293, -1244, 'Αγίου Δημητρίου'], [698, 5514, 'Χηλής'],
    [-1804, -3172, 'Δενδροποτάμου'], [-1778, -3186, 'Δενδροποτάμου'],
    [2871, 3866, 'Νικάνορος'], [2867, 3845, 'Νικάνορος'],
  ],
  landmarks: LANDMARKS,
};
