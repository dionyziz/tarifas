// What of the page is seen, and how: runs in the web view of the app and in Chrome, and same.mjs lays the two side by side
globalThis.boxes = () => {
  // whatever moves is brought to its end, or two pictures of one page would differ
  for (const a of document.getAnimations()) try { a.effect.getComputedTiming().iterations === Infinity ? (a.pause(), (a.currentTime = 0)) : a.finish(); } catch { /* one without an end */ }
  const LOOKS = ['color', 'backgroundColor', 'backgroundImage', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textTransform', 'textDecorationLine', 'textAlign', 'whiteSpace', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderTopColor', 'borderTopStyle', 'borderTopLeftRadius', 'borderBottomRightRadius', 'boxShadow', 'textShadow', 'opacity', 'paddingTop', 'paddingLeft', 'cursor', 'display', 'position', 'zIndex', 'overflowY', 'filter', 'clipPath', 'accentColor', 'fill', 'stroke'];
  const looks = (e, part) => { const s = getComputedStyle(e, part), o = {}; for (const k of LOOKS) o[k] = s[k]; o.behind = s.backdropFilter ?? s.webkitBackdropFilter; o.bare = (s.appearance || s.webkitAppearance); if (part) o.content = s.content; return o; };
  const all = [], many = new Map();
  const walk = (e, path, inert) => {
    if (/^(script|style|link|meta|head|template)$/i.test(e.tagName) || e.id === 'view') return;
    const gone = e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    if (gone && getComputedStyle(e).display === 'none') return;
    const r = e.getBoundingClientRect(), key = path + '/' + e.localName + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).sort().join('.') : ''), n = many.get(key) ?? 0;
    many.set(key, n + 1);
    const own = [...e.childNodes].filter((c) => c.nodeType === 3).map((c) => c.data).join('').trim(), name = n ? `${key}#${n}` : key;
    if (!gone && r.width && r.height) all.push({ key: name, box: [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10), says: own, looks: looks(e), before: looks(e, '::before'), after: looks(e, '::after') });
    if (e.localName !== 'svg') for (const c of e.children) walk(c, name);
  };
  walk(document.body, '');
  const fonts = [...document.fonts].map((f) => `${f.family} ${f.weight} ${f.status}`).sort();
  return { wide: innerWidth, high: innerHeight, dense: devicePixelRatio, fonts, all };
};
