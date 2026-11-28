import { LegalPage } from '@/components/LegalPage';
export const metadata = { title: 'Support' };
export default function Support() {
  const email = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'support@zyva.app';
  return (
    <LegalPage title="Support">
      <p>Need help with a deposit, withdrawal or trade? Email <a className="text-brand underline" href={`mailto:${email}`}>{email}</a> and include your handle and any transaction link.</p>
      <p><b>Deposits:</b> only send SOL, USDC or USDT on the Solana network to your Zyva deposit address. Other assets or networks may be lost.</p>
      <p><b>Withdrawals:</b> the first withdrawal to a new address is held for 24 hours for your protection.</p>
      <p><b>Trades:</b> every trade is simulated before signing. If one fails you pay at most the network fee.</p>
    </LegalPage>
  );
}
