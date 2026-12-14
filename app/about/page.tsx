import type { Metadata,Viewport } from 'next';
import { publicSite,siteOrigin } from '../../lib/server-api';
import { palettesFor } from '../../lib/site';
import { AboutView } from './about-view';
import '../service.css';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  const site=await publicSite();
  const {seo}=site.aboutPage;
  const canonical=seo.canonical||new URL('/about',siteOrigin()).href;
  const index=site.seo.index&&seo.index;
  return {
    metadataBase:new URL(siteOrigin()),title:seo.title,description:seo.description,
    alternates:{canonical},robots:{index,follow:index},
    icons:{icon:site.seo.favicon||site.fields['shared.logo']||'/assets/images/logo.png'},
    openGraph:{type:'website',url:canonical,title:seo.title,description:seo.description,images:seo.shareImage?[seo.shareImage]:[]},
    twitter:{card:seo.shareImage?'summary_large_image':'summary',title:seo.title,description:seo.description,images:seo.shareImage?[seo.shareImage]:[]},
  };
}

export async function generateViewport():Promise<Viewport> {
  const {appearance}=await publicSite();
  return {themeColor:palettesFor(appearance)[appearance.theme].modes[appearance.mode].colors.canvas};
}

export default async function AboutPage() { return <AboutView site={await publicSite()}/>; }
