import type { Metadata } from 'next';
import { publicSite, siteOrigin } from '../../lib/server-api';
import { ContactView } from './contact-view';
import '../service.css';
import './contact.css';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  const site=await publicSite();
  return {
    title:site.contactPage.title,description:site.contactPage.intro,
    alternates:{canonical:new URL('/contact',siteOrigin()).href},
    robots:{index:site.seo.index,follow:site.seo.index},
    icons:{icon:site.seo.favicon||site.fields['shared.logo']||'/assets/images/logo.png'},
  };
}

export default async function ContactPage() { return <ContactView site={await publicSite()}/>; }
