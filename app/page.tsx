import type { Metadata, Viewport } from 'next';
import { publicSite, siteOrigin } from '../lib/server-api';
import { palettesFor } from '../lib/site';
import { SiteView } from './site-view';
import './hero-heading.css';
import './home-refresh.css';
import './reviews.css';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  const { seo,fields } = await publicSite();
  const canonical = seo.canonical || siteOrigin();
  return {
    metadataBase: new URL(siteOrigin()), title: seo.title, description: seo.description,
    alternates: { canonical }, robots: { index:seo.index, follow:seo.index },
    icons: { icon:seo.favicon||fields['shared.logo']||'/assets/images/logo.png' },
    openGraph: { type:'website', url:canonical, title:seo.title, description:seo.description, images:seo.shareImage ? [seo.shareImage] : [] },
    twitter: { card: seo.shareImage ? 'summary_large_image' : 'summary', title:seo.title, description:seo.description, images:seo.shareImage ? [seo.shareImage] : [] },
  };
}
export async function generateViewport(): Promise<Viewport> {
  const { appearance } = await publicSite();
  return { themeColor: palettesFor(appearance)[appearance.theme].modes[appearance.mode].colors.canvas };
}
export default async function Home() { return <SiteView site={await publicSite()} />; }
