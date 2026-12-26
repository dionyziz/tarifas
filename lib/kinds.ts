// The kinds of code and for how long one can be good, by name. They stand apart from lib/codes.ts, which brings the database along, so that a page in the browser can say them too.
export const KINDS = { paid: 'Πληρωμένος', friend: 'Φίλος', press: 'Δημοσιογράφος', gift: 'Δώρο', prize: 'Για τον πρώτο', test: 'Δοκιμή' } as const; // prize: many see it, on a poster or on Instagram. It stays with the first who types it in
export type Kind = keyof typeof KINDS;
/** For how long one can be given, in hours. They count from when it is first typed in. */
export const SPANS = { 4: '4 ώρες', 24: '24 ώρες', 48: '48 ώρες', 72: '3 μέρες', 168: '1 εβδομάδα', 720: '30 μέρες', 8760: '1 χρόνος' } as const;
