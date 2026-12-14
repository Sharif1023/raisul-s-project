import type { Viewport } from 'next';
import { notFound } from 'next/navigation';
import { publicSite,siteOrigin } from '../../../lib/server-api';
import { palettesFor } from '../../../lib/site';
import { BlogView } from '../blog-view';
import { blogMetadata } from '../metadata';
import '../../service.css';

export const dynamic='force-dynamic';
async function article(slug:string) {
  const site=await publicSite();
  const post=site.blog.posts.find((item)=>item.slug===slug&&item.published);
  if(!post)notFound();
  return {site,post};
}
export async function generateMetadata({params}:{params:Promise<{slug:string}>}) {
  const {site,post}=await article((await params).slug);
  return blogMetadata(site,siteOrigin(),post);
}
export async function generateViewport():Promise<Viewport> {
  const {appearance}=await publicSite();
  return {themeColor:palettesFor(appearance)[appearance.theme].modes[appearance.mode].colors.canvas};
}
export default async function BlogArticle({params}:{params:Promise<{slug:string}>}) {
  const {site,post}=await article((await params).slug);
  return <BlogView site={site} post={post} base={siteOrigin()}/>;
}
