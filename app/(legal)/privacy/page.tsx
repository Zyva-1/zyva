import { LegalPage } from '@/components/LegalPage';
export const metadata = { title: 'Privacy Policy' };
export default function Privacy() {
  return (
    <LegalPage title="Privacy Policy">
      <p>We collect the email or social login you sign in with, your public wallet address, and your trading activity on Zyva.</p>
      <p>You choose who can see your profile and trades: public, followers only, or private. Your wallet address is never shown to other users. Private profiles are hidden everywhere.</p>
      <p>We use service providers for sign-in, market data, and infrastructure. We do not sell your personal data.</p>
      <p>[Data retention, your rights (access, deletion), international transfers, cookies and contact details go here.]</p>
    </LegalPage>
  );
}
