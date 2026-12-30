// The pages of the game, one after the other: [name, how to get there, milliseconds until it stands]. The same words run in the app and in Chrome
{
  const $ = (s) => document.querySelector(s), press = (s) => { const e = $(s); if (!e) throw new Error('no ' + s); e.click(); }, hud = () => dbg.fares.g.hud, sheets = () => hud().mn?.sheets ?? dbg.shop.sheets;
  const till = async (is, ms = 60000) => { const end = Date.now() + ms; while (!is()) { if (Date.now() > end) throw new Error('waited in vain'); await new Promise((r) => setTimeout(r, 100)); } };
  const back = async () => { for (let k = 0; k < 4 && sheets().e; k++) sheets().back(), await new Promise((r) => setTimeout(r, 900)); };
  const menu = (page) => async () => { await back(); press(`.menu [data-page=${page}]`); };
  const PASSES = { passes: [{ hours: 24, cents: 299, price: '2,99 €' }, { hours: 168, cents: 799, price: '7,99 €' }, { hours: 720, cents: 1999, price: '19,99 €' }], fine: { cents: 2999, hours: 720, name: 'Ταρίφας Μετρ', brief: 'με δέρμα και κομπολόι' }, plain: true };
  const door = (f) => async () => { await back(); f(dbg.door); };
  globalThis.PAGES = [
    ['menu', () => till(() => $('.start.fit')), 1500],
    ['how', menu('how'), 1200], ['news', menu('news'), 2500], ['code', menu('code'), 1200], ['options', menu('options'), 1200],
    ['options-below', () => { const p = $('.sheet .page'); p.scrollBy(0, 1e4); }, 800],
    ['own', async () => { await back(); hud().mn.page('own', $('.menu [data-page=code]')); }, 1200],
    ['move', async () => { await back(); hud().mn.page('move', $('.menu [data-page=code]')); }, 1500],
    ['calling', door((d) => d.calling()), 900], ['calling-late', door((d) => d.calling(true)), 900],
    ['waiting', door((d) => d.waiting({ place: 7, eta: [6, 9] }, null, null, false, null, null, true)), 1200],
    ['offer', door((d) => d.offer(42, Date.now() + 864e5, 'ABCD-EFGH')), 900],
    ['out', door((d) => d.out('elsewhere')), 900], ['banned', door((d) => d.out('banned', Date.now() + 9e6)), 900],
    ['street', async () => { dbg.door.close(); await back(); press('.start.fit'); await till(() => dbg.licence.started, 90000); }, 6000],
    ['toast', () => hud().toast('Ο επόμενος πελάτης θα σας ακούει.', 60), 700],
    ['radio', () => hud().radio('Ραδιόφωνο 9,84', 3, 8), 700],
    ['subtitle', () => { hud().toast('', 0.01); hud().subtitle('Καλημέρα! Στο Σύνταγμα, και βιάζομαι.', 'p', 60, 'Good morning'); }, 700],
    ['job', () => hud().job({ el: 'Πλατεία Συντάγματος' }, true, false, 5), 900],
    ['choices', () => hud().choices(['Από την Πανεπιστημίου', 'Από την Ακαδημίας']), 700],
    ['prompt', () => { hud().choices(null); hud().prompt('Σταματήστε εδώ', '3'); }, 700],
    ['tip', () => hud().tip('K', 'Κλείνει τις φωνές των πελατών'), 700],
    ['update', () => hud().update({ title: 'Ασύρματος για όλους', late: true }), 700],
    ['advert', () => { hud().update(null); hud().advert({ name: 'Φούρνος', link: 'https://www.example.com/' }); }, 700],
    ['receipt', () => { hud().advert(null); hud().prompt(''); hud().job(null); hud().receipt({ to: 'Πλατεία Συντάγματος', fare: 6.4, tip: 1.5, proper: 1, extra: 0, story: { times: 1.5, sum: 2, el: 'Μα τι ωραία διαδρομή', remark: 'Θα το πω και στην κόρη μου' }, cut: 0, bumps: 2, half: 0, stars: 4.5, rank: { el: 'Μάστορας', what: 'Ξέρετε την πόλη' }, next: { fares: 3 }, sends: 'slip' }); }, 1200],
    ['deaf', () => { hud().receipt(null); hud().hint.classList.remove('on'); hud().sub.classList.remove('on'); hud().deaf(() => {}); }, 900],
    ['broken', () => { hud().deaf(null); hud().broken('much'); }, 700],
    ['waits', () => { $('.broken')?.remove(); hud().waits('lost'); }, 700],
    ['wireless-rules', async () => { hud().waits(null); if (dbg.licence.extra && !$('.agree')) dbg.licence.extra.turn(true); await till(() => $('.agree'), 9000); }, 1200],
    ['wireless-ticked', () => press('.agree'), 700],
    ['wireless-on', () => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('Με ασύρματο')).click(), 6000],
    ['wireless-off', () => dbg.licence.extra.turn(false), 1500],
    ['map', () => dbg.map.toggle(true), 2500], ['map-over', () => dbg.map.toggle(false), 900],
    ['street-menu', () => press('.keys .help'), 1500],
    ['street-menu-below', () => { $('.sheet .page').scrollBy(0, 1e4); }, 800],
    ['career', async () => { await back(); press('.keys .help'); await new Promise((r) => setTimeout(r, 900)); dbg.shop.career($('.keys .help'), () => 7200); }, 1500],
    ['top', async () => { await back(); press('.keys .help'); await new Promise((r) => setTimeout(r, 900)); (dbg.fares.g.top.last ??= { euros: { of: 0, list: [] }, stars: { of: 0, list: [] } }), dbg.shop.top($('.keys .help')); }, 1500],
    ['pass', async () => { await back(); press('.keys .help'); await new Promise((r) => setTimeout(r, 900)); dbg.fares.talk.can = { ...dbg.fares.talk.can, ...PASSES }; await dbg.shop.open([$('.keys .help'), 'menu']); }, 2000],
    ['pass-dear', () => press('.sheet .ticket.fine'), 1500],
    ['paper', async () => { await back(); await new Promise((r) => setTimeout(r, 600)); dbg.fares.slip = { ride: 'k', line: null }; hud().onSend(); await till(() => $('.send img'), 15000); }, 1200],
    ['street-again', async () => { hud().card?.close('back'); await back(); }, 1500],
    ['end', async () => { await back(); dbg.licence.stop?.(); }, 1500],
  ];
}
