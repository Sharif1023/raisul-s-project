'use client';

import { useEffect, useState } from 'react';
import { CircleCheck, MailCheck } from 'lucide-react';

const referencePattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const tokenPattern = /^[a-f0-9]{64}$/;
const messages = {
  loading: ['Confirm your email', 'Opening your confirmation link…'],
  ready: ['Confirm your email', 'We received your enquiry. Confirm your email address so our reply reaches you.'],
  verified: ['Email confirmed', 'Your email address has been verified. Thank you for getting in touch.'],
  'already-verified': ['Email already confirmed', 'You’ve already verified the email address for this enquiry.'],
  invalid: ['This link is no longer valid', 'The link may have been replaced or copied incorrectly. If you have the latest confirmation email, open that link.'],
  expired: ['Confirmation link expired', 'Your enquiry is saved. Contact us if you need help.'],
} as const;

type Screen = keyof typeof messages;
type Link = { reference: string; token: string };

export function ContactConfirmationView() {
  const [link, setLink] = useState<Link>();
  const [screen, setScreen] = useState<Screen>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    function readLink() {
      const params = new URLSearchParams(location.hash.slice(1));
      const reference = params.get('request') || '';
      const token = params.get('token');
      const valid = token && tokenPattern.test(token) && referencePattern.test(reference);
      setLink(valid ? { reference, token } : undefined);
      setScreen(valid ? 'ready' : 'invalid');
      setError('');
    }
    readLink();
    window.addEventListener('hashchange', readLink);
    return () => window.removeEventListener('hashchange', readLink);
  }, []);

  async function verify() {
    if (!link || busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/contact-confirmation/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(link),
      });
      const data = await response.json();
      if (typeof data.status === 'string' && Object.hasOwn(messages, data.status)) {
        setScreen(data.status as Screen);
      } else {
        setError(response.status === 429 ? 'Too many requests. Please try again later.' : 'We couldn’t complete your request. Please try again.');
      }
    } catch {
      setError('We couldn’t complete your request. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const [title, description] = messages[screen];
  const verified = screen === 'verified' || screen === 'already-verified';
  return <>
    <div className="rml-email-confirmation-icon" data-verified={verified || undefined}>
      {verified ? <CircleCheck aria-hidden="true"/> : <MailCheck aria-hidden="true"/>}
    </div>
    <div role="status">
      <h1 id="email-confirmation-title">{title}</h1>
      <p>{description}</p>
    </div>
    {error && <p className="rml-email-confirmation-error" role="alert">{error}</p>}
    <div className="rml-email-confirmation-actions">
      {screen === 'ready' && <button type="button" disabled={Boolean(busy)} onClick={() => void verify()}>
        {busy ? 'Confirming…' : 'Confirm my email'}
      </button>}
      <a href={verified?'/':'/contact'}>{verified?'Return to website':'Back to Contact'}</a>
    </div>
  </>;
}
