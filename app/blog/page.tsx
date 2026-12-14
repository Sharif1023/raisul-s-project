import type { Viewport } from 'next';
import { publicSite,siteOrigin } from '../../lib/server-api';
import { palettesFor } from '../../lib/site';
import { blogFilters } from '../../lib/blog';
import { BlogView } from './blog-view';
import { blogMetadata } from './metadata';
import '../service.css';

export const dynamic='force-dynamic';
export async function generateMetadata() { return blogMetadata(await publicSite(),siteOrigin()); }
export async function generateViewport():Promise<Viewport> {
  const {appearance}=await publicSite();
  return {themeColor:palettesFor(appearance)[appearance.theme].modes[appearance.mode].colors.canvas};
}
export default async function BlogPage({searchParams}:{searchParams:Promise<{[key:string]:string|string[]|undefined}>}) {
  return <BlogView site={await publicSite()} base={siteOrigin()} filters={blogFilters(await searchParams)}/>;
}
