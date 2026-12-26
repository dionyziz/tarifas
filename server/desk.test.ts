// An admin who speaks on the wireless: who is let through, and who hears it. With a real server, because the city itself knows nothing of lines.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { BASE, SOUND } from '../src/game/wire.js';

test('only whom the web has signed it for speaks as the base, and everybody hears it but they themselves', { timeout: 60_000 }, async () => {
  process.env.SESSION_SECRET ||= 'a secret for the tests, which nobody else has';
  const { PLAYER, seal } = await import('../lib/guard'), { DESK, stamp } = await import('../lib/city'), port = 12_000 + (process.pid % 8000);
  const city = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env: { ...process.env, DATABASE_URL: '', CITY_PORT: `${port}`, CITY_HOST: '127.0.0.1', CITY_FROM: '', CITY_RADIO: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  const page = async (id: string, what = 'listen') => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/city`, { origin: 'http://127.0.0.1', headers: { cookie: `${PLAYER}=${seal(id, 'player')}` } }), got: any[] = [];
    ws.on('message', (d, binary) => got.push(binary ? [...(d as Buffer)] : JSON.parse(String(d))));
    await once(ws, 'open');
    const say = (m: object) => ws.send(JSON.stringify(m));
    say({ t: what });
    /** What came since we last asked, without what comes all the time. */
    const heard = async () => (await new Promise((ok) => setTimeout(ok, 250)), got.splice(0).filter((m) => Array.isArray(m) || ['air', 'mine', 'busy'].includes(m.t)));
    return { ws, say, heard };
  };
  try {
    for (let text = ''; !text.includes(`:${port},`); ) text += (await once(city.stdout!, 'data'))[0]; // now it listens
    const desk = await page('admin'), ear = await page('ear'), player = await page('player', 'join'), talk = (voice?: unknown) => ({ t: 'talk', voice });
    for (const voice of [undefined, 7, 'x', stamp(), seal(String(Date.now() - 1), DESK), seal(String(Date.now() + 1e6), DESK)]) desk.say(talk(voice));
    player.say(talk(stamp(DESK))); // over the line of a game it is no use either
    desk.ws.send(Buffer.from([1, 2, 3]));
    assert.deepEqual([await desk.heard(), await ear.heard()], [[], []]);
    desk.say(talk(stamp(DESK))), desk.ws.send(Buffer.from([1, 2, 3]));
    const air = { t: 'air', licence: BASE };
    assert.deepEqual([await desk.heard(), await ear.heard()], [[air, { t: 'mine', ears: 1 }], [air, [SOUND, 1, 2, 3]]]);
    ear.say(talk(stamp(DESK))), ear.say({ t: 'over' }), ear.ws.send(Buffer.from([9])); // another admin
    assert.deepEqual([await ear.heard(), await desk.heard()], [[{ t: 'busy' }], []]);
    desk.say({ t: 'over' });
    assert.deepEqual([await ear.heard(), await desk.heard()], [[{ t: 'air', licence: null }], [{ t: 'air', licence: null }]]);
    const eye = await page('eye', 'watch'); // the panel's page of what was said: it is told all that is, and is nobody who listens
    await eye.heard(), desk.say(talk(stamp(DESK))), desk.ws.send(Buffer.from([4]));
    assert.deepEqual([await desk.heard(), await eye.heard()], [[air, { t: 'mine', ears: 1 }], [air, [SOUND, 4]]]);
    desk.say({ t: 'over' }), eye.ws.close(), await ear.heard(), await desk.heard();
    desk.say(talk(stamp(DESK))), await desk.heard(), desk.ws.close(); // the page is closed in the middle of a word
    assert.deepEqual(await ear.heard(), [air, { t: 'air', licence: null }]);
  } finally {
    city.kill();
  }
});
