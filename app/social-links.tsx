import { socialPlatforms, type ContactPage } from '../lib/contact';
import { PageArrow } from './detail-page';

function SocialIcon({platform}:{platform:keyof typeof socialPlatforms}) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {platform==='facebook'&&<path d="M14 21v-8h3l.5-4H14V6.5c0-1 .3-1.5 1.8-1.5H18V1.5A25 25 0 0 0 14.8 1C11.6 1 10 2.9 10 6.2V9H7v4h3v8"/>}
    {platform==='linkedin'&&<><rect x="3" y="8" width="4" height="13"/><path d="M11 21V8h4v2c1-2 6-3 6 3v8h-4v-7c0-3-2-3-2 0v7"/><circle cx="5" cy="3.5" r="1.8"/></>}
    {platform==='instagram'&&<><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".8" fill="currentColor" stroke="none"/></>}
    {platform==='twitter'&&<path d="m4 3 16 18h-4L4 3h4l12 18M20 3 4 21"/>}
  </svg>;
}

export function SocialLinks({settings,editing=false}:{settings:ContactPage;editing?:boolean}) {
  const configured=Object.entries(socialPlatforms).filter(([key])=>settings.socials[key as keyof typeof socialPlatforms]);
  if (!configured.length&&!editing) return null;
  return <section className="rml-contact-socials" aria-label={settings.socialHeading} data-editor-area={editing?'contact:socials':undefined}>
    <h2>{settings.socialHeading}</h2>
    {configured.length?<ul>{configured.map(([key,label])=><li key={key}>
      <a href={settings.socials[key as keyof typeof socialPlatforms]} target="_blank" rel="noopener noreferrer">
        <SocialIcon platform={key as keyof typeof socialPlatforms}/><span>{label}</span><span className="rml-social-arrow"><PageArrow/></span>
      </a>
    </li>)}</ul>:<p>Add your social profiles using the Contact page fields.</p>}
  </section>;
}

export function FooterSocialLinks({settings,editing=false}:{settings:ContactPage;editing?:boolean}) {
  const configured=Object.entries(socialPlatforms).filter(([key])=>settings.socials[key as keyof typeof socialPlatforms]);
  if(!configured.length)return null;
  return <ul className="rml-footer-socials" aria-label={settings.socialHeading} data-editor-area={editing?'contact:socials':undefined}>
    {configured.map(([key,label])=><li key={key}>
      <a href={settings.socials[key as keyof typeof socialPlatforms]} target="_blank" rel="noopener noreferrer" aria-label={label}>
        <SocialIcon platform={key as keyof typeof socialPlatforms}/>
      </a>
    </li>)}
  </ul>;
}
