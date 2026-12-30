// In the app: goes through pages.js and leaves what is seen in the log and in pictures (same.mjs reads them)
{
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  void (async () => {
    for (const [name, go, ms] of PAGES) {
      let fault = '';
      try { await go(); } catch (e) { fault = e.message; }
      await wait(ms);
      host.wish(`page app.tell('same ${name} ' + JSON.stringify({ fault: ${JSON.stringify(fault)}, ...boxes() }))`), await wait(400);
      host.wish(`shot ${SHOTS}/app-${name}.png`), await wait(900);
    }
    host.wish('end');
  })();
}
