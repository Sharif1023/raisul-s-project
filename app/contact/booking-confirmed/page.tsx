import type { Metadata } from 'next';
import { publicSite } from '../../../lib/server-api';
import { BookingReceiptView } from '../booking-receipt';

export const dynamic='force-dynamic';
export const metadata:Metadata={
  title: 'Booking confirmation | Raisul’s Marketing Lab',
  robots:{index:false,follow:false},
};

export default async function BookingConfirmationPage() {
  const site=await publicSite();
  return <main className="rml-email-confirmation">
    <section className="rml-email-confirmation-card" aria-labelledby="email-confirmation-title">
      <a className="rml-email-confirmation-brand" href="/">
        <img src={site.fields['shared.logo'] || '/assets/images/logo.png'} alt="Raisul’s Marketing Lab"/>
      </a>
      <BookingReceiptView/>
    </section>
  </main>;
}
