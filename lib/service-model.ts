import { z } from 'zod';
import { editableImage, editableLink, originUrl } from './urls';
import { pageSectionsSchema } from './page-sections';

export const serviceSlugs = ['facebook-ads-2','google-ads','web-analytics'] as const;
export type ServiceSlug = typeof serviceSlugs[number];
export function isServiceSlug(value: string): value is ServiceSlug {
  return (serviceSlugs as readonly string[]).includes(value);
}
export const serviceNames = {
  'facebook-ads-2':'Facebook Ads', 'google-ads':'Google Ads', 'web-analytics':'Web Analytics',
} as const;
export const serviceHeadingKeys=['benefits','deliverables','offerings','tools','process','approach','examples','faqs','related'] as const;
export const serviceProjectLimit=24;
export const serviceSectionIds=['hero','overview','deliverables','offerings','process','approach','examples','faqs','related','contact'] as const;
export const initialServiceHeadings:Record<typeof serviceHeadingKeys[number],string>={
  benefits:'Business outcomes to work toward', deliverables:'What you will get from me',
  offerings:'Service offerings', tools:'Tools and platforms', process:'My working process',
  approach:'Why work with me', examples:'Related work', faqs:'Frequently asked questions',
  related:'Related services',
};
export const serviceOfferingDefaults={
  'facebook-ads-2':{badge:'Meta Ads',image:'/assets/service/offering-meta.webp'},
  'google-ads':{badge:'Google Ads',image:'/assets/service/offering-google.webp'},
  'web-analytics':{badge:'Analytics & tracking',image:'/assets/service/offering-analytics.webp'},
} satisfies Record<ServiceSlug,{badge:string;image:string}>;
export const offeringBookingHref='/contact#consultation';
const short = z.string().trim().min(1).max(160);
const prose = z.string().trim().min(1).max(1800);
const card = z.object({title:short,body:prose});
const cardList = z.array(card).max(12);
const offering = card.extend({
  image:editableImage.optional(),alt:z.string().max(240).optional(),visible:z.boolean().optional(),
  badge:z.string().trim().max(100).optional(),badgeColor:z.union([z.string().regex(/^#[\da-f]{6}$/i),z.literal('')]).optional(),
  ctaLabel:z.string().trim().max(160).optional(),ctaHref:editableLink.optional(),
});
const projectLink=z.string().trim().transform((value)=>{
  if(/^(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i.test(value))return 'https://'+value;
  return value;
}).pipe(editableLink);
const example = z.object({
  title:short,body:z.string().trim().max(1800),
  image:editableImage, alt:z.string().max(240), href:projectLink,
});
export const servicePageSchema = z.object({
  sectionOrder:pageSectionsSchema(serviceSectionIds),
  label:short, eyebrow:short, title:short, intro:prose,
  heroImage:editableImage, heroAlt:z.string().max(240),
  overviewTitle:short, overview:prose, headings:z.record(z.enum(serviceHeadingKeys),short).default(initialServiceHeadings),
  benefits:cardList, deliverables:cardList, offerings:z.array(offering).max(12),
  tools:z.array(short).max(24), process:cardList, approach:cardList,
  examples:z.array(example).max(serviceProjectLimit), faqs:cardList,
  consultationTitle:short, consultationBody:prose, consultationLabel:short,
  seo:z.object({
    title:short, description:z.string().trim().min(1).max(320),
    canonical:z.union([originUrl,z.literal('')]), shareImage:editableImage,index:z.boolean(),
  }),
});
export const servicePagesSchema = z.object({
  'facebook-ads-2':servicePageSchema, 'google-ads':servicePageSchema, 'web-analytics':servicePageSchema,
});
export type ServicePage = z.infer<typeof servicePageSchema>;
export type ServicePages = z.infer<typeof servicePagesSchema>;
