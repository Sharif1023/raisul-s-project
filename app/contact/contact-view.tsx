import { fields, type Site } from '../../lib/site';
import { serviceSlugs } from '../../lib/service-model';
import { SiteView } from '../site-view';
import { PageArrow, PageBackdrop } from '../detail-page';
import { WhatsAppContactLink } from '../whatsapp';
import { BookingForm } from './booking-form';
import { SocialLinks } from '../social-links';
import { contactSectionIds } from '../../lib/contact';
import { PageSections } from '../page-sections';

const emailField=Object.keys(fields).find((key)=>fields[key].group==='contact'&&key.endsWith('.action'));

export function ContactView({site,preview=false,editing=false}:{site:Site;preview?:boolean;editing?:boolean}) {
  const page=site.contactPage;
  const whatsapp=site.fields['shared.whatsapp']??fields['shared.whatsapp'].value;
  const email=emailField?(site.fields[emailField]??fields[emailField].value):'';
  return <SiteView site={site} preview={preview} editing={editing} contactPage>
    <main id="contact-main" className="rml-contact rml-page-surface" tabIndex={-1}
      data-editor-area={editing?'contact:page':undefined} data-page-animate={editing?undefined:''}>
      <PageBackdrop image={page.backgroundImage}/>
      <div className="rml-page-container">
        <PageSections ids={contactSectionIds} value={page.sectionOrder} title={page.eyebrow} heroId="page">
        <header data-page-section="page" className="rml-page-intro" data-editor-area={editing?'contact:page':undefined}>
          <h1 className="rml-page-kicker" data-editor-fields={editing?'eyebrow':undefined}>{page.eyebrow}</h1>
        </header>
        {(whatsapp||email)&&<div data-page-section="channels" className="rml-contact-channels rml-page-enter" data-editor-area={editing?'contact:whatsapp':undefined}>
          <WhatsAppContactLink settings={page.whatsapp} href={whatsapp} editing={editing}/>
          {email&&<a className="rml-page-button rml-page-button-soft" href={email}>Email me directly<span className="rml-action-arrow"><PageArrow/></span></a>}
        </div>}
        <div data-page-section="socials"><SocialLinks settings={page} editing={editing}/></div>
        <div id="consultation" data-page-section="booking" data-editor-area={editing?'contact:booking':undefined}>
          {whatsapp&&site.consultation.online&&<p className="rml-contact-prompt">{page.bookingPrompt}</p>}
          <BookingForm channels={page.channels} questions={page.questions} settings={page.bookingDetails} avatar={page.whatsapp.avatar} services={[...serviceSlugs.map((slug)=>site.servicePages[slug].label),'Help me choose']}
            enabled={site.consultation.online} success={site.consultation.success} preview={preview||editing}/>
        </div>
        </PageSections>
      </div>
    </main>
  </SiteView>;
}
