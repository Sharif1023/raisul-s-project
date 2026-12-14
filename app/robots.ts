import type { MetadataRoute } from 'next';
import { publicSite, siteOrigin } from '../lib/server-api';
export const dynamic = 'force-dynamic';
export default async function robots(): Promise<MetadataRoute.Robots> {
  const { seo } = await publicSite();
  return { rules: { userAgent:'*', allow: seo.index ? '/' : undefined, disallow: seo.index ? ['/admin','/preview','/api/admin'] : '/' }, sitemap:seo.index ? new URL('/sitemap.xml', siteOrigin()).href : undefined };
}
