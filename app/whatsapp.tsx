import type { ContactPage } from '../lib/contact';

export function WhatsAppIcon() {
  return <svg viewBox="0 0 24 24" width="23" height="23" fill="none" aria-hidden="true" focusable="false">
    <path d="M20.5 11.7a8.5 8.5 0 0 1-12.6 7.5L3 20.5l1.3-4.8a8.5 8.5 0 1 1 16.2-4Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M8.3 7.4c.2-.3.5-.3.8-.2l1.1 2c.1.2.1.4-.1.6l-.6.7c.7 1.4 1.8 2.5 3.3 3.2l.7-.7c.2-.2.4-.2.6-.1l2 1c.3.2.4.4.2.8-.4 1-1 1.4-2 1.3-3.7-.4-7.4-4-7.6-7.1 0-.6.5-1.2 1.6-1.5Z" fill="currentColor"/>
  </svg>;
}

export function WhatsAppAvatar({avatar,status}:{avatar:string;status:string}) {
  const bundled=avatar==='/assets/optimized/portrait-320.webp';
  return <span className="rml-wa-avatar" aria-hidden="true">
    {avatar?<span className="rml-wa-photo"><img src={bundled?'/assets/optimized/portrait-128.webp':avatar} alt="" width="48" height="48" decoding="async" referrerPolicy="no-referrer"
      className={bundled?'rml-wa-source-portrait':undefined}/></span>:<WhatsAppIcon/>}
    {status&&<span className="rml-wa-dot"/>}
  </span>;
}

function Availability({status,response}:Pick<ContactPage['whatsapp'],'status'|'response'>) {
  return <span className="rml-wa-status">{status}{status&&response&&<span aria-hidden="true"> • </span>}{response}</span>;
}

export function FloatingWhatsApp({settings,href,title,label,editing}:{settings:ContactPage['whatsapp'];href:string;title?:string;label?:string;editing:boolean}) {
  if (!settings.visible||!href) return null;
  return <a id="whatsappButton" className="rml-wa-float" href={href} target="_blank" rel="noopener noreferrer"
    title={title} aria-label={label} data-editor-area={editing?'contact:whatsapp':undefined} data-whatsapp="">
    <WhatsAppAvatar avatar={settings.avatar} status={settings.status}/>
    <span><strong>{settings.title}</strong><Availability status={settings.status} response={settings.response}/></span>
  </a>;
}

export function WhatsAppContactLink({settings,href,editing}:{settings:ContactPage['whatsapp'];href:string;editing:boolean}) {
  if (!href) return null;
  return <a className="rml-contact-whatsapp" href={href} target="_blank" rel="noopener noreferrer"
    data-editor-area={editing?'contact:whatsapp':undefined} data-whatsapp="">
    <WhatsAppAvatar avatar={settings.avatar} status={settings.status}/>
    <span className="rml-contact-whatsapp-copy"><strong>{settings.bookingTitle}</strong><Availability status={settings.status} response={settings.response}/></span>
    <span className="rml-contact-chat"><WhatsAppIcon/>{settings.button}</span>
  </a>;
}
