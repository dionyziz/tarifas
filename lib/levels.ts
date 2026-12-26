// The levels of detail in the picture: the keys of LEVELS in src/level.js, which only a browser can load.
export const LEVELS = ['ultra', 'high', 'medium', 'low', 'phone', 'light', 'least', 'bare'] as const;
export type Level = (typeof LEVELS)[number];
