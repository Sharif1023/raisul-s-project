import type { Metadata, Viewport } from 'next';
import { caseStudiesPath } from '../../lib/case-studies';
import { publicSite, siteOrigin } from '../../lib/server-api';
import { palettesFor } from '../../lib/site';
import { CaseStudiesView } from './case-studies-view';
import '../service.css';
import './case-studies.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { seo, fields, caseStudiesPage } = await publicSite();
  const { title, description, shareImage } = caseStudiesPage.seo;
  const canonical = caseStudiesPage.seo.canonical || new URL(caseStudiesPath, siteOrigin()).href;
  const index = seo.index && caseStudiesPage.seo.index;
  const image = shareImage || seo.shareImage;
  return {
    metadataBase: new URL(siteOrigin()),
    title, description,
    alternates: { canonical },
    robots: { index, follow: index },
    icons: { icon: seo.favicon || fields['shared.logo'] || '/assets/images/logo.png' },
    openGraph: { type: 'website', url: canonical, title, description, images: image ? [image] : [] },
    twitter: { card: image ? 'summary_large_image' : 'summary', title, description, images: image ? [image] : [] },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const { appearance } = await publicSite();
  return { themeColor: palettesFor(appearance)[appearance.theme].modes[appearance.mode].colors.canvas };
}

export default async function CaseStudiesPage() {
  return <CaseStudiesView site={await publicSite()}/>;
}
