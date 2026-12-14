import '../service.css';
import type { Metadata,Viewport } from 'next';
import { notFound } from 'next/navigation';
import { isServiceSlug } from '../../lib/service-model';
import { publicSite, siteOrigin } from '../../lib/server-api';
import { palettesFor } from '../../lib/site';
import { ServiceView } from '../service-view';

export const dynamic='force-dynamic';
type Props={params:Promise<{service:string}>};

async function data(params:Props['params']) {
  const {service}=await params;
  if (!isServiceSlug(service)) notFound();
  return {slug:service,site:await publicSite()};
}
export async function generateMetadata({params}:Props):Promise<Metadata> {
  const {site,slug}=await data(params);
  const {seo}=site.servicePages[slug];
  const canonical=seo.canonical||new URL('/'+slug,siteOrigin()).href;
  const index=site.seo.index&&seo.index;
  return {
    metadataBase:new URL(siteOrigin()), title:seo.title, description:seo.description,
    alternates:{canonical},robots:{index,follow:index},
    icons:{icon:site.seo.favicon||site.fields['shared.logo']||'/assets/images/logo.png'},
    openGraph:{type:'website',title:seo.title,description:seo.description,url:canonical,images:seo.shareImage?[seo.shareImage]:[]},
    twitter:{card:seo.shareImage?'summary_large_image':'summary',title:seo.title,description:seo.description,images:seo.shareImage?[seo.shareImage]:[]},
  };
}
export async function generateViewport({params}:Props):Promise<Viewport> {
  const {site}=await data(params);
  const {appearance}=site;
  return {themeColor:palettesFor(appearance)[appearance.theme].modes[appearance.mode].colors.canvas};
}
export default async function Page({params}:Props) {
  const {site,slug}=await data(params);
  return <ServiceView site={site} slug={slug} base={siteOrigin()}/>;
}
