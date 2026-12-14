export type ContactConfirmationStatus =
  'queued' | 'pending' | 'verified' | 'unavailable' | 'rate-limited' | 'failed' | 'expired';

export type ContactConfirmation = { reference: string; status: ContactConfirmationStatus };

export const contactConfirmationPath = '/contact/confirm-email';

export function contactConfirmationLink(reference: string) {
  return `${contactConfirmationPath}#request=${encodeURIComponent(reference)}`;
}

export function enquiryConfirmationNotice(confirmation?: ContactConfirmation) {
  if (confirmation?.status!=='queued' && confirmation?.status!=='pending') return null;
  return {message:'Check your inbox for the link to confirm your email address.'};
}
