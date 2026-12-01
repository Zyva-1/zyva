import { LegalPage } from '@/components/LegalPage';
export const metadata = { title: 'Terms of Service' };
export default function Terms() {
  return (
    <LegalPage title="Terms of Service">
      <p>Zyva lets you trade memecoins and other tokens on Solana from a non-custodial wallet. You control your keys; Zyva never holds your funds.</p>
      <p>Crypto trading is risky and you can lose all of your funds. Nothing on Zyva is financial advice. Trader activity and leaderboards are shown for information only and past performance does not guarantee future results.</p>
      <p>Fees are shown before every trade. Zyva may suspend accounts or disable features to protect users or comply with the law.</p>
      <p>[Eligibility, prohibited uses, liability limits, governing law and dispute terms go here.]</p>
    </LegalPage>
  );
}
