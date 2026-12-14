'use client';

import { useEffect, useState } from 'react';
import './confirm-email/confirmation.css';
import { CalendarDays, CircleCheck } from 'lucide-react';
import { formatBookingDateTime } from '../../lib/contact';

export type PublicBookingReceipt = {
  reference: string; slot: string | null; timeZone: string; hour12: boolean; message: string; verifyEmail: boolean;
};

export function BookingReceiptView({receipt}:{receipt?:PublicBookingReceipt}) {
  const [saved,setSaved]=useState<PublicBookingReceipt|null>();
  useEffect(()=>{
    if(receipt)return;
    try { setSaved(JSON.parse(sessionStorage.getItem('rml-booking-receipt') ?? 'null')); }
    catch { setSaved(null); }
  },[receipt]);
  const booking=receipt??saved;
  const title=booking?.slot?'Consultation confirmed':booking?'Enquiry received':saved===undefined?'Loading confirmation':'Booking confirmation';
  return <>
    <div className="rml-email-confirmation-icon" data-verified={Boolean(booking)||undefined}><CircleCheck aria-hidden="true"/></div>
    <div role="status">
      <h1 id="email-confirmation-title">{title}</h1>
      {booking ? <p>{booking.slot?'Your 30-minute consultation is reserved.':booking.message}</p> :
        saved===null&&<p>Booking details are available in the browser tab where you submitted your request.</p>}
    </div>
    {booking&&<dl className="rml-receipt-details">
      {booking.slot&&<div><dt><CalendarDays size={17} aria-hidden="true"/> Date and time</dt>
        <dd>{formatBookingDateTime(booking.slot,booking.timeZone,booking.hour12)}<small>{booking.timeZone.replaceAll('_',' ')}</small></dd></div>}
      <div><dt>{booking.slot?'Booking reference':'Enquiry reference'}</dt><dd>{booking.reference.toUpperCase()}</dd></div>
    </dl>}
    {booking?.verifyEmail&&<p>Check your inbox for a link to verify your email address.</p>}
    <div className="rml-email-confirmation-actions"><a href="/">Return to website</a></div>
  </>;
}
