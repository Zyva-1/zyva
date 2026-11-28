import { redirect } from 'next/navigation';
/** The standalone wallet page is gone: money lives on Home, history on /transactions, account on /profile. */
export default function WalletRedirect() { redirect('/profile'); }
