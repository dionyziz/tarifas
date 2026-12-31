import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { shared } from '@/app/shared';
import { newest } from '@/lib/releases';
import { MAIL } from '@/lib/site';
import { INSTAGRAM, PAGE } from '@/src/game/follow.js';
import cabs from '../(text)/odigos/cabs.avif';
import { LOGOS } from './logos';
import { CALL, FAULTS, rank, system } from './rank';

export const metadata: Metadata = shared('Η εφαρμογή του Ταρίφα, δοκιμαστικά', 'Ο Ταρίφας σε εφαρμογή, πρώτα για Mac. Είναι δοκιμαστική και ζητάμε τη γνώμη των έμπειρων ταρίφων.', '/app');
export const viewport: Viewport = { themeColor: '#f2b008' };

/** lit: there is something to download, so the sign on the roof is on, as on a cab that is free. */
const Cab = ({ lit }: { lit: boolean }) => (
  <svg viewBox="0 0 200 84" aria-hidden="true">
    <path className={lit ? 'lit' : undefined} d="M82 18 85 6h26l3 12Z" fill={lit ? '#fffdf4' : '#8b8573'} />
    <text x="98" y="15.5" fontSize="8" textAnchor="middle" fill="#1b1a17">ΤΑΞΙ</text>
    <path d="M8 62c-3-14 0-22 12-24l34-5c10-10 20-16 34-16h24c18 0 30 7 42 19l28 5c10 2 13 10 12 21Z" fill="#f2b008" />
    <path d="M65 34c7-6 14-10 24-10h5v12H63ZM100 24h12c12 0 21 4 30 12h-42Z" fill="#26323f" />
    <path d="M97 24v37M8 52h186" stroke="#c98f00" strokeWidth="1.5" fill="none" />
    <path d="M187 44h7v7h-7ZM6 45h6v7H6Z" fill={lit ? '#fffdf4' : '#e6d9a8'} />
    <g fill="#100f0d"><circle cx="46" cy="62" r="15" /><circle cx="154" cy="62" r="15" /></g>
    <g fill="#a8a392"><circle cx="46" cy="62" r="7" /><circle cx="154" cy="62" r="7" /></g>
  </svg>
);

/** What the first opening asks on the systems other than the Mac. */
const FIRST: Partial<Record<string, ReactNode>> = {
  windows: <>
    <p>Δεν έχει ψηφιακή υπογραφή, γι’ αυτό τα Windows προειδοποιούν. Αυτά γίνονται μία φορά, μετά ανοίγει κανονικά.</p>
    <ol>
      <li>Αν ο browser πει ότι το αρχείο δεν κατεβαίνει συχνά, διαλέξτε να το κρατήσετε.</li>
      <li>Ανοίξτε το αρχείο που κατέβηκε. Αν βγει μπλε παράθυρο με προειδοποίηση, πατήστε «Περισσότερες πληροφορίες» και μετά «Εκτέλεση οπωσδήποτε».</li>
      <li>Μόλις τελειώσει η εγκατάσταση, ανοίγει. Μετά τη βρίσκετε στην επιφάνεια εργασίας.</li>
    </ol>
    <p>Αν τα Windows 11 δεν την αφήνουν καθόλου, παίξτε <a href="/">στον browser</a>. Μην κλείσετε καμία προστασία για εμάς.</p>
  </>,
  linux: <>
    <p>Στη σελίδα που ανοίγει είναι δύο αρχεία. Χρειάζεστε το ένα.</p>
    <ol>
      <li><b>Σε Ubuntu, Mint και Debian</b> κατεβάστε το αρχείο .deb και ανοίξτε το με την εφαρμογή που εγκαθιστά προγράμματα. Από τερματικό: <code>sudo apt install ./tarifas_amd64.deb</code></li>
      <li><b>Σε Fedora, Arch και τις υπόλοιπες</b> κατεβάστε το AppImage. Με δεξί κλικ, στις «Ιδιότητες», επιτρέψτε την εκτέλεση και ανοίξτε το. Αν δεν ανοίγει, ίσως λείπει το πακέτο <code>fuse3</code>.</li>
    </ol>
  </>,
};

export default async function Page() {
  await connection(); // an admin changes the versions while this runs
  const agent = (await headers()).get('user-agent'), all = rank(await newest()), here = all.find((s) => s.id === system(agent)), out = all.filter((s) => s.file);
  const [first] = all, its = here || first, waits = !!out.length && !its.file; // waits: something is out, but not what they could open here
  const phone = here?.id === 'android' || here?.id === 'ios';
  return (
    <main>
      <header>
        <div>
          <a className="name" href="/">Ταρίφας</a>
          <h1>Ο Ταρίφας {out.length ? 'έγινε' : 'γίνεται'} εφαρμογή{out.length === 1 && ` για ${out[0].name}`}</h1>
          {waits && <p><b>Για {its.name} δεν έχει βγει ακόμα.</b> Ως τότε παίζετε στον browser, χωρίς να κατεβάσετε τίποτα.</p>}
          {!waits && <p>{out.length ? 'Είναι δοκιμαστική έκδοση, οπότε θα βρείτε βλάβες. Αν έχετε κάνει κάμποσες κούρσες, δοκιμάστε την και πείτε μας τι φταίει.' : 'Θα βγει πρώτα δοκιμαστικά, με τις βλάβες της. Αν έχετε κάνει κάμποσες κούρσες, θέλουμε να τη δοκιμάσετε και να μας πείτε τι φταίει.'}</p>}
          {waits ? <a className="go" href="/">Παίξτε στον browser</a> : its.file ? <a className="go" href={its.file}>Κατεβάστε την για {its.name}</a> : <a className="go" href={CALL}>Ειδοποιήστε με όταν βγει για Mac</a>}
          {!waits && <p className="needs">{its.version && `Έκδοση ${its.version}. `}{(its.file ? its : first).needs}{its.unchecked && <> <a href="#opens">Δείτε πώς ανοίγει την πρώτη φορά.</a></>}</p>}
        </div>
        <figure><i /><i /><i /><img src={cabs.src} width={cabs.width} height={cabs.height} alt="Ο Ταρίφας σε παράθυρο: μέσα από το ταξί, με τρία κίτρινα ταξί μπροστά" /></figure>
      </header>

      <section className="rank" aria-label="Για ποια συστήματα">
        <ol>
          {all.map(({ id, name, says, file, version }) => (
            <li key={id}>
              <svg className="logo" viewBox="0 0 24 24" aria-hidden="true"><path d={LOGOS[id]} /></svg>
              <b>{name}</b>
              {file && (!phone || id === here?.id) ? <a href={file} aria-label={`Κατεβάστε την εφαρμογή για ${name}`}>Κατεβάστε{version && <small>{version}</small>}</a> : <span>{file ? `Βγήκε, έκδοση ${version}` : says}</span>}
              <Cab lit={!!file} />
            </li>
          ))}
        </ol>
      </section>

      {its.unchecked && !FIRST[its.id] && <section className="opens" id="opens">
        <h2>Πώς ανοίγει την πρώτη φορά</h2>
        <p>Η Apple δεν την έχει ελέγξει ακόμα, γι’ αυτό το Mac δεν την ανοίγει αμέσως. Αυτά γίνονται μία φορά, μετά ανοίγει κανονικά.</p>
        <ol>
          <li>Ανοίξτε το αρχείο που κατέβηκε και σύρετε το Tarifas στις «Εφαρμογές».</li>
          <li>Ανοίξτε το από εκεί. Το Mac θα πει ότι δεν άνοιξε. Πατήστε «Τέλος» και όχι το μπλε κουμπί, που το πετάει στον Κάδο.</li>
          <li>Στο μενού της Apple, πάνω αριστερά, διαλέξτε «Ρυθμίσεις συστήματος» και μετά «Απόρρητο και ασφάλεια».</li>
          <li>Κατεβείτε ως την «Ασφάλεια». Δίπλα στο Tarifas πατήστε «Άνοιγμα οπωσδήποτε».</li>
          <li>Θα σας ξαναρωτήσει. Πατήστε πάλι «Άνοιγμα οπωσδήποτε», όχι το μπλε, και βάλτε τον κωδικό του Mac σας.</li>
        </ol>
      </section>}

      {its.unchecked && FIRST[its.id] && <section className="opens" id="opens"><h2>Πώς ανοίγει την πρώτη φορά</h2>{FIRST[its.id]}</section>}

      <section className="faults">
        <h2>Βρήκατε βλάβη;</h2>
        <p>Γράψτε μας στο <a href={FAULTS}>{MAIL}</a> ή με μήνυμα στο Instagram, <a href={PAGE} target="_blank" rel="me noopener">@{INSTAGRAM}</a>, τι κάνατε και τι έγινε. Δεκτή και η γκρίνια.</p>
      </section>

      <footer><p>Ο Ταρίφας παίζεται και <a href="/">στον browser</a>, χωρίς να κατεβάσετε τίποτα.</p><nav><a href="/odigos">Πώς παίζεται</a> <a href="/nea">Τα νέα</a> <a href="/aporrito">Τι κρατάμε</a> <a href="/oroi">Όροι</a></nav></footer>
    </main>
  );
}
