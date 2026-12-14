import type { Metadata } from 'next';
import { publicSite } from '../../../lib/server-api';
import { ContactConfirmationView } from './confirmation-view';
import './confirmation.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Confirm your email | Raisul’s Marketing Lab',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function ConfirmationPage() {
  const site = await publicSite();
  return <main className="rml-email-confirmation">
    <section className="rml-email-confirmation-card" aria-labelledby="email-confirmation-title">
      <a className="rml-email-confirmation-brand" href="/">
        <img src={site.fields['shared.logo'] || '/assets/images/logo.png'} alt="Raisul’s Marketing Lab"/>
      </a>
      <ContactConfirmationView/>
    </section>
  </main>;
}
