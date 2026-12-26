import { connection } from 'next/server';
import { opened } from '@/lib/cities';
import { headcount } from '@/lib/city';
import { handy } from '@/lib/handy';
import { FIRST } from '@/src/cities/signs.js';

/** How many more could drive for nothing at once, in each city that is open to everybody. Whoever waits there already comes first. A city that does not answer has no room. */
const free = handy('free seats', async () => Object.fromEntries(await Promise.all([FIRST, ...(await opened())].map(async (id) => {
  const c = await headcount(id);
  return [id, c ? Math.max(0, c.licences - c.free - c.offered - c.waiting) : 0];
}))), {} as Record<string, number>);

/** For those who wait in the queue of one city, whose page asks every ten seconds (src/game/towns.js). The same answer serves everybody for a while. */
export async function GET() {
  await connection();
  return Response.json(await free(), { headers: { 'cache-control': 'no-store' } });
}
