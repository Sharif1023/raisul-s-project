import '../service.css';
import '../contact/contact.css';
import '../hero-heading.css';
import '../home-refresh.css';
import '../reviews.css';
import '../case-studies/case-studies.css';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { draftSite, siteOrigin } from '../../lib/server-api';
import { SiteView } from '../site-view';
import { ServiceView } from '../service-view';
import { isServiceSlug } from '../../lib/service-model';
import { ContactView } from '../contact/contact-view';
import { AboutView } from '../about/about-view';
import { BlogView } from '../blog/blog-view';
import { CaseStudiesView } from '../case-studies/case-studies-view';
import { blogFilters } from '../../lib/blog';
import { caseStudiesKey } from '../../lib/case-studies';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Draft preview', robots: { index: false, follow: false } };

export default async function Preview({searchParams}:{searchParams:Promise<{service?:string;page?:string;post?:string;month?:string;category?:string}>}) {
  const {status,site}=await draftSite(await cookies());
  if (status===401||status===403) notFound();
  if (!site) return <p className="p-10" data-rml-reveal-item="">Preview unavailable. Check that the site API is running.</p>;
  const {service,page,post:slug,month,category}=await searchParams;
  if(page==='blog') {
    const post=slug?site.blog.posts.find((item)=>item.slug===slug):undefined;
    if(slug&&!post)notFound();
    return <BlogView site={site} post={post} base={siteOrigin()} filters={blogFilters({month,category})} preview/>;
  }
  if (page==='about') return <AboutView site={site} preview/>;
  if (page===caseStudiesKey) return <CaseStudiesView site={site} preview/>;
  if (page==='contact') return <ContactView site={site} preview/>;
  if (service&&isServiceSlug(service)) return <ServiceView site={site} slug={service} base={siteOrigin()} preview/>;
  return <SiteView site={site} preview/>;
}
