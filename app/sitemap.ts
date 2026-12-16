import type { MetadataRoute } from 'next';
import { publicSite, siteOrigin } from '../lib/server-api';
import { serviceSlugs } from '../lib/service-model';
import { blogPostPath,publishedBlogPosts } from '../lib/blog';
import { caseStudiesPath } from '../lib/case-studies';
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { seo,servicePages,aboutPage,blog,caseStudiesPage } = await publicSite();
  if (!seo.index) return [];
  const base=siteOrigin();
  return [
    {url:seo.canonical||new URL('/',base).href},
    {url:new URL('/contact',base).href},
    ...(caseStudiesPage.seo.index?[{url:caseStudiesPage.seo.canonical||new URL(caseStudiesPath,base).href}]:[]),
    ...(aboutPage.seo.index?[{url:aboutPage.seo.canonical||new URL('/about',base).href}]:[]),
    ...(blog.seo.index?[
      {url:blog.seo.canonical||new URL('/blog',base).href},
      ...publishedBlogPosts(blog).filter((post)=>post.seo.index&&!post.sample).map((post)=>({url:post.seo.canonical||new URL(blogPostPath(post),base).href,...(post.publishedAt?{lastModified:post.publishedAt}:{})})),
    ]:[]),
    ...serviceSlugs.filter((slug)=>servicePages[slug].seo.index).map((slug)=>({url:servicePages[slug].seo.canonical||new URL('/'+slug,base).href})),
  ];
}
