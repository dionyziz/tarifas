// What stands along the kerbs of the junctions that most rides go through, as photos of 2026 show it. tools/corners.mjs finds the places for it on the map and writes corners-map.js; corners.js builds it.
/** [what, street, [from x, z, to x, z], side (1: on the right for who drives the way the map draws it, -1: on the left, 0: both), metres behind the kerb, and where a street has two carriageways: only the one that leads east (1) or west (-1)]. */
export const ALONG = [
  // Τσιμισκή from Αγίας Σοφίας to Αγγελάκη: iron railings, so that nobody walks into the traffic
  ['rail', 'Ιωάννη Τσιμισκή', [418, 160, 958, 596], 0, 0.62],
  // round Βελλίδειο, the museums and the Third Army corps: low walls of brown stone with hedges behind them, hedges alone, and beds with a white rim in the middle of Γ' Σεπτεμβρίου
  ['wall', 'Στρατού', [1226, 850, 1300, 975], 0, 3.7],
  ['wall', "Γ' Σεπτεμβρίου", [1080, 850, 1204, 930], 1, 3.5, 1],
  ['hedge', 'Στρατού', [1112, 740, 1205, 832], 0, 3.4],
  ['bed', "Γ' Σεπτεμβρίου", [1080, 850, 1204, 930], -1, 0.45],
  // small posts of concrete that keep cars off the pavement
  ['post', 'Στρατού', [1226, 850, 1310, 1010], 0, 0.5],
  ['stub', 'Αγγελάκη', [900, 300, 1048, 640], -1, 0.5],
  ['stub', 'Παύλου Μελά', [560, 120, 640, 500], 0, 0.5],
  ['stub', 'Αγίας Σοφίας', [430, -215, 530, -100], 0, 0.5],
  ['stub', 'Εγνατία', [66, -545, 135, -470], 0, 0.5],
  // cubes of white stone
  ['cube', 'Εθνικής Αμύνης', [718, 575, 800, 692], 0, 0.55],
  ['cube', 'Αγγελάκη', [900, 300, 1060, 690], 1, 0.6],
  ['cube', '', [1036, 628, 1082, 700], 1, 0.6], // the slip road before ΔΕΘ
  // the bicycle lane is a part of the road
  ['lane', 'Στρατού', [1060, 700, 1330, 1066], 0, -0.75],
  ['lane', '', [1036, 628, 1082, 700], 1, -0.75],
];
/** «Ο κόσμος της καινοτομίας» by Παύλος Κουγιουμτζής, before the main gate of ΔΕΘ: a cube of steel that stands on one of its corners. */
export const SCULPTURE = [1057.7, 649];
/** The wall round the building site before Χαμζά Μπέη, from the mosque along Εγνατία, up Δραγούμη and along Ρεμπέλου: a line of corners with the site on its right. Trees stand behind it and hang over it. */
export const HOARDING = [71.2, -542.5, 59.5, -551.1, 33.8, -568, 32.4, -574.4, 46.1, -593.6, 50.4, -591.7, 64.5, -582];
/** Trees that the map does not have: x, z, kind, how large in hundredths. Behind that wall, and the pine that stands alone and very tall before the park at Βασιλίσσης Όλγας and 25ης Μαρτίου. */
export const TREES = [
  [57.8, -553.8, 8, 118], [51.6, -558, 8, 125], [45.2, -562.3, 8, 112], [38.8, -566.5, 8, 124], [36, -575, 8, 116], [40, -581, 8, 126], [43.9, -586.8, 8, 114], [51.6, -588.6, 8, 120],
  [1169.3, 3677.5, 2, 225],
];
/** The beds by the drive of ΧΑΝΘ within low rims of white concrete, a lawn or a hedge in each. */
export const RIMS = [
  { grows: 'lawn', ring: [990.8, 670.4, 997.4, 662.9, 998.4, 663.8, 991.8, 671.3] },
  { grows: 'hedge', ring: [986.5, 665.2, 985.2, 664.1, 990.5, 658.1, 991.8, 659.2] },
  { grows: 'lawn', ring: [992.6, 672.4, 996.3, 676.2, 1007.7, 676.1, 1008.2, 671.4, 1008.2, 668.2, 1007.3, 664, 1003.3, 660.6] },
];
