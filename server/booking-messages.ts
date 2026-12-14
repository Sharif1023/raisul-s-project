import { bookingTimeZone, validBookingTimeZone, type BookingAnswer } from '../lib/contact';
import { businessName, type SmtpMessage } from './managed-smtp';

export type BookingReceipt = {
  id:string; name:string; email:string; phone:string; service:string; subject:string; goal:string;
  website:string; slot:string|null; visitorTimeZone:string; channels:string[]; answers:BookingAnswer[];
};
const escape = (value:string) => value.replace(/[&<>"']/g,(character) =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character]!);
type Detail = [label:string,value:string];

export function bookingMessage(booking:BookingReceipt,sender:string,kind:'admin'|'customer',submittedAt:Date,
  verificationUrl?:string):SmtpMessage {
  const admin = kind === 'admin';
  const zone = validBookingTimeZone(booking.visitorTimeZone) ? booking.visitorTimeZone : bookingTimeZone;
  const time = booking.slot ? new Date(booking.slot) : null;
  const status = time ? 'Confirmed' : 'Awaiting scheduling';
  const title = admin ? (time ? 'New consultation booking' : 'New consultation request')
    : time ? 'Your consultation booking is confirmed' : 'We received your consultation request';
  const dateFormat = new Intl.DateTimeFormat('en-GB',{timeZone:zone,dateStyle:'long'});
  const timeFormat = new Intl.DateTimeFormat('en-GB',{timeZone:zone,timeStyle:'short'});
  const date = time ? dateFormat.format(time) : 'To be arranged';
  const hour = time ? timeFormat.format(time) : 'To be arranged';
  const introduction = admin ? 'A visitor submitted a consultation request on your website.' : time
    ? 'We’ve reserved your consultation. Keep the details below for your records.'
    : 'We received your request and will be in touch to arrange a time.';
  const greeting=admin?'Hello,':`Hi ${booking.name},`;
  const details:Detail[] = [
    ['Customer name',booking.name],
    ...(admin ? [['Customer email',booking.email],['Customer phone',booking.phone || 'Not provided']] as Detail[] : []),
    ['Booking reference',booking.id],['Status',status],['Consultation date',date],['Consultation time',hour],
    ['Selected time zone',zone],...(time?[['Duration','30 minutes'] as Detail]:[]),
  ];
  if (admin) details.push(['Submitted',`${new Intl.DateTimeFormat('en-GB',{timeZone:bookingTimeZone,dateStyle:'medium',timeStyle:'short'}).format(submittedAt)} (${bookingTimeZone})`]);
  if (booking.service) details.push(['Consultation topic',booking.service]);
  if (booking.subject) details.push(['Subject',booking.subject]);
  if (booking.website) details.push(['Website',booking.website]);
  if (booking.channels.length) details.push(['Platforms',booking.channels.join(', ')]);
  if (booking.goal && !booking.answers.some(({value}) => value === booking.goal || (booking.goal.length >= 299 && value.startsWith(booking.goal)))) details.push(['Message',booking.goal]);
  for (const {label,value} of booking.answers) details.push([label,value]);
  const contact = `Contact ${businessName} at ${sender}.`;
  const verificationLabel = 'Confirm my email address';
  const subject = admin ? `${title} · ${booking.id.slice(0,8).toUpperCase()}`
    : time ? `Your Consultation Booking Is Confirmed | ${businessName}` : `Consultation Request Received | ${businessName}`;
  return {
    to:admin?sender:booking.email, replyTo:admin?booking.email:sender, subject,
    text:[businessName,title,'',greeting,introduction,'',...details.map(([label,value]) => `${label}: ${value}`),
      ...(verificationUrl?['',verificationLabel,verificationUrl]:[]),'','Best regards,',businessName,contact].join('\n'),
    html:`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${escape(subject)}</title></head><body style="margin:0;background:#f1f5f9;color:#111827;font:16px/1.55 Arial,sans-serif">
      <div style="padding:24px 12px"><div style="box-sizing:border-box;max-width:600px;margin:auto;padding:24px;background:#fff;border:1px solid #dce5ef;border-radius:16px">
      <div style="color:#184cba;font-weight:bold">${escape(businessName)}</div>
      <h1 style="font-size:25px;line-height:1.25;margin:16px 0 10px">${escape(title)}</h1>
      <p>${escape(greeting)}</p><p>${escape(introduction)}</p>
      <dl>${details.map(([label,value])=>`<dt style="font-size:13px;font-weight:bold;color:#4b5563">${escape(label)}</dt>
        <dd style="margin:0 0 10px;overflow-wrap:anywhere;white-space:pre-line">${escape(value)}</dd>`).join('')}</dl>
      ${verificationUrl?`<p><a href="${escape(verificationUrl)}" style="display:inline-block;background:#184cba;color:#fff;border-radius:8px;padding:12px 16px;font-weight:bold;text-decoration:none">${verificationLabel}</a></p>`:''}
      <p>Best regards,<br>${escape(businessName)}</p>
      <p style="margin-bottom:0;color:#4b5563;font-size:14px">Contact ${escape(businessName)} at <a style="color:#184cba" href="mailto:${escape(sender)}">${escape(sender)}</a>.</p>
      </div></div></body></html>`,
  };
}
