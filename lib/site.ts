import { z } from 'zod';
import { editableImage as image, editableLink as link, originUrl } from './urls';
import { initialServiceHeadings, servicePagesSchema, serviceSectionIds, serviceSlugs } from './service-model';
import { defaultServicePages } from './service-content';
import type { Permission } from './permissions';
import { contactPageSchema, upgradeContactPage, type ContactPage, contactSectionIds, initialContactPage } from './contact';
import { aboutPageSchema, aboutSectionIds, initialAboutAi, initialAboutPage } from './about';
import { reviewsSchema, initialReviews } from './reviews';
import { blogSchema, initialBlog, withBlogDefaults } from './blog';
import { caseStudiesPageSchema, initialCaseStudiesPage, withCaseStudiesDefaults } from './case-studies';
import { orderedPageSections } from './page-sections';

export { safeLink } from './urls';
import rawFields from '../generated/fields.json';
import rawSections from '../generated/sections.json';
import rawPalettes from '../generated/palettes.json';

type Field = { group: string; kind: 'text' | 'link' | 'image'; value: string; label: string };
const additionalFields: Record<string, Field> = {
  'home.why-me.image': {
    group: 'why-me', kind: 'image',
    value: '/assets/images/portrait.png',
    label: 'The Advantage section image',
  },
  'home.why-me.alt': {
    group: 'why-me', kind: 'text',
    value: 'Raisul, Performance Marketing and Growth Strategist',
    label: 'The Advantage image description',
  },
};
export const fields: Record<string, Field> = { ...(rawFields as Record<string, Field>), ...additionalFields };
export const enquirySubmitField=Object.keys(fields).find((key)=>fields[key].group==='contact'&&fields[key].value==='Open Email Draft');
export const enquiryOnlineLabel='Send enquiry';
const contactEmailLinks=Object.keys(fields).filter((key)=>
  ['contact','footer'].includes(fields[key].group)&&fields[key].kind==='link'&&fields[key].value.startsWith('mailto:'));
export const sections: Record<string, string> = Object.fromEntries(Object.entries(rawSections).flatMap(([id,label])=>
  id==='contact'?[['reviews','Client reviews'],[id,label]]:[[id,label]]));

type LayoutItem={id:string;enabled:boolean};
function withReviewsLayout(layout:LayoutItem[]):LayoutItem[] {
  // Only the complete original layout qualifies for this additive upgrade.
  // Invalid or incomplete layouts still go through normal schema rejection.
  if(layout.length!==Object.keys(rawSections).length||
    new Set(layout.map((item)=>item.id)).size!==Object.keys(rawSections).length||
    layout.some((item)=>!Object.hasOwn(rawSections,item.id))) return layout;
  return layout.flatMap((item)=>item.id==='contact'?[{id:'reviews',enabled:true},item]:[item]);
}
const layoutItemSchema=z.object({id:z.string(),enabled:z.boolean()});
type Palette = { label: string; swatches: string[]; style: Record<string, string>; modes: Record<'light' | 'dark', { colors: Record<string, string>; values: Record<string, string> }> };
export const palettes = rawPalettes as Record<string, Palette>;
export const themeChoices = Object.entries(palettes).map(([id, palette]) => [id, palette.label] as const);
export const paletteTokens = Object.keys(palettes.cobalt.modes.light.colors);
export const fonts = {
  'dm-sans': '"DM Sans Variable", sans-serif',
  manrope: '"Manrope Variable", sans-serif',
  inter: '"Inter Variable", sans-serif',
  'plus-jakarta-sans': '"Plus Jakarta Sans Variable", sans-serif',
  outfit: '"Outfit Variable", sans-serif',
  lora: '"Lora Variable", Georgia, serif',
  system: 'system-ui, sans-serif',
  georgia: 'Georgia, "Times New Roman", serif',
};
const font = z.enum(Object.keys(fonts) as [keyof typeof fonts,...(keyof typeof fonts)[]]);
const color = z.string().regex(/^#[\da-f]{6}$/i);
const text = z.string().max(2500);
const theme = z.string().refine((x) => Object.hasOwn(palettes, x));
const mode = z.enum(['light', 'dark']);

export const trackingSchema = z.object({
  pageViews: z.boolean().default(true),
  analytics: z.boolean(),
  ga4: z.string().regex(/^(?:G-[A-Z0-9]{4,20})?$/),
  gtm: z.string().regex(/^(?:GTM-[A-Z0-9]{4,20})?$/),
  pixel: z.string().regex(/^\d{0,22}$/).refine((id) => !id || id.length >= 5),
  channelMode: z.enum(['direct', 'gtm']),
  consentVersion: z.number().int().min(1).max(10000),
  retentionDays: z.number().int().min(7).max(365),
});
export type Tracking = z.infer<typeof trackingSchema>;

const blockSchema = z.object({
  id: z.uuid(), title: z.string().min(1).max(180), body: text, photo: image,
  alt: z.string().max(240), link, linkLabel: z.string().max(100),
  after: z.string().refine((s) => Object.hasOwn(sections, s)), enabled: z.boolean(),
});
export const siteSchema = z.object({
  fields: z.record(z.string(), text),
  layout: z.array(layoutItemSchema).transform(withReviewsLayout).pipe(z.array(layoutItemSchema).length(Object.keys(sections).length)),
  blocks: z.array(blockSchema).max(30),
  appearance: z.object({
    theme, mode, switcher: z.boolean(), tintLogo: z.boolean(),
    design: z.enum(['original','studio','editorial']).default('original').transform(()=>'original' as const),
    bodyFont: font, headingFont: z.union([z.literal('theme'), font]),
    colors: z.record(z.string(), color),
  }),
  seo: z.object({
    title: z.string().min(1).max(150), description: z.string().max(320),
    canonical: z.union([originUrl, z.literal('')]), shareImage: image, favicon: image, index: z.boolean(),
  }),
  consultation: z.object({
    online: z.boolean(), success: z.string().min(1).max(240),
  }),
  contactPage: contactPageSchema.default(initialContactPage),
  aboutPage: aboutPageSchema.default(initialAboutPage),
  caseStudiesPage: caseStudiesPageSchema.default(() => structuredClone(initialCaseStudiesPage)),
  reviews: reviewsSchema.default(()=>structuredClone(initialReviews)),
  blog: blogSchema.default(()=>structuredClone(initialBlog)),
  tracking: trackingSchema,
  servicePages: servicePagesSchema.default(defaultServicePages),
}).superRefine((site, ctx) => {
  if (Object.keys(site.fields).length > Object.keys(fields).length) {
    ctx.addIssue({ code: 'custom', path: ['fields'], message: 'Too many content fields.' });
  }
  for (const [key, value] of Object.entries(site.fields)) {
    const spec = Object.hasOwn(fields, key) ? fields[key] : undefined;
    const kindValid = spec?.kind === 'text' || (spec?.kind === 'image' ? image.safeParse(value).success : link.safeParse(value).success);
    if (!spec || !kindValid || (key.endsWith('.action') && !/^mailto:[^?&#\s]+@[^?&#\s]+$/i.test(value))) {
      ctx.addIssue({ code: 'custom', path: ['fields', key], message: 'This field has an invalid value.' });
    }
  }
  if (new Set(site.layout.map((item) => item.id)).size !== Object.keys(sections).length ||
      site.layout.some((item) => !Object.hasOwn(sections, item.id))) {
    ctx.addIssue({ code: 'custom', path: ['layout'], message: 'Include each original section exactly once.' });
  }
  if (new Set(site.blocks.map((item) => item.id)).size !== site.blocks.length) {
    ctx.addIssue({ code: 'custom', path: ['blocks'], message: 'Block IDs must be unique.' });
  }
  for (const key of Object.keys(site.appearance.colors)) {
    const [id, shade, token, extra] = key.split('.');
    if (extra !== undefined || !theme.safeParse(id).success || !mode.safeParse(shade).success || !paletteTokens.includes(token)) {
      ctx.addIssue({ code: 'custom', path: ['appearance', 'colors', key], message: 'Unknown palette token.' });
    }
  }
});

export type Site = z.infer<typeof siteSchema>;
const publicContactEmail=z.email();

export function withPublicContactEmail(site:Site, address:string|null) {
  if (!address||!publicContactEmail.safeParse(address).success) return site;
  const mailto='mailto:'+address;
  if (!link.safeParse(mailto).success) return site;
  return {...site,fields:{...site.fields,...Object.fromEntries(contactEmailLinks.map((key)=>[key,mailto]))}};
}

export const initialSite: Site = {
  fields: {},
  servicePages: defaultServicePages,
  layout: Object.keys(sections).map((id) => ({ id, enabled: true })),
  blocks: [],
  appearance: { theme: 'cobalt', mode: 'light', design:'original', switcher: true, tintLogo: true, bodyFont: 'dm-sans', headingFont: 'theme', colors: {} },
  seo: {
    title: "Raisul's Marketing Lab — ROI-Focused Growth",
    description: "Raisul's Marketing Lab helps E-commerce, B2B and B2C businesses grow with strategic Meta and Google advertising, advanced tracking and conversion-focused optimization.",
    canonical: '', favicon: '', shareImage: '', index: true,
  },
  consultation: { online: true, success: 'Your enquiry has been received. Thank you for getting in touch.' },
  contactPage: initialContactPage,
  aboutPage: initialAboutPage,
  caseStudiesPage: structuredClone(initialCaseStudiesPage),
  reviews: structuredClone(initialReviews),
  blog: structuredClone(initialBlog),
  tracking: { pageViews:true, analytics: false, ga4: '', gtm: '', pixel: '', channelMode: 'direct', consentVersion: 1, retentionDays: 90 },
};

export function withSiteDefaults(site: Site): Site {
  const servicePages={...(site.servicePages||defaultServicePages)};
  for (const slug of serviceSlugs) {
    const page=servicePages[slug];
    servicePages[slug]={...page,headings:page.headings??initialServiceHeadings,sectionOrder:orderedPageSections(serviceSectionIds,page.sectionOrder)};
  }
  const aboutPage=site.aboutPage??initialAboutPage;
  const contactPage=upgradeContactPage(site.contactPage) as ContactPage|undefined;
  return {
    ...site,servicePages,aboutPage:{...aboutPage,ai:aboutPage.ai??structuredClone(initialAboutAi),sectionOrder:orderedPageSections(aboutSectionIds,aboutPage.sectionOrder)},
    caseStudiesPage:withCaseStudiesDefaults(site.caseStudiesPage),
    tracking:{...site.tracking,pageViews:site.tracking.pageViews??true},
    blog:withBlogDefaults(site.blog),
    layout:withReviewsLayout(site.layout),reviews:site.reviews??structuredClone(initialReviews),
    contactPage:{...initialContactPage,...contactPage,socials:{...initialContactPage.socials,...contactPage?.socials},
      questions:contactPage?.questions??structuredClone(initialContactPage.questions),
      bookingDetails:{...initialContactPage.bookingDetails,...contactPage?.bookingDetails},
      sectionOrder:orderedPageSections(contactSectionIds,contactPage?.sectionOrder)},
    appearance:{...site.appearance,design:'original'},
  };
}

export const leadSchema = z.object({
  id: z.uuid(), name: z.string().trim().min(2).max(80), email: z.email().max(120),
  website: z.union([z.literal(''), originUrl]).default(''), service: z.string().trim().min(1).max(120),
  subject: z.string().trim().max(180).refine((value)=>!/\p{Cc}/u.test(value),'Use a single line for the subject.').default(''),
  goal: z.string().trim().max(300).default(''), honey: z.string().max(250).default(''),
});
export const events = ['page_view', 'contact_click', 'whatsapp_click', 'portfolio_view', 'lead_submit'] as const;
export const eventSchema = z.object({
  event: z.enum(events), context: z.string().max(120).regex(/^(?:[a-z0-9_-]*|blog\/[a-z0-9-]+)$/).default(''),
  campaign: z.string().max(64).regex(/^[a-zA-Z0-9_.-]*$/).default(''),
  viewId:z.uuid().optional(),
});
export const roles = ['admin', 'editor', 'analyst'] as const;
export type Role = typeof roles[number];
export type User = { id: number; email: string; name: string; role: Role; permissions: Permission[] };
export const leadStates = ['new', 'contacted', 'qualified', 'closed', 'spam', 'read', 'pending', 'resolved'] as const;

export function palettesFor(appearance: Site['appearance']) {
  const result = structuredClone(palettes);
  for (const [key, value] of Object.entries(appearance.colors)) {
    const [themeId, shade, token] = key.split('.') as [string, 'light' | 'dark', string];
    const selected = result[themeId].modes[shade];
    selected.colors[token] = value;
    selected.values[`--${token}-rgb`] = value.slice(1).match(/../g)!.map((channel) => parseInt(channel, 16)).join(' ');
  }
  return result;
}
