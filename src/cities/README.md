# A city

Every city is a folder here and a folder of files in `public/`. Shared code never names a place: it asks `CITY` from `#here` (`src/here/page.js` says how that works), and what only one city has is `null` or `[]` in the others.

| File | What is in it | Who reads it |
| --- | --- | --- |
| `city.js` | the facts: where it lies, how large its map is, its folder in `public/`, the colours of its cabs and of its first page, what drivers name on the wireless (`air`) and to passengers (`heard`) | everybody: `CITY` from `#here` |
| `roads.js` | what one needs to drive: where shifts start, closed streets, police checks, doors and sights (`ROADS` from `#here`) | pages and the city server |
| `ground.js` | what the workers lay over the pieces: rails, greens, yards, arrows, rim, building sites, parts drawn by hand (`GROUND` from `#ground`) | workers, tools |
| `look.js` | how it looks apart from its map (`LOOK` from `#look`): see below | the page |
| `quarters.js` | parts of the city with walls, shops, awnings and clothes of their own | everybody |
| `talk.js` | what passengers say and where they go, what they know of the city, the radio stations, shop names. `swap` and `dialect`: how lines that all cities share are said here. `places`: where passengers want to go, for a city whose places did not come with the first recordings. `draft: true`: nothing of it is recorded yet | page and web: `TALK` from `#talk` |
| `said.json` | the recordings of what is said here only, and their seconds. Made by `tools/said.ts`; the sounds are in `public/spoken` | the web: `lib/spoken.ts` |
| `turns.json` | the turns into its streets that come up most, Greek and English: `tools/turns.mjs`, to be run when the map is final. How a date or an abbreviation in a street name is read: `SAID_IN` in `lib/streets.ts` | the web: `lib/streets.ts` |
| `turns-made.json`, `asked.json` | the recordings of those turns, and of the landmarks and addresses that passengers ask for (which ones, and how a name is read: `ELSEWHERE` in `tools/asked.ts`), with their seconds. Made by `tools/street-voices.ts`. A landmark or an address without a recording is not asked for, and a renamed street needs a new one | the web, `tools/pieces.mjs` |
| `coast.js` | the outline for the small maps, made by `tools/small-map.mjs` | the page |
| `enter*.js`, `game.js`, `map.js`, `worker.js` | the ways in: copy them | the bundler |

Every key is explained where Athens has it. Those that are easily forgotten for a new city, because Athens' own words would show there instead:

- `LOOK.heavy`: bus lines, coaches and what is on lorries. `LOOK.town`: who gave the driver the card on the dashboard. `LOOK.march` (`march.js`): banners, placards, flags and the giant things of its marches, one set for each of the `CAUSES` in `closed.js` (at most six), and the tapes with the slogans; without a tape only the drum and the crowd are heard. `LOOK.says`: banners at the back of a march and prices on the market stalls. `LOOK.slogans`: on walls.
- `ROADS.abreast`: how many lanes each way traffic may use at most on an avenue with two directions (2 where it is left out).
- `ROADS.beyond`: streets where people do not walk by the kerb because a bicycle path or a railing runs there, and how far from it they do (`beyond` in `src/game/nav.js`).
- `LOOK.metro`: colours, sign, map and ends of its metro. May be left out: `behind` (round the ring), `board` (back and letters of a name), `sign` and `roof` (functions that build a tall sign of its own and a roof over every stairs, see `thessaloniki/station.js`), `posts` (where those signs stand: `tools/metro-posts.mjs`).
- `LOOK.life`: squares with cafés, sellers, pigeons, dogs, and all of Christmas. `terraces` (tables along a wall) and `shore` (who fishes or sits at the water) may be left out: `src/street/shore.js`.
- `LOOK.climber` and `LOOK.degrees`: what grows up old houses, and the temperature on the dashboard by month.
- `LOOK.windows`: true where a landmark has the wall kind SHOP, a shop window that one looks into.
- `LOOK.airs`: how thick the haze is on the days of the city, one factor per day in turn (Olympus is there on some days only). Without it every day is alike.
- `LOOK.bent` and `LOOK.metal`: lamps and traffic lights on bent pipes, and the colour of their metal (Thessaloniki: bare zinc). `LOOK.privet`: the ninth kind of tree is a privet.
- `GROUND.trees`: how many of the map's mulberries are bitter oranges, and how many privets. Left out: two of three are bitter oranges, as in Athens.
- `GROUND.quarters` and `GROUND.says`: adverts that name a part of Athens, and the second lines on shop signs.
- `GROUND.works.WORDS`: what is printed on the hoardings of building sites.
- `GROUND.folk` with `LOOK.folk`: a kind of old house that only this city has, its shape and the pictures of its walls (Thessaloniki: `upper.js`, `upper-look.js`).
- `LOOK.setts`: which streets are laid with stones and not with asphalt, and how those look (Thessaloniki: `setts.js`).
- `GROUND.sites[].rooms`: a real shop drawn by hand in a wall of the map, open to the street (`src/world/inside.js`, example `thessaloniki/yannis.js`).
- `GROUND.sites[].arcades`: shops at the back of the arcades of landmarks (`src/world/arcades.js`, example `thessaloniki/centre.js`).
- `ROADS.haunts`: places that passengers ask for more often than others: `[name, from hour, to hour, one ride in how many]`.
- `LOOK.lean`: how the slope turns the view where a shift begins; `LOOK.kerb`, which may be left out: how many metres to the right of the driver people walk there, if a bicycle path comes first. The start page needs it for the post of its road signs, and four pictures of that view next to its page, with where the post is seen in them (`app/(game)/still.tsx`).
- `CITY.late`: whether late.js knows its nights.

Made by tools and never by hand: `*-map.js`, `bans.js`, `beyond.*`, `coast.js`, `dividers.js`, `narrow.js`, `hills/`.

What the tools that build the map know of a city is in `tools/cities/<id>.mjs` (`PLACE`). After `tools/build-map.mjs` they run in this order: poles, aside, dividers, halfup, avenues, bans, greens, yards, beyond, swaps, relight, pieces, small-map. For Thessaloniki then metro-posts, egnatia and corners (railings, low walls and stone cubes at the large junctions: `thessaloniki/corners-plan.js`).

Fields of `PLACE` that a city may leave out: `trees` (its `slim`: what stands where a crown has no room), `treeless`, `evergreen` (streets lined with privets), `leafy` (a tree every few metres), `rows` (rows of trees that somebody has mapped as a line), `central` (avenues that go to the middle of their gap, as the small streets do), `lined` (avenues with cars along the kerb, where the map counts one lane too many), `kiosks`, `psv` and `shared` (bus lanes), `laned` (white lines between the lanes of an avenue with two directions), `ridges`, `divided`, `flats` (what is level by the sea, see `shore` in `tools/coast.mjs`), `openAir`, `tended`, `spelt` and `latin` (names put right, in Greek and in Latin letters), `steady` (a corrected name moves the trees of its own street only: every new city should have it), `newer` (streets that have changed since they were mapped), `poles`, `shed`, `fast` (expressways: no pavement, no people, no scooters, no addresses), `wild.lawn` (mown, not bare earth), `sunk` (buildings that are below the ground), `walled` (which parts of an outline have walls, where it has roofs over a road in it), `passable` (houses give way where a cab would not fit through: every new city should have it), `unlit` (crossings that say they have lights, and have none), `swaps` (junctions where one of two big streets needs the other green, or they stand in each other's way all day: `tools/swaps.mjs`), `metro.latin`, `districts` and `across` (what blue boards that are older than a part of the city say as well). `athens.mjs` and `thessaloniki.mjs` say at each what it does.

Rules:

- World metres: x east, z **south**, x = z = 0 in the middle of the city. Squares of 250 m. Streets, junctions and names are numbered from 0 in each city.
- These files are data. They import nothing that is shared with other cities: shared code is loaded after them and reads them at once.
- Whoever loads one city downloads nothing of another.
- The web (`app/`, `lib/`) serves all cities at once. It is told which one, and `#here` throws there.

Tools, tests and the city server take the city from `CITY_ID`, and without it from Athens: `CITY_ID=thessaloniki node tools/pieces.mjs`.
