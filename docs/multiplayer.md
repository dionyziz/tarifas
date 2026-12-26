# Multiplayer: the plan

20 free cab licences in one shared Athens, and up to 80 if an admin says so. Every player holds one. When they run out, people wait in a queue. Drivers see each other, drive in the same traffic and, if an admin turns it on, talk over a radio.

This is the game from then on: there is no other mode and no switch for it. The only thing an admin switches on and off is the radio.

## What we measured first

**Cabs only meet if we keep them close.** The map is about 10.5 by 10.5 km. A simulation put cabs at random on its main roads:

| 20 cabs within | nearest other cab | others within 300 m |
|---|---|---|
| the whole map | 1.1 km | 0.1 |
| 2 km of Syntagma | 415 m | 0.4 |
| 1.2 km | 223 m | 1.2 |
| 700 m | 115 m | 3.6 |

With 5 cabs within 1.2 km the nearest is 500 m away. So:

- all starting points are in a ring round the centre, 0.8 to 2.5 km from Syntagma, and a new driver gets one with somebody close by
- the first rides are short and between places near the centre. Of a beginner's rides about one in four goes over three kilometres, never the first one; from the second rank on more than half of them do (`outward`, `out`, `FAR` and `LONG` in `src/game/fares.js`). `/admin/players` shows how far people get
- nobody is stuck far from the centre: more than three kilometres out the first passenger wants to go back to it with 40 %, the next one with 60 % and the third in any case (`HOMEWARD`). A beginner gets there in short steps
- the paper map shows the other cabs, so that people can look for each other

**With the southern suburbs** (`public/south`) the map is about 16 by 21 km, sea included. Everybody still starts in the centre. About one passenger in twelve goes to the south (`SOUTHWARD` in `src/game/fares.js`), and never one of a beginner. The city server always has the whole map; the traffic is only there where somebody drives. A step of it takes as long with 100 drivers in the centre as it did without the south, and almost half as long again when 50 of the 100 are in the south, for then fewer of them share the cars around them.

**The wait can be predicted, as a range.** Simulated with 20 drivers and long-tailed shifts, in minutes (8 times out of 10):

| | place 1 | place 5 | place 10 | place 20 |
|---|---|---|---|---|
| half the shifts over 15 min | 0–3 | 3–11 | 8–19 | 19–36 |
| half over 30 min | 0–6 | 7–21 | 17–39 | 39–72 |

These shift lengths are assumptions. The real one is in `/admin`, "Λεπτά ανά βάρδια".

## Where it runs

One droplet, Docker Compose, four containers, and twice as many of `web` and `city` while a new version takes over (see «Zero downtime»). Vercel cannot keep the connections open that `city` needs.

    www.tarifas.cab ── caddy ─┬─ /city ── city   Node + ws: licences, queue, positions, radio
                              └─ rest ─── web    Next.js as today: the page, /talk, /play, /admin
                                           └──── db     Postgres

- **`web` and `city` are two processes**, so that putting a new page online does not throw anybody out of the city.
- **`city` is there once for each city:** see «More than one city».
- **`city` keeps everything in memory.** It reads three things from Postgres: the settings, how long past shifts lasted, and the radio's adverts. What drivers say, while it is checked, it writes there.
- **Next.js stays.** It builds the game and runs `/admin` well. Replacing it would be a rewrite that brings players nothing.
- **At home** Postgres runs in Docker too. PGlite allows one process only, and now there are two, so `lib/db.ts` loses its second driver.
- **Size:** `s-2vcpu-4gb` in `fra1`, $24 a month with 4 TB of traffic. Positions for 20 cabs, full day and night, are about 0.3 TB; the cars around them add about as much again, and twice that with 40.

## The city server

`server/city.ts`, one WebSocket per player at `/city`. JSON for everything except voice and traffic: those are binary, and their first byte says which (`src/game/wire.js`).

| from the player | from the city |
|---|---|
| `join`, `leave` | `wait {place, eta}` |
| `at [x, z, heading, speed, flags, when, gaze]`, 10 a second | `seat {licence, spawn}` |
| `alive` when somebody touches something | `cabs [[licence, x, z, heading, speed, flags], …]`, 10 a second those within 800 m (`near`), once a second all of them; to those who wait only the latter. With `trams [[number, seconds of its trip, how fast they pass, seconds it has stood], …]` for those that are late |
| `ride {from, to, name}` when somebody has got in, without the three when they are out | |
| `bump {licence, way, force}` | `bump`, to the one who was hit |
| `hit car`, `walk [[x, z, heading, speed], …]`, `tail` | the cars around, 10 a second; `tail` |
| `talk`, `over`, voice | `air {licence}`, voice; `mine {ears}` to an admin |
| `radio on/off`, `mute licence` | `out {why}`, `settings` |
| `dial on/off`, `heard at` | `ad {at, in, hash, secs, gain}` |

- **Who is who:** the signed `tarifas` cookie we already have. `/play/join` gives one to new players before the socket opens. The server checks `Origin`, the size of messages and how many arrive.
- **One licence per player.** A second tab takes over from the first.
- **The page decides where its cab is.** The server only drops impossible jumps. There is nothing to win by cheating.
- **Names:** drivers are known by licence number, on the roof and on the radio. No nicknames, so there is only the radio to moderate. One's own number stands on the taximeter while the cab is free, on the card at the dashboard and on the button of the radio: «Ποιο ταξί είμαι;» is what drivers asked each other.

## More than one city

Each city has a server of its own, which knows only that one: `CITY_ID=thessaloniki npm run city`. Nobody in one can see, hear or bump into anybody in another. There is one database, one web and one address for all of them.

- **An own one each:** the streets and cars, the queue, the free licences (setting `licences`, for others than Athens under `licences@thessaloniki`), the radio between drivers, the breaks of the car radio, the numbers minute by minute.
- **The same everywhere:** players, money, stars, rank, passes and codes, who is banned or off the radio, all other settings, posters, adverts, and the news (`updates`) and questions of passengers (`prompts`) that have no `city`. News with one are for whoever drives or waits there, and for whoever has driven there in the last week, in whichever city they are, or only for whoever had driven there before they went out (`past`): each city server asks the database who of its people that is (`drove` and `isFor` in `lib/updates.ts`).
- **In the database** `sessions`, `waits`, `airings` and `talks` say in which `city`. Minute by minute Athens writes to `crowd`, `afar` and `box`, all others to `towns` (`server/past.ts`), and `about` in `lib/crowd.ts` finds the right one.
- **Addresses:** the game in Athens is `/`, in Thessaloniki `/thessaloniki`. Their city servers are at `/city` and `/city/thessaloniki`, at home on ports 5181 and 5191 (`doorOf` in `src/cities/signs.js`).
- **From one to the other** leads a road sign in the street outside the first page (`src/street/onward.js`: the post and the board; `.signs` in `src/ui/style.css`: the link that lies on it). As long as the menu is there the link is all one sees of the board, so that it can sway; the menu puts it there before the street has loaded (`sketch()`), with a post drawn into the first picture. `/ath` and `/skg` (`app/to`) open the game in one of them, with whatever else the address says; one that is not open yet is the ordinary start page.
- **What passengers say** is `talk.js` of the city: the lines in the page, the instructions for live answers (`lib/talk/ask.ts`) and what is recorded (`own` and `aloud` in `lib/prompts.ts`).
- **Not open yet** means that only an admin gets there: the setting `open` has the cities that everybody may see (`lib/cities.ts`).
- **In /admin** every city has a page of its own, `/admin/city/<id>`: who gets in, drivers, map, licences, queue, its wireless and its numbers minute by minute. The other pages are about the whole game, and where a part of one can be split it has its own switch «Όλες οι πόλεις · Αθήνα · Θεσσαλονίκη», which is in the address (`?city=`). No cookie remembers a city. All cities side by side are on the first page (`lib/towns.ts`), `/admin/players` says how many drove in more than one (`byCity` in `lib/stats.ts`), and a player's card where they have driven. Another city always means a new page, because `#here` is one city for each page. The tools for Claude take `city`.
- **Who may drive there** (`doors` in `lib/doors.ts`, three buttons in `/admin/city`): nobody but the admin; whoever has a pass or a code, for the first hours of a new city; or everybody. In the second one everybody sees the road sign and the page, but the city server has no free licences (`members` in `lib/settings.ts`, `free` in `server/city.ts`), and its door says so, with the buttons to buy a pass. Whoever is at the wheel when their pass ends drives on, as everywhere. When a city closes again those who drive there go on until their shift ends, its address leads to the start page, and it still has no free licences, so that nobody whose page is open gets in: from then on an admin needs a code there too. At home: `CITY_MEMBERS=1`.
- **On the droplet** every city but Athens is `city-<id>-blue` or `city-<id>-green`. `deploy/up.sh` starts those that stand in its line `TOWNS` (their maps have to be in the repository), only on a machine with 7 GB or more, and after Athens has changed over: if one does not start, everything else is online already. Whoever is taken out of that line is stopped with the next release. For each it writes a line for Caddy into `deploy/caddy/more/<id>`. `up.sh back` takes every city back to what it ran before. That starts one again that the release in between had stopped, until the next release: worth knowing if it was stopped to save memory.
- **One more city** also needs its two lines in `deploy/compose.yaml`, its folders in `next.config.ts` and in `@files` of the `Caddyfile`, and its name in `src/cities/signs.js` and `src/cities/all.js`.
- **What a city is made of** is in `src/cities/README.md`.

## Licences and the queue

    menu ─ join ─┬─ licence free ─────────────── explainer ─ driving ─ out ─ menu
                 └─ none free ── waiting room ──────┘

- A licence offered to somebody is held for 45 seconds. The page plays a sound and changes its title. No answer: it goes to the next in line.
- Connection lost: the licence, or the place in the queue, is kept for 60 seconds. A reload costs nothing.
- **Somebody waiting and a driver idle for 3 minutes:** a warning, 30 seconds, then the licence moves on. A hidden tab counts as idle.
- **No limit on a shift.** Whoever is driving drives for as long as they like, however many are waiting. A licence comes free only when its driver stops, goes idle or loses the connection.
- A new version of the city server takes everything over from the old one (see «Zero downtime»). If it crashes instead, everybody comes back with a signed ticket saying what they had, and for the first 20 seconds only those are let in.
- **If it does not answer**, whoever is driving goes on, with the other cabs gone, and the page keeps trying. Whoever wants to start sees «Η πόλη δεν απαντάει, ξαναδοκιμάζουμε…». Nobody starts without a licence, not even then.
- The queue is sorted by time. Only whoever has paid and found no room comes before the others.
- Players with their own keys need a licence as well: it is about room in the city, not money.

**ETA.** For each driver we know how long they have been playing. From the shifts of the last 30 days we know how much longer somebody who has played that long usually goes on. The evening is played out 400 times from there, with those who come in from the queue stopping again as well, and we show the middle 60% as a range:

- fewer than 200 past shifts, or a top more than 2.5 times the bottom: only the place in the queue
- top under 5 or 10 minutes: «σε λιγότερο από 5 λεπτά»
- otherwise «σε 10 με 20 λεπτά», in steps of 5, updated every 15 seconds

It is a pure function, `server/eta.ts`. In simulated evenings it is right 7 to 9 times out of 10, because the range is rounded outwards. What was promised and what happened goes into the table `waits`, and `/admin/city` shows how often it was right.

Every minute the city also notes in the table `crowd` how many drive, with a code and without, and how many wait. `/admin/players` draws it (`lib/crowd.ts`). For the time before that table it goes by the shifts and by `waits`, so there the queue is only those who got in. In `afar` it notes how far from Syntagma each driver is at that minute, a bare number without who it was, for «Πόσο μακριά από το κέντρο» on the same page (`lib/afar.ts`).

## Paying to be in at once

The rules:

- Whoever has a code that is still good can always play, however many wait.
- A code can be bought at any time, for 7 days (€2.90) or for 30 (€4.30). `lib/passes.ts` holds the prices and the hours. A page says which price it shows when somebody pays, so whoever has had it open since before a change pays the old one, for as long as `BEFORE` and `GONE` in that file say. The menu shows one ticket, with the shorter one, and the page behind it has a button for each length. The queue has both buttons. In both places the ticket of the finer one stands under them (`src/ui/finer.js`): in the queue it goes to the payment, in the menu to its own page. On the road the same pages open over the street (`src/game/shop.js`), and nothing opens by itself: whoever drives without a pass sees «Απαντήστε με πάσο, από 2,90 €» where the button to talk would be, for a few seconds after the passenger has brought something up or when they press the talk key (not on their first ride), and a line in small print on the first receipt of a shift. While one of the pages is open the cab stands and the ride waits; whoever pays goes on with the same passenger, who hears them from then on.
- Whoever has driven for two hours, on all their shifts together, and has no pass gets the one for 30 days for €3.50, once (`DEAL` and `DRIVEN` in `lib/passes.ts`, `soon()` in `lib/pay.ts`). A receipt tells them, one time, and from then on it stands wherever a pass is for sale, on the ticket in the menu in place of the week. The server counts the hours and says no to anybody else who asks for that price.
- There is a second, dearer one for 30 days (€6.90, and €5.50 until 26 December 2026), with a better cab: see below. A page says which price it shows for this one too. One that was opened before it cost more says none, and pays the old one until `GONE` (`WAS` in `lib/passes.ts`).
- **The pages that sell say little** (`src/ui/sale.js`): the name, the price, how long, one line, the button. How many answers a pass is good for stands only in `/oroi`, as fair use, so no page may promise that there is no limit.
- Everybody else drives for nothing at any hour, and their passengers only say what was recorded: nothing is transcribed, written or spoken for them.
- 20 play for nothing at the same time. In `/admin/city` that can be anything from 1 to 80. Whoever has a code does not count, bought or given.

Nothing on the page mentions it unless both keys of Stripe are there.

**Whoever pays gets a code**, like `AEHK-3479`, and so does whoever an admin gives one to in `/admin/codes`, for nothing: friends, journalists, presents, tests. All codes are alike for the city. They are in the table `passes`, with their kind, and `lib/codes.ts` makes and reads them. A free one can be good for up to a year, from when it is first typed in, and works without Stripe. «Έχω κωδικό» is in the menu and in the queue.

- **The finer pass:** `src/game/fine.js` holds its name, its price, its hours, what comes with it and the picture on the packet, and nothing else does. It gives what the other one gives, and for its own 30 days a faster cab with golden beads at the mirror and a packet on the dash (`src/cab/fine.js`, which only those who have it load). `passes.fine` says which kind a pass is. At Stripe `metadata.pass` says it, next to `metadata.what`, which is the same for both, and `metadata.hours`, which says for how long: a payment without it is from before one could choose, and is good for 24 hours, or 48 with the finer cab. Bought on top of a plain one the extras begin at once, and last also for what was left of it; a plain one bought on top of it leaves them until its own hours are over. A code that was given waits until the extras are over, and loses nothing. `/admin/city` takes it out of sale (`fine` in `lib/settings.ts`, on when not set) and `/admin/codes` gives it away, also then.
- **More than one pass:** the passes of one player stand one after the other, and `passes.until` says when each is over. Its own hours begin where those of the one before it end (`lib/hours.ts`), so no hour is good twice. A new one goes to the end, but the finer one goes before what somebody was given for nothing. A refund, a code that is taken back and a code that is typed in somewhere else take their own hours along, and what stood behind them begins that much sooner. The code in the menu, that of the last one that was paid for, brings everything to another browser; any other code brings only its own hours. Each pass has answers of its own, and they are used up in the same order. Whatever changes a pass does it inside `alone()`, one after the other for everybody: two payments may arrive in the same second, and a refund before its payment. The city asks the books every three seconds, and at once when something has changed (`books()` in `server/past.ts`): whoever has other hours left drives on with those, and whoever has none, because the pass is good in another browser or the money went back, is out. When the books do not answer, nobody loses anything.
- **Nobody in the queue loses by it.** What counts is who has a code, not the number on the roof: the free ones are those without one. So whoever types in a code while driving leaves a free place to the queue, and whoever's hours end while driving takes one. There is room for 99 with a code (`EXTRA`), and for fewer when there are more than 20 free licences, as there are 119 numbers, because of the machine and of the numbers on the roofs. Beyond that `/pay/start` sells nothing, and they are first in the queue.
- **Uninterrupted:** they are never idle, a lost connection keeps its place for ten minutes, and after that the pass lets them in again at once. Their conversations are their own, up to 3000 answers for all of a pass (`PAYING`; then the pages offer the plain pass again, also before it is over): more than twenty hours of talking without a break. A code that was given has 1500 a day (`GIVEN`). So only a program or a code that is passed around gets there.
- **When nobody can answer them** because our account at ElevenLabs or Anthropic is empty, every pass that is good gets that time on top (`ranDry` in `lib/guard.ts`), and nothing is sold. The web asks every eight minutes or so whether there is something in it again (`lib/dry.ts`), and once the pause is over the city tells the pages of those who drive with a pass.
- **The money is Stripe's business.** With `STRIPE_PUBLISHABLE_KEY` set, Stripe's form stands on a page of ours, over the menu, the queue or the street (`src/ui/till.js`), and what is typed there only Stripe sees. It loads from `js.stripe.com` when somebody presses the price, and not before. Without that key, or if Stripe or the browser refuses, they go to Stripe's own page, and there is a link to it under the form. Apple Pay and Google Pay show in the form only on addresses registered at Stripe (Payment method domains): `www.tarifas.cab` is. Stripe tells `/pay/hook`, signed, and the way back to the game asks Stripe as well, so one of the two may fail. The table `passes` holds which browser has a pass and until when, and nothing about the buyer.
- **Stripe is also the seller** («Sold through Link», its Managed Payments): it charges and pays the VAT, sends the receipt, and may give money back by itself. That costs 3.5% on top of the usual fee. The price has the VAT in it. Stripe accepts no words of ours next to the button there, so what one agrees to is in the description of the product and in `/oroi`. Its page has our name, picture and colours (`LOOKS` in `lib/pay.ts`); if Stripe ever refuses them, it opens without.
- **There are no accounts**, so a pass belongs to a browser. Its code, or the link with it (`/?code=…`), takes it to another one, and it is in one cab at a time. Only a prize (`prize`), whose code many see on a poster or on Instagram, stays with the first who types it in. That player gets another code (`passes.mine`), and with it the prize moves like any other pass.
- **The code also goes out by email** (`lib/mail.ts`), once, to the address they gave Stripe, with `RESEND_API_KEY` set. The pass never waits for it: Resend is asked up to four times within eleven minutes, and `mail:…` among the counts says how it went. We keep no address. The link in it (`/#code=…`) only opens «Έχω κωδικό» with the code in the field. It must not take the pass by itself, as `/?code=…` does: mail filters open links before people do, in a browser of their own, and whoever has just paid would be out of their cab. Leave the counting of clicks off at Resend, which would send the link through a page of theirs.
- Whoever goes to pay from the queue keeps their place for ten minutes.
- Money back is given on Stripe's page. The pass then ends by itself, and one that was bought on top of it begins that much sooner. A free code is taken back in `/admin/codes`, and whoever drives with it loses the licence at once.

## Seeing each other

- **Drawing costs next to nothing.** Other cabs go into the instanced pools that already draw traffic, as taxis, with brake lights, indicators (both at once are the hazard lights, as in the traffic) and the number. The roof light is on when they are free.
- **Smooth movement:** every position comes with the moment it was taken, and they are drawn about 0.1 s in the past: more when the connection is uneven, less when it is not. Without news they roll on for half a second. Height comes from the terrain everybody has.
- **Collisions:** each page pushes its own cab out of the others. Whoever hits stops at the other cab, so the other page would see nothing: it is told about the blow (`bump`), and takes its half. After 3 seconds of contact, in the first 5 seconds after starting, or when the other is idle, cabs pass through each other, so nobody can block a street.
- **One clock and one weather for all**, from the server. A day lasts 20 minutes: ten of light and ten of night. The weather is not that of the real Athens: it is worked out from the city's clock, by two slow waves of 17 and 7 minutes that never meet the same way twice, so every page has the same rain without being told. Over a simulated month it rains 22% of the time, in showers of 2 to 4 minutes with 4 to 17 dry minutes between them, at any hour of the day alike. Choosing the hour and the weather goes from the menu, and a shift that is picked up again (`last.js`) takes the city's.
- **Traffic lights** depend only on the time (`lightState` in `nav.js`), and the time is the city's.
- **Trams** and the trains of line 1 do the same (`src/game/tram.js`, `src/game/train.js`): where each one is follows from the time, so nothing is sent. While a tram crosses a street, its light is red (`closed`), also for the city's cars. These also know from their way where the tracks are (`across`, and `sweep` for the long ones, whose corners leave it in a bend) and when a tram is due there: they cross only if there is room for them behind the tracks and time to get off them, even if the light after them turns red once more.
- **A tram brakes for whoever is on its tracks all the same** (`drive`), as early as it has to: it needs 40 m from full speed. From then on it is late and goes by a clock of its own, which runs a little faster until it has caught up. Only then the city sends something: `trams` in the `cabs` message says how late. A page that does not know this, or has an old city, shows the timetable. One that stands for somebody lets the cars that cross before it go first every half a minute (`lets`), or they would wait for each other. A cab that has not moved for twenty seconds is pushed off the tracks, slowly. Two trams never meet where the tracks are too close together (`narrow`).
- **Starting points:** sixteen, from Καλλιμάρμαρο and Μουσείο Ακρόπολης to Αμπελόκηποι and Πλατεία Αττικής (`server/spawns.ts`). Each has a main road right there (checked against the map). A new driver gets one with another cab within 900 m, but not many, and at least 40 m from the nearest. The shift begins with the map open and the place named. Later the map no longer shows where the driver is.

## The same traffic for everybody

At first every page had its own traffic, and other cabs crashed into cars that only they could see. Now the city drives it.

- **One simulation, two places.** `src/game/flow.js` is the traffic without the drawing, for any number of drivers. The city runs it ten times a second (`server/traffic.ts`). A page runs the same code for itself in the menu, and when the city has not answered for 2.5 seconds: then it takes over the cars it can see and they drive on.
- **Cars exist only near drivers.** Each driver is worth about 190 cars at a busy hour, 90 before midnight and 45 at three in the morning, and drivers who are close share them. None appears or goes where any of the drivers could see it. Where many have waited for longer than one red light, fewer come after them until it moves again.
- **Whoever drives fast needs them ahead** (`ahead` and `rim` in `src/game/flow.js`). Nobody sees a car appear beyond 300 m, so that is where the street in front of a cab gets its cars. At 90 km/h the cab is through a strip of 70 m in three seconds, and before, a few cars came into it by chance: hardly any on an avenue. Now, every 15 m, the strip from 300 to 372 m ahead gets as many as such a street has anywhere else, even when the cars left behind still count. No others are born behind somebody fast.
- **A page hears about the cars within 400 m**, ten bytes for each that has moved: every tenth of a second when it is near, every second of these from 45 m on, every fourth from 120 m on. The city works them out no more often than that either (`CLOSE` and `FARTHER` in `src/game/flow.js`): of 2,950 cars around 51 drivers it is the turn of 1,050 at each step. That is 3 to 8 KB a second. It draws the nearest 36 to 170 of those that can be seen, as many as the computer can take.
- **Whoever runs into a car tells the city**, and it stops for everybody. The city only believes it from less than 14 m away.
- **What drives there** (`flow.kind`): cars, motorcycles, some of them with a box for deliveries, white vans and lorries by day, the refuse lorry at night, now and then the police or a coach. No taxis: every one in town is a player's. City buses go where they fit and can go on for ever (`reach`), trolleys only under their wires, and both use the bus lanes, also those against the traffic. The map knows both for each street (`bus` and `wire` in `tools/build-map.mjs`). Motorcycles ride between the lanes to the front of a queue.
- **Buses and trolleys call at the stops** they come past, for 8 to 20 seconds (`call`, `nears` and `quays` in `src/game/flow.js`). Where the stops are is in `public/map/stops.json`, which the city reads as well, and each lane works out its own places from it: by the kerb only, with both ends of the bus out of junctions, crossings and tracks. A bus in another lane drives past, and so does a coach. They blink right to get in and left to get out, on the wire the same `blink` as for a turn. A second bus stands behind the first, a third drives on. One that has blinked for six seconds and is not let out goes as soon as nobody is beside it. The others wait behind it or go round it, and honking does not help.
- **«Ένα λεπτό μόνο»** (`halting` in `src/game/flow.js`): every two to four minutes somebody ahead of a driver stops at the kerb with the hazard lights on, half in the lane. Never by a junction, a crossing or a bus stop, never beside a bus lane, and never within 250 m of another one. The others go round it. Whoever finds no room to do that honks after twenty seconds. It goes when it hears three honks within eight seconds from less than 25 m behind, no matter whose, and otherwise after 40 to 90 seconds. On the wire, both indicators at once are the hazard lights, and `wheels()` in `server/city.ts` says who is honking. However long the horn is held down, that is one honk.
- **An old page and a new city** get on during a deploy: a kind that a page does not know is a van to it (`src/game/wire.js`).
- **The more there is to do, the thinner the traffic.** When a tick takes more than 78 ms on average, everybody gets fewer cars, a little at a time, down to 45% (`spare` in `server/traffic.ts`). A late tick would be worse. The cabs go out before the tick, so they are never late because of the cars. So that it rarely comes to that, not every car has its turn at every tick (`step` in `src/game/flow.js`): those more than 45 m from every driver at every second one, those more than 120 m away and those that stand behind somebody who stands at every fourth. They then get all the time that has passed.
- **On a machine with four processors or more, several threads drive** (`server/quarters.ts`), as many as there are processors less two, and at most four. Nobody has to switch that on. The city is cut into strips from north to south, and each thread drives the cars of one (`server/quarter.ts`). A car belongs to the strip of the junction that it comes to next, because only one may decide who crosses there. Junctions less than 15 m apart always go together. Once a car is over a junction and drives towards one of another strip, it moves over there, between two ticks. Each thread sees the others' cars near its own as they were at the last tick, and its cars mind them like any others. The borders move, up to 30 m a second, towards whoever has less to do. The first thread has the pages, the cabs and the queue, and tells everybody where the cars are. It reads that from shared memory. Handing over to a new version works between any numbers of threads. Each has its own copy of the map, so a city with two needs about 1.6 GB, twice as much as one that does it all alone. In a cloud container, 107 drivers with all 6,300 cars take 29 ms of the 100 in each of two threads, and 52 ms in one. `CITY_QUARTERS=2 npm run city` tries it anywhere.
- **Nothing is made anew at every tick that can be filled again.** Node now and then clears up its memory, and for that looks at the whole map of Athens, a million and a half small objects: 0.3 s, and on two busy processors up to 0.8, in which all cars stand still for everybody. The lists of who is where (`src/game/squares.js`) stay for that reason. Node would still clear up every minute, however little there is, so `deploy/compose.yaml` tells it to wait until the memory in use is 2.2 times what was left the last time (`--heap-growing-percent=120`). Every thread does that for itself, and with 3.5 times, as it was with one thread, Athens with its two for the traffic went up to 2.8 GB. `get_server` shows the longest standstills and what the city did meanwhile.
- **The scrap collector and the black saloon** are ordinary cars of the city (`src/game/errands.js`), so others see them too.
- **Closed streets** (`src/game/shut.js`): every day a street market, in another street each time, and on two days out of three a march. Which one and when follows from the city's clock, so nothing is sent. From `shut` on nobody drives in and those inside leave, at `set` it is empty and fills with people. Buses whose way goes through turn off before it, their stops in there are left out, and side streets that lead nowhere else are closed as well (`detour` in `flow.js`). Rides, new passengers and starting points keep away from it, and the map shows it with the reason. The streets are real ones and none has tram tracks in it.
- **Alcohol checks** (`src/game/check.js`): from 20:00 to 05:00 the police stand at seven of 25 places in the centre, at other ones every three hours. Which ones follows from the city's clock, so nothing is sent here either. The cars queue at the line and are let go one by one (`before` and `pass` in `flow.js`), faster when many wait. They wait behind a cab as well, unless it has not moved for 25 seconds, and buses are waved through. What the police say and do at a cab is drawn by its own page (`src/street/check.js`). There is no fine and nothing to press: whoever stops is let go within a few seconds, and whoever drives on hears a whistle.
- **Pedestrians and passengers stay with each page.** But a page tells the city who is on a crossing, and cars stop for them. So another driver may see a car stop at an empty crossing.

Measured between two browsers on one computer: the same cars at both, within 5 cm of each other 99% of the time while the computer keeps up, and back together a few tenths of a second after it stutters. With 20 drivers far apart there are up to 2,400 cars, and they need about a quarter of one processor: 15 to 20 ms for a tick, and up to 48 ms for the slowest in a hundred. With 40, half of them within 1.5 km of Syntagma, there are 3,600 cars, and it is about 40%, 30 to 38 ms and 55 to 80 ms.

## The radio

In Greek it is **ο ασύρματος**. «Ραδιόφωνο» is already the one with the music.

- **Off by default. While off, nothing mentions it:** not the explainer, the help, the keys, or the privacy page. Its code, texts and looks are one separate file (`src/game/wireless.js`) that is not even downloaded. `CITY_RADIO=1 npm run city` has it on at home.
- Hold `C`, or a button on a phone; `X` closes and opens it. **One speaks at a time**, for at most 15 seconds, like a real one. The server gives out the channel.
- **Sound goes over the same WebSocket.** The microphone code already delivers 16 kHz in pieces of 100 ms. `src/game/adpcm.js` brings it down to 8 kHz and 4 bits (ADPCM): 4 KB a second for each listener, the same in every browser, and it sounds like a cab radio. No WebRTC, no extra server. Delay about half a second. On an uneven line, the speaker's or the listener's, it grows to at most 1.3, so that nobody breaks up in the middle of a word (`Queue` in `src/game/adpcm.js`). The notes of a shift say how each one got through: `air` and `rough` in `lib/log.ts`.
- **An iPhone with its silent switch on** plays nothing that a page makes itself, and says nothing about it. As long as the wireless or the car's radio is on we ask for the kind of sound that it does play (`src/game/aloud.js`). No microphone can be had meanwhile, so that is taken back before one is asked for.
- While somebody transmits, the game's own voices are silent, as they already are when talking to a passenger.
- **From the menu one can listen too** (`Ear` in `src/game/wireless.js`): a button, only there while the radio is on. It cannot speak, needs no microphone and takes no place in the queue: `listen` instead of `join`, at most 500 at a time (`EARS` in `server/index.ts`). Who then starts playing goes on listening in the queue. The page before the first shift and the privacy page say so. An admin hears it in the same way, on every page of `/admin` (`app/admin/(in)/listen.tsx`), and goes on hearing it where the browser loads the next page anew, as it does after every release: who speaks, with a link to that driver on `/admin/city`, where they can be taken off the air.
- **An admin can speak to all of them** (`src/game/desk.js`): on every page of `/admin`, for as long as the button «Κρατήστε και μιλήστε» or `C` is held (not while they type), up to a minute at a time (`base` in `server/city.ts`). It goes out over the line on which they listen, and needs no licence. Where the number of a cab would be, drivers read «Κέντρο» (`BASE` in `src/game/wire.js`; pages from before this show it as well). It goes before everybody: whoever is speaking is cut off, and until it ends the others hear that somebody speaks. Nobody can mute it, only close the radio. What an admin says is not checked and not written down. The city believes a stamp that the web has signed a few seconds ago (`/admin/voice`), and the page asks for a new one at every press. It says how many hear them: drivers and the queue with the radio on, and those who listen from the menu.
- **«12 ακούν»: the button says how many others would hear them**, because «Ακούει κανείς;» is what drivers kept asking (`count` in `server/city.ts`). Everybody who listens counts: who drives, who is in the queue, and who has it open on the menu. Not counted: who has it off, who has muted this driver, and who has not touched anything for 3 minutes. Whoever has never opened the wireless sees the number too, behind «κλειστός»: until 25 Dec 2026 the button did not say that it was off, and people wondered why they heard nothing. The city says it once a second at most and only when it has changed, inside `set`: a page from before would take a word that it does not know for somebody who comes on, and make a noise each time.
- **Three ways to be rid of it:** choose «Χωρίς ασύρματο» before starting, switch it off at any time (the server then stops sending), or mute one driver. «Σίγαση» asks once more before it does: it comes up while others speak, and on 24 and 25 Dec 2026 many pressed it by accident.
- **No sound is ever kept.** Nor are the words, unless an admin has them checked (below). If ten who are there at the same time mute the same one (`ENOUGH` in `server/city.ts`), that one is off the air for 10 minutes without anybody having to watch, and reads why. It was three until 25 Dec 2026, and drivers kept losing it to mutes that nobody had meant. An admin can take somebody off the air for a day, a week or for good (`quiet` in `lib/settings.ts`), or switch the whole thing off, which works at once.
- **AI can check what is said** (`moderate` in `lib/settings.ts`, off by default, the switch is in `/admin/wireless`). It is not about swear words: only attacks on another player, hatred and extreme obscenity are a strike, and since 25 Dec 2026 calling somebody out to meet and fight, and asking for or giving out contacts: a telephone number, a home address, a personal account. Meeting inside the game is none, nor is the game's own page or a public stream. When somebody lets go of the key the city hands their words to `lib/moderate.ts`:
  0. What the others hear is thin on purpose, and too thin to be written down well. So while the check is on, the speaker's page also sends a finer copy (16 kHz, 8 KB a second, one speaker at a time). The server keeps it until they let go and gives it to nobody else. A page from before the change, or one whose line is too slow for both, sends only the thin one, and then that is used.
  1. ElevenLabs writes them down (`scribe_v3`, $0.25 an hour), told that it is Greek, and with a list of what drivers often say (`OFTEN` in `lib/talk/referee.ts`), or a word or two in bad sound comes out as English. How well it does can be measured: `try_hearing` sends a recording of made-up lines the same way (`lib/hearing.ts`).
  2. Jev says how likely each of the four is. Below 0.15 that is the end of it, and nearly everything is.
  3. Otherwise Claude Haiku says whether it could be a strike, in doubt against the driver, with what others said just before (`SIEVE`). It only finds what somebody better should look at, and costs a fortieth. From 0.4 of Jev's on (`SURE`) nobody asks it: the worst is what has to end first.
  4. If so the words are written down a second time, without the list, and the large Claude decides on both (`appeal`): a misheard word is no reason to cut anybody off. It has the last word because Haiku alone took teasing for an attack in about one strike out of three, and now and then let a threat pass. That costs about a cent each time. Its reason is for the admin.
  5. Every strike takes them off the air at once, in the middle of a word if they are speaking again: for 5 minutes, for the second one within 7 days for an hour, and for a day for each one after that. They still hear it. Until 25 Dec 2026 only the third one did, and a quarrel with threats and racist insults went on for thirteen minutes. A sign covers most of the driver's screen until they put it away: for how long, for what, and for how long the next time. Their cab stands at once and stays where it is meanwhile, so nobody crashes because of it. What they said before they were cut off brings no second strike. All these numbers are at the top of `lib/moderate.ts`, and what the two are asked is in `lib/talk/referee.ts`.

  It goes on behind the conversation, some seconds later: nothing that is said is ever held back. The lines of different drivers are judged at the same time, those of one driver in their order. Three strikes or more within ten minutes, whoever got them, are a quarrel, and `get_city` tells Claude about the last one (`quarrel` in `lib/moderate.ts`). If one of them does not answer, nobody gets a strike, and the transcript says why.
- **The transcript is deleted after 48 hours** (`talks`), whether the check is on or not. Of a strike only who, when and what kind stay, until it no longer counts. After that only how many there were on a day stays, among the counts in `usage` (`lib/strikes.ts`), for the charts on the first page of `/admin` and for `get_stats`. It is in no copy of the database, in no export and in no log. Only a funny line may be published, without a name: `/aporrito` says so. An admin reads it in `/admin/wireless`, a line each: looks for words (accents and capitals do not matter, `lib/find.ts`), goes to a time, or opens what was said before and after a line or a strike. They take a strike back, or let somebody speak again. Claude does the same with `read_wireless`, `search_wireless`, `forgive_strike` and `silence_driver`, and tries out made-up lines with `try_moderation` and `try_hearing`.
- **Who talks like a cabbie is thanked** (`lib/thanks.ts`, `thanks` in `lib/settings.ts`): about work, traffic, the weather, a customer, where they are. In the same call as the four questions above Jev is asked how much it sounds like a cabbie and whether it is about the game (`ROLE` and `GAME` in `lib/talk/referee.ts`). The score is the mean of the first and of one minus the second, and from 0.65 on (`ENOUGH`) the driver sees a shining message and gets half a star on the worst of their last 30 rides. No money, and no rank. At most once in 15 minutes and three times a day of Athens. Whoever asks how the game works, even in the words of the job («how do I drop her off?»), talks about something else, meets others for a race or only says hello hears nothing of it: it is a reward and never a punishment. A strike is not thanked.
  - It needs the check to be on, because without it nothing is written down.
  - In `/admin/wireless` every line has its score, and those in role what came of it: thanked, too soon, or enough for today. An admin can mark a line as wrong, both ways. The counts by day stay for good, without a word or a name (`thanks:…` in `usage`); the rest goes with the lines after 48 hours. Claude does the same with `read_wireless`, `search_wireless`, `mark_thanks` and `change_settings`.
  - The word to the page travels inside `set`, like the number of listeners and for the same reason.
- **Where drivers read it:** while it is on, on the privacy page and in the terms (`/aporrito`, `/oroi`), both linked from the menu. The game itself does not mention it until somebody gets a strike. So the page before the first word must not say that nothing is recorded.

## Adverts on the car's radio

The one with the music. An admin uploads a recording in `/admin/radio`, says how often it plays and switches it on, or plays it at once by hand.

- **Everybody hears the same one at the same moment.** The page says when its radio is on (`dial`); one turned down to nothing is off, so nothing is played to it or counted. `server/adverts.ts` picks the advert and tells those pages 6 seconds before its first word, so that they can fetch it. Who turns the radio on in the middle hears the rest.
- **The page does the rest** (`src/game/onair.js`): the station goes down within a second, the advert plays, and the station comes back.
- **Between two that the clock starts are at least 3 minutes,** and nothing starts before some radio has been on for 20 seconds. If nobody listens nothing goes out, and nothing is counted.
- **Counted as heard** is what a page has played from the first word to the last, with nobody talking over it for more than a fifth of the time. `airings` has every time one went out, `hearings` who heard it whole. A new city server reads from there when each was last on.

## The black screen

Whoever plays for nothing and does not have to wait sees it only for as long as their street loads: «Πάμε στο ταξί σας…». One press leads from the menu to the street. There used to be two pages to read on the way, and about one in ten new players left there.

There is a page to read, with the licence and a button, for whoever comes out of the queue, and for whoever has a pass, the first time: it has their code and a look at the microphone.

The wireless has a page of its own. Nobody is on the air without having read it. A button next to the steering opens it, once the first passenger has paid:

> **ΣΤΟΝ ΑΕΡΑ**
>
> **Στον ασύρματο σας ακούνε αληθινοί άνθρωποι.**
>
> Όσο κρατάτε το C, **η φωνή σας μεταδίδεται ζωντανά** σε όλους τους οδηγούς της πόλης, σε όσους περιμένουν στην ουρά και σε όποιον τον ανοίξει από την αρχική σελίδα.
>
> Μη δίνετε και μη ζητάτε τηλέφωνα, διευθύνσεις ή Instagram. Δεν ξέρουμε ποιος ακούει.
>
> Όποιον δεν θέλετε να ακούτε τον βάζετε σε σίγαση. Τον ασύρματο τον κλείνετε εντελώς όποτε θέλετε, με το X.
>
> [ Με ασύρματο ]  [ Χωρίς ασύρματο ]

The answer is kept in the browser until the radio is switched on anew.

The waiting room is the same screen with the place, the ETA and a live map of the cabs. The radio can be listened to there, off until pressed. The 3D picture is not drawn behind it, to spare batteries, but it finishes loading.

## Admin

A page for each city: licences (1 to 80; fewer than are driving throws nobody out), how many drive and wait, and who is driving, with how many rides each has brought to their end (`done` in `lib/stats.ts`) and a button that takes the licence away. The web asks the city for that with signed requests (`lib/city.ts`), which do not get in from outside. The same way «Ραδιόφωνο» asks how many radios are on, and has an advert played at once. With the radio come its switch, off by default, and «Ασύρματος», a page with the switch of the check, the strikes, who may not speak and the transcript; with the ETA, how good it was.

**It answers a press at once.** `loading.tsx` stands where the page will be from the press on, a line at the top moves where only the days or a filter change (`going.tsx`), a link of the rail fetches its page as soon as the mouse rests on it (`nav.tsx`), and a page stays good for 30 seconds in the browser (`staleTimes` in `next.config.ts`). The sums over many days are worked out once a minute at most (`kept.ts`); the tools for Claude always ask anew.

**A player is the same wherever they stand in the panel** (`app/admin/(in)/player.tsx`): a number plate, or «Ο παίκτης», in the transcript, among the strikes, at a story or at a code. A press opens a card at the side with what we know of them (`lib/player.ts`) and what can be done: take the radio from them, keep them out of the city, each for a day, a week or for good, or take the licence that they have now. The card stays open from page to page, and each of these can be taken back in the same place. A new page that shows players uses `Who` and `Acts` from there.

**Who is kept out** stands in the setting `banned` with the time when it ends, and the city server does the rest: they are out at once, also with a pass, they cannot come in again before that, and they cannot pay either (`barred` in `server/city.ts`). The page tells them until when, and to write to us if it was a mistake. A player is a browser (the cookie `tarifas`): whoever deletes it, or takes another browser, is somebody new. What such a person had paid for does not come along: as long as somebody is kept out, the code of their pass is good for nobody (`claim` in `lib/pay.ts`).

**Addresses** (`lib/bans.ts`): the city writes down from which IP address each player came, when they join, also when it turns them away. The table `addresses` keeps them for 30 days, and those of whoever is kept out until that ends. The card of a player shows them, with who else came from there; `get_player` only says who, and nothing else gets to see them. They are in no copy of the database, and not in the log.

**Whoever is kept out takes their addresses along** (`shut` in `lib/bans.ts`): for 30 days after they were last there, nobody new gets into the city from it. The page says that it is because of somebody else, and where to write (`near` in `src/ui/door.js`). It would hit people who did nothing, for a family shares an address and so does a mobile network. So these get in all the same: whoever has ever brought a ride to its end, whoever has a pass, bought or given (which is also what to send to somebody who writes to us), whoever is in the city already, and everybody if five others with a finished ride came from there. The city asks for the list each time it looks at the settings. If the database does not answer, it lets people in. `get_stats` counts how many tries were refused.

Above all that the map: the paper one of the game (`src/ui/overview.js`) with every cab, its number, which way it drives, how fast and whether it has a passenger, and with the markets, the marches and the trams. Only the cabs are asked for, every two seconds while somebody looks (`/admin/cabs`): the city has them at hand, and the rest follows from its clock. Whoever points at a cab with a passenger sees where they got in and where they want to go (`ride` in `server/city.ts`): the page says it once for each, and only the panel gets to hear it. Beside the map is the list of everybody who drives. Whoever has been at the wheel the longest stands first. The search over the list takes the number of a taxi: typing one anywhere on the page goes there, the cab stands out on the map at once, and Enter picks it. Whoever is picked, on the map, in the list or by a link to `/admin/city#taxi-12`, is large and blue on the map while all others fade, and their line in the list opens with what one can do about them. The map keeps them in sight as they drive, until somebody drags it away. A driver whom the page does not know yet makes it ask the server who that is; otherwise it only does so every 15 seconds. A click where there is nothing lets an admin start a shift there, in another tab (`src/game/sent.js`). The place goes through the browser's storage and not in a link, which would soon be everybody's. For the city it is a driver like any other, with a licence or a code.

Whether the drivers talk to each other is on the first page (`talk` in `lib/events.ts`): how many different ones spoke, by day and by hour, how many of them on more than one day, and how many minutes had two or more in them. Nobody writes down what they say.

One new table, `settings (key, value)`. A change reaches the city server at once through Postgres `LISTEN`.

## Off Vercel

On 23 December 2026 `www.tarifas.cab` and `tarifas.cab` moved to the droplet. Vercel keeps only the DNS, with two A records. It deploys nothing that is pushed any more (`git.deploymentEnabled` in `vercel.json`), so its last copy of the game stays as it was on the 22nd.

- **The address stays www.tarifas.cab.** Money, stars and rank live in the browser, tied to the exact address, so nobody lost any. The bare name leads to www, except for the files of the game: a page whose line has gone silent gets them there, never over HTTP/3 (`WAYS` in `src/files.js`). `new.tarifas.cab` is out of use.
- **Not moved yet: the database at Neon,** with the shifts and stories of the first days, the friends' links and the questions as they were edited there. The droplet began with its own. `SESSION_SECRET` is another one too, so a player's old cookie is not known here.
- **Going back** means deleting the two A records: Vercel then answers again, with the game of the 22nd. What was played on the droplet in between would be missing there.
- **Still to do:** `tarifas-theta.vercel.app` still runs the old game.
- **Deploying** is "push": every minute the droplet asks GitHub for the newest commit of the branch in `/srv/branch`, which is `main`, and puts it online (`deploy/first-boot.sh`). It reads the repository with a key of its own that cannot write. Nobody outside holds a key to the server.

## Zero downtime

Web and city have two places each, blue and green (`deploy/compose.yaml`). `deploy/up.sh` starts the new version in the place that is free, next to the one that is online, and sends people there once it is healthy. Docker asks for that every 5 seconds until the answer is yes and once a minute from then on: each question starts a Node of its own. A version that does not build, does not migrate or never gets healthy is not seen by anybody: `journalctl -u follow` says what was wrong, and the old one goes on.

- **What is starting comes last.** Until people are sent to it, a new version has a twentieth of the city's share of the processors and an eighth of the web's (`cpu_shares` in `deploy/compose.yaml`). A city reads its map for about 20 seconds. With a large share it left the web that was online so little that map files failed.
- **Who is online stands in one line,** `/srv/game/deploy/caddy/now`: `import online <web> <the web before> <city>`. Caddy reads it as part of its configuration, and reading that again cuts nobody off.
- **The old web stays for an hour.** A page that was opened before the change still asks for its own code and its own map. The new web does not have them, says 404, and Caddy asks the old one.
- **The buttons of an open page of `/admin` go on working.** What they send goes to the new web, which has to know them by the same names. Next makes those names with a key that is otherwise new for each build, so `deploy/Dockerfile` always gives it the same one, and `tools/keys.mjs` then puts others in its place. After it has worked, the page loads itself anew. A button whose action was moved to another file, renamed or taken out says that there is a new version.
- **Some of its files stay for a day.** On a busy evening the second version comes long before the hour is over, and takes the place of the old web. So `keep` in `deploy/up.sh` puts aside what an open page asks for late: the pieces of the map (`public/pieces`) and the code that comes when it is needed, like the page for paying. The names of these files say what is in them, so what did not change is there once: about 15 MB when all of the map changes, and next to nothing otherwise. They are in `/srv/game/deploy/caddy/kept`, and with less than 10 GB free nothing is kept.
- **The city is touched only when its files or `/srv/env` changed.** There is never more than one that hands out licences. The new one gets a copy first, to know the streets and to see whether everything fits. Then it asks for the real thing: from that moment the old one does nothing any more and tells every page to call again, and the new one goes on from there, with who drives, the queue in its order, and every car where it was. Lights follow from the time alone, and so does a tram that is not late. For four seconds nothing is handed out, so that the quickest page does not get what belongs to the first in line. Who only listens to the radio, from the menu, is called over as well. Who is speaking on it at that moment has to press again. The other cars stand until four in five of those who drive are back, or for two seconds: to work out where they drive, in a city that has only just started, would hold up everybody's call. Nobody hears from the city for about half a second then, and the page says nothing of it. `get_city` tells how long it was the last time (`last_new_version`).
- **If the two do not understand each other** (`HAND` in `server/index.ts`, a field that is missing, a crash) people come back with their tickets, as after a restart, and the cars are new ones. A car whose street has changed on the map stays behind.

**The database changes while the old version is online,** and `up.sh back` leads to that version as well. So a migration may only add: a table, an index, a column that may be empty or has a default. What is no longer needed goes one deploy after the last version that used it, in a migration with the line `-- unused since: <commit>`. To rename something: add the new one, write both, read the new one, and drop the old one a deploy later. `npm test` looks out for it (`lib/migrations.test.ts`). A migration that has to wait for a table for more than five seconds gives up, and so does the deploy.

On the droplet, as root:

- `/srv/game/deploy/up.sh back` returns to the version before, in seconds and without building. The other cities go along, each to what it ran with that version. Once more, and it is forward again. The next push goes online as usual, so put the mistake right there too. The database stays as it is.
- `rm /srv/tried && systemctl start follow` tries the newest commit once more: after a failure, or when `/srv/env` changed.
- `systemctl stop follow; rm -f /srv/game/.git/*.lock; systemctl start follow` if no new version comes at all. It happened on 26 December 2026, after the droplet was switched off to make it larger. Since then `follow` removes such locks by itself (`deploy/follow.conf`).
- `/srv/game/deploy/up.sh tidy` stops the old web before its hour is over.

`npm run watch -- --url https://www.tarifas.cab --drivers 0 --waiting 0 --secs 600` shows what visitors notice meanwhile: it asks for the page and its files all the time. Without the two zeros it also holds the lines of 20 people who drive and 8 who wait. That is for a copy on another machine: on the real site it would take everybody's licences.

**A rush of new visitors** costs more than those who drive: 50 drivers take a quarter of one processor, and every first visit from a phone 9 MB. The map is therefore compressed once, when the site is built (`tools/pack.mjs`), and not again for every visitor. That took a visit from 0.6 to 0.15 seconds of a processor, and with the pieces of the city and smaller photographs (`tools/photo-small.py`) from 13 to 9 MB. Since the streets, the famous buildings and the houses far away come in pieces as well (`tools/pieces.mjs`), only as somebody drives near, it is 7 MB.

**What can still interrupt somebody:** a new version of Caddy or Postgres, and a new `SITE_HOST`, restart those two. A crash is a crash: the city comes back within seconds, by tickets. A page that was opened two versions ago gets the big pieces of the city (`public/map/c`) as they are today, and after a day it no longer finds its code. And should the droplet have to build a version itself (see «Tests»), that takes both processors for a while. What is online goes before it (`--cpu-shares` in `deploy/up.sh`), but some pages then load slower, or stand still. Whoever connects in the very few milliseconds in which Caddy reads its configuration again may have to try twice.

## Tests

`.github/workflows/tests.yml` runs all of `npm test`, `npm run names` (does `src/`, whose types nobody checks, use a name that does not exist?) and a full build for every pull request, and once more for what came out of the merge. It takes about two minutes, and `passed` sums it up. The droplet waits for it (`tested` in `deploy/up.sh`): one whose tests failed does not go online, and the version before goes on. If GitHub does not say anything for ten minutes it goes online without.

- **Building** takes both processors of the droplet for some minutes, and whoever was loading the game then often waited. So GitHub does it, in the same file (`image`), and the droplet fetches what has changed: mostly 20 MB. Whatever is in the image is public, like the repository, so the droplet first replaces the keys that `next build` made (`tools/keys.mjs`). If it does not come within some six minutes, the droplet builds it itself, as it did before. But if by then a newer commit is tested and has its image, the droplet leaves the one that is stuck and takes that one (`overtaken` in `deploy/up.sh`). At GitHub, fetching the code and building the image each have a time limit and a second try. On the disk stay the version that is online, the one before, and nothing of the others.
- The next commit goes online as usual, so repair it there. When the commit was not to blame, run its failed tests again on GitHub: the droplet asks every few minutes, and puts it online once they have passed.
- Now and then Node itself dies on WebAssembly («Fatal error in», [nodejs/node#67556](https://github.com/nodejs/node/issues/67556)), and so do the tests that have a database. Then everything runs once more by itself. A test that fails gets no second chance.
- `UNTESTED=1 /srv/game/deploy/up.sh` puts a version online that fails them.
- The repository and its logs are public: no secrets there, and nothing from the real database.

## Copies of the database

Every night from 5:20 on `deploy/backup.sh` sends a copy to a bucket at DigitalOcean Spaces, in another city than the droplet. It then fetches it back, puts it into an empty Postgres and counts the rows of every table: only then it counts. One that failed is tried again every hour. The last 30 stay. `get_server` says when the last good one was, and both it and `get_city` speak up when that is more than 36 hours ago.

- **Without** the diary of every visit (`logs`), the recordings of the passengers (`spoken`, which are made again by themselves, for some credits at ElevenLabs), `box`, and what drivers said on the radio (`talks`), which is deleted after 48 hours. What is left is a few MB.
- **The key to the bucket** is in `/srv/backup/env`, which only `backup.sh` reads. Web and city know nothing of it.
- **Back to an earlier day:** `/srv/game/deploy/backup.sh restore 2026-12-25`, or without a day for the last one. It fetches the copy, puts it next to the database, stops web and city for a few seconds and changes one for the other. What was there before is then `tarifas_before`.
- **If the droplet is gone:** a new one with `deploy/first-boot.sh` as its user data, its key for reading the repository at GitHub, `/srv/env` and `/srv/backup/env` as they were, and the A records to the new address. Once the game is online: `backup.sh restore`. `/srv/env` is in none of the copies, because it has all the passwords. Keep it in a safe place: with another `SESSION_SECRET` nobody's cookie is known any more, and whoever has a pass has to type in the code again.

Tried on 24 December 2026 with a pretend bucket and a database of 1,200 players: a copy from before the last migration came back whole, and the migration ran on top of it. So did a wrong key, a copy that lacks rows and a day that does not exist: each says so, and changes nothing.

## Order of work

`main` and the droplet's branch are the same since the switch.

1. **The old address** sends people on. Goes to `main` at once.
2. **City server and robots. Done.** `npm run city`, and `npm run robots -- --n 120`: pretend drivers who follow the roads, so that one person can test a full city. With 20 driving and 100 waiting, a restart lost nobody and moved nobody back in the queue; the server used 4% of one processor and 90 MB. Without a `DATABASE_URL` the city runs with 20 licences and no radio.
3. **The droplet**, with `new.tarifas.cab`. Early, because nothing can go online without it. `deploy/` is ready and was tried in full on another machine: a new page leaves the city alone, and restarting the city lost none of 40 robots. Since then neither of them stops for a new version. *Done when today's game runs there with voice.*
4. **Seeing each other. Done.** Shared clock, starting points, cabs in the traffic pools, collisions, the paper map. Between two real browsers on one computer the other cab is drawn 0.1 s late and within 5 cm of an even movement 95% of the time. When the city is restarted a shift goes on without the others, and has them back after a few seconds.
   - *Not tried yet:* real phones, a slow mobile connection, two cars that ram each other at speed.
5. **Licences, queue, black screen, admin tab. Done.** *Done when the 21st player waits, gets in, and an idle one is replaced.*
6. **The switch** to the droplet. Everything above has to be right first; what follows does not.
7. **ETA. Done**, but silent until there are 200 past shifts: until then people see their place in the queue. *Done when it is right 6 times out of 10 in the simulation, with shifts drawn from our own data.*
8. **The radio. Done**, and off. With it off, a search of everything the browser receives finds its name nowhere. Not tried yet: real microphones, phones, and more than two people.

9. **The same traffic for everybody. Done.** Not tried yet: a slow mobile connection, and more than two real pages at once.

**Not now:** shared pedestrians, notifications when it is your turn, nicknames and a leaderboard.

## What could go wrong

- **There is no way back to playing alone.** If multiplayer has a bad evening, so has the game. That is why robots fill the city before people do.
- **An empty city is sadder than no city.** With 3 players nobody meets. The menu keeps quiet about the others below 3, as now, and new drivers start near somebody.
- **A full evening can mean a long wait.** With no limit on shifts, 20 people who play for an hour hold the city for an hour. The ETA says so honestly. If it happens often, raise the licences.
- **Money.** 20 cabs at one answer a minute use up the 5000 answers of the day in four hours, and 50 in less than two. Look at the real rate after the first evening and set the licences by it.
- **Strangers talking live**, some of them children. That is why the radio is off, unrecorded and easy to leave, and why AI can check it. The privacy page has its part about it, shown only while it is on.
- **We look after the server now.** Updates install themselves, and something outside checks every minute that the game answers. How full memory and disk are, and how busy the processors, the city server notes every minute: `get_server`, one of the tools for Claude, tells it, and says so when something runs short. It also notes how it copes itself: its memory, how much of the time it is at work, and the longest moment in which the other cars stood still. The same goes for the credits at ElevenLabs, which it asks for every quarter of an hour (`lib/credits.ts`): with none left nobody gets an answer and nothing can be bought. When the city stands still for longer than half a second it also notes what it did meanwhile (`pulse` in `lib/box.ts`): whether it had a processor, waited for one, or cleared up its memory. How much of the time our processors worked for other customers of the same host shows in none of those numbers, only in `with_other_machines_percent`. Whether the city has more to do or the machine has become slower, three more numbers of each minute tell: how many other cars there were, how long a step with them took, and how long one and the same small piece of work took (`stroll` in `lib/box.ts`). When the processors are busy the city goes first (`cpu-shares` in `deploy/up.sh`).
