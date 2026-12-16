'use client';
import { useEffect, useRef, useState } from 'react';
import type { Tracking } from '../lib/site';
import { enquiryConfirmationNotice, type ContactConfirmation } from '../lib/contact-confirmation';

type Consent = { version:number; analytics:boolean; marketing:boolean };
type Queue = { (...args: unknown[]): void; callMethod?: (...args: unknown[]) => void; queue?: unknown[][]; push?: Queue; loaded?: boolean; version?: string };
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args:unknown[]) => void;
    fbq?: Queue;
    _fbq?: Queue;
  }
}

const storageKey = 'rml-tracking-consent';
const missing = (version:number): Consent => ({version,analytics:false,marketing:false});
function saved(version:number): Consent | null {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (stored?.version === version && typeof stored.analytics === 'boolean' && typeof stored.marketing === 'boolean') return stored;
  } catch { /* Storage can be unavailable in private browsing. */ }
  return null;
}
function script(url: string, id: string) {
  if (document.getElementById(id)) return;
  const element = document.createElement('script');
  element.id = id; element.src = url; element.async = true;
  document.head.append(element);
}
const campaign = () => (new URLSearchParams(location.search).get('utm_campaign') || '').match(/^[a-zA-Z0-9_.-]{1,64}$/)?.[0] || '';
const trackName = { page_view: 'PageView', contact_click:'Contact', whatsapp_click:'Contact', portfolio_view:'ViewContent', lead_submit:'Lead' } as const;
type EventName = keyof typeof trackName;

export function PublicRuntime({tracking,successMessage,pageContext='home'}: {tracking: Tracking; successMessage:string;pageContext?:string}) {
  const active = Boolean(tracking.channelMode === 'gtm' ? tracking.gtm : tracking.ga4 || tracking.pixel);
  const [consent,setConsent] = useState<Consent | null>(null);
  const [open,setOpen] = useState(false);
  const [selected,setSelected] = useState<Consent>(missing(tracking.consentVersion));
  const pageVisit=useRef<{context:string;id?:string;destinations:Set<string>}|null>(null);

  useEffect(() => {
    if (!active) return;
    const preference = saved(tracking.consentVersion);
    setConsent(preference);
    setSelected(preference || missing(tracking.consentVersion));
  }, [active,tracking.consentVersion]);

  useEffect(() => {
    if(pageVisit.current?.context!==pageContext)pageVisit.current={context:pageContext,destinations:new Set()};
    const visit=pageVisit.current;
    const ga = tracking.channelMode === 'direct' && consent?.analytics && tracking.ga4;
    const pixel = tracking.channelMode === 'direct' && consent?.marketing && tracking.pixel;
    const gtm = tracking.channelMode === 'gtm' && consent?.analytics && consent?.marketing && tracking.gtm;
    if (ga || gtm) {
      window.dataLayer ??= [];
      window.gtag ??= function () { window.dataLayer!.push(arguments); };
      window.gtag('consent','default',{ analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied' });
      window.gtag('consent','update',{ analytics_storage:'granted',ad_storage:gtm?'granted':'denied',ad_user_data:gtm?'granted':'denied',ad_personalization:gtm?'granted':'denied' });
    }
    if (ga && !document.getElementById('rml-ga4')) {
      window.gtag!('js',new Date());
      window.gtag!('config',ga,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false});
      script('https://www.googletagmanager.com/gtag/js?id='+ga,'rml-ga4');
    }
    if (gtm && !document.getElementById('rml-gtm')) {
      window.dataLayer!.push({'gtm.start':Date.now(),event:'gtm.js'});
      script('https://www.googletagmanager.com/gtm.js?id='+gtm,'rml-gtm');
    }
    if (pixel && !window.fbq) {
      const queue: Queue = (...args) => queue.callMethod ? queue.callMethod.apply(queue,args) : queue.queue!.push(args);
      queue.push=queue; queue.loaded=true; queue.version='2.0'; queue.queue=[];
      window.fbq=window._fbq=queue;
      window.fbq('init',pixel);
      script('https://connect.facebook.net/en_US/fbevents.js','rml-meta');
    }

    function emit(event:EventName,context='') {
      function eligible(destination:string) {
        if (event !== 'page_view') return true;
        if (visit.destinations.has(destination)) return false;
        visit.destinations.add(destination);
        return true;
      }
      const firstParty=event==='page_view'?tracking.pageViews:tracking.analytics;
      if (firstParty && eligible('first-party')) {
        if(event==='page_view')visit.id??=crypto.randomUUID?.();
        void fetch('/api/track',{ method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,
          body:JSON.stringify({event,context,campaign:campaign(),...(event==='page_view'?{viewId:visit.id}:{})}) }).catch(() => {});
      }
      if (ga && eligible('ga4')) window.gtag?.('event',event === 'lead_submit' ? 'generate_lead' : event,{page_location:location.origin+location.pathname,section:context});
      if (pixel && eligible('meta')) window.fbq?.('track',trackName[event]);
      if (gtm && eligible('gtm')) window.dataLayer?.push({event:'rml_'+event,section:context});
    }
    emit('page_view',pageContext);
    function click(event:MouseEvent) {
      const element = (event.target as Element | null)?.closest?.('a,button');
      if (!element) return;
      const href = element.getAttribute('href') || '';
      const context = pageContext==='home' ? element.closest('section[id]')?.id || 'home' : pageContext;
      if (href.startsWith('https://wa.me/')||element.hasAttribute('data-whatsapp')) emit('whatsapp_click',context);
      else if (href === '#contact' || href === '/#contact' || href==='/contact' || href.startsWith('mailto:')) emit('contact_click',context);
      else if (element.closest('[data-pw-accordion], [data-cap-carousel], [data-service-example], [data-case-study], [data-case-studies-link]')) emit('portfolio_view',context);
    }
    let inFlight = false;
    let savedSignature = '';
    let signature = '';
    let id = '';
    let savedConfirmation: ContactConfirmation|undefined;
    function showEnquirySuccess(status: HTMLElement|null) {
      if (!status) return;
      status.textContent=successMessage;
      const notice=enquiryConfirmationNotice(savedConfirmation);
      if(notice)status.append(' '+notice.message);
    }
    async function lead(event:Event) {
      const form = event.target as HTMLFormElement;
      const status = form.querySelector<HTMLElement>('#formStatus') || form.querySelector<HTMLElement>('[role="status"]');
      const submit = form.querySelector<HTMLButtonElement>('button[type=submit]');
      if (inFlight) return;
      const detail = (event as CustomEvent<Record<string,string>>).detail;
      const nextSignature = JSON.stringify(detail);
      if (savedSignature === nextSignature) {
        showEnquirySuccess(status);
        return;
      }
      if (nextSignature !== signature) { signature = nextSignature; id = crypto.randomUUID(); }
      inFlight = true;
      if (submit) submit.disabled = true;
      if (status) status.textContent = 'Sending your enquiry…';
      try {
        const res = await fetch('/api/enquiries',{ method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({...detail,id,honey:new FormData(form).get('company_url')||''}),signal:AbortSignal.timeout(12000) });
        if (!res.ok) throw new Error('Unable to send.');
        const result=await res.json() as {confirmation?:ContactConfirmation};
        savedSignature=nextSignature;
        savedConfirmation=result.confirmation;
        form.dispatchEvent(new Event('rml:enquiry-sent'));
        showEnquirySuccess(status);
        emit('lead_submit','contact');
      } catch {
        if (status) status.textContent='We could not send your enquiry online. Open the email draft or copy the details below.';
      } finally {
        if (submit) submit.disabled=false;
        inFlight=false;
      }
    }
    document.addEventListener('click',click);
    document.addEventListener('rml:enquiry',lead);
    const consultation=()=>emit('lead_submit','contact');
    document.addEventListener('rml:consultation-completed',consultation);
    return () => {
      document.removeEventListener('click',click);
      document.removeEventListener('rml:enquiry',lead);
      document.removeEventListener('rml:consultation-completed',consultation);
    };
  }, [tracking,consent,successMessage,pageContext]);

  function apply(preference:Consent) {
    let persisted = false;
    try { localStorage.setItem(storageKey,JSON.stringify(preference)); persisted = true; } catch { /* The choice still applies to app events on this page. */ }
    const revoked = (consent?.analytics && !preference.analytics) || (consent?.marketing && !preference.marketing);
    if (revoked) {
      window.gtag?.('consent','update',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
      window.fbq?.('consent','revoke');
      if (persisted) { location.reload(); return; }
    }
    setConsent(preference); setSelected(preference); setOpen(false);
  }
  if (!active) return null;
  return <>
    <button type="button" className="platform-privacy" onClick={() => {setSelected(consent || missing(tracking.consentVersion));setOpen(true);}}>Privacy preferences</button>
    {open && <aside className="platform-consent" aria-label="Privacy preferences">
      <strong>Privacy preferences</strong>
      <p>Choose whether to share analytics and marketing events with external services.</p>
      <label><input type="checkbox" checked={selected.analytics} onChange={(e)=>setSelected({...selected,analytics:e.target.checked})}/> Analytics</label>
      <label><input type="checkbox" checked={selected.marketing} onChange={(e)=>setSelected({...selected,marketing:e.target.checked})}/> Marketing</label>
      <button type="button" onClick={()=>apply(selected)}>Save choices</button>
      <button type="button" onClick={()=>apply(missing(tracking.consentVersion))}>Reject all</button>
      <button type="button" onClick={()=>apply({version:tracking.consentVersion,analytics:true,marketing:true})}>Accept all</button>
    </aside>}
  </>;
}
