// Words that more than one page of the panel says the same way.
import type { Kind as Strike } from '@/lib/moderate';
import { type Kind, PASS } from '@/lib/sold';

/** Why somebody was cut off on the wireless. */
export const KIND: Record<Strike, string> = { attack: 'Επίθεση σε παίκτη', hate: 'Μίσος', filth: 'Χυδαιότητα', contact: 'Στοιχεία επικοινωνίας' };
const days = (k: Kind) => `${PASS[k].hours / 24} μέρες`;
/** The passes on sale, as a line of a list names them. */
export const PASSES: Record<Kind, string> = { short: days('short'), long: days('long'), deal: `${days('deal')} με την προσφορά`, fine: `Ταρίφας Excellence, ${days('fine')}` };
export { ago, long } from './say';
