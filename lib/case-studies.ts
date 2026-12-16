import { z } from 'zod';
import { initialPageSections, orderedPageSections, pageSectionsSchema } from './page-sections';
import { editableImage, editableLink, originUrl } from './urls';

export const caseStudiesKey = 'case-studies';
export const caseStudiesPath = '/' + caseStudiesKey;
export const caseStudySectionIds = ['hero', 'cases', 'contact'] as const;
export const caseStudyLimit = 24;
export const caseStudyMetricLimit = 6;

export const caseStudyIconLabels = {
  briefcase: 'Briefcase',
  shopping: 'Shopping bag',
  search: 'Search',
  analytics: 'Analytics chart',
} as const;

const homeProjectKeys = ['meta-ads', 'google-ads', 'web-analytics'] as const;
export const caseStudyHomeProjects = [
  { key: 'meta-ads', label: 'Meta Ads', legacyHref: 'https://raisulsmarketinglab.com/wp-content/uploads/2025/12/10x-ROAS-Facebook-Instagram-Ads-for-Ecommerce-Health-Beauty-1-scaled.jpg' },
  { key: 'google-ads', label: 'Google Ads', legacyHref: 'https://raisulsmarketinglab.com/wp-content/uploads/2025/12/B2B-Google-ads-ppc-serach-Pmax-Campaigng-2.jpg' },
  { key: 'web-analytics', label: 'Web Analytics', legacyHref: 'https://raisulsmarketinglab.com/wp-content/uploads/2025/12/GA4-and-Facebook-pixel-setup-by-GTM.jpg' },
] as const satisfies readonly { key: typeof homeProjectKeys[number]; label: string; legacyHref: string }[];

const label = z.string().trim().max(120);
const heading = z.string().trim().min(1).max(180);
const prose = z.string().trim().max(1800);
const caseId = z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const reservedAnchors = new Set(['case-studies-main', 'case-studies-title', 'case-contact-title', 'year']);
const imageFields = { image: editableImage, alt: z.string().trim().max(240), caption: label };
const legacyEvidenceSchema = z.object({ ...imageFields, linkLabel: label, href: editableLink });
const caseStudyImageSchema = z.object({ ...imageFields, id: caseId, fullImage: editableImage, viewLabel: label });

function upgradeCaseStudyImages(value: unknown) {
  if (!value || typeof value !== 'object' || 'images' in value || !('evidence' in value)) return value;
  const { evidence, ...study } = value;
  const legacy = legacyEvidenceSchema.safeParse(evidence);
  if (!legacy.success) return value;
  const { image, alt, caption, linkLabel, href } = legacy.data;
  return { ...study, images: image ? [{
    id: 'original', image, alt, caption, viewLabel: linkLabel, fullImage: editableImage.safeParse(href).success ? href : '',
  }] : [] };
}

const caseStudySchema = z.preprocess(upgradeCaseStudyImages, z.object({
  id: caseId,
  slug: z.string().trim().max(72).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens. Start with a letter.')
    .refine((slug) => !reservedAnchors.has(slug), 'That anchor is already used by the page.'),
  visible: z.boolean(),
  title: heading, category: label, context: label, icon: z.enum(Object.keys(caseStudyIconLabels) as (keyof typeof caseStudyIconLabels)[]),
  challengeLabel: label, challenge: prose, approachLabel: label, approach: prose, outcomeLabel: label, outcome: prose,
  metrics: z.array(z.object({ label, value: z.string().trim().max(60) })).max(caseStudyMetricLimit),
  images: z.array(caseStudyImageSchema).refine((images) => new Set(images.map(({ id }) => id)).size === images.length,
    'Image IDs in a case study must be unique.'),
  serviceLabel: label, serviceHref: editableLink,
}));

export const caseStudiesPageSchema = z.object({
  sectionOrder: pageSectionsSchema(caseStudySectionIds),
  title: heading, intro: z.string().trim().max(650), heroImage: editableImage,
  showJumpLinks: z.boolean(), jumpLabel: label, emptyMessage: z.string().trim().max(320),
  studies: z.array(caseStudySchema).max(caseStudyLimit),
  ctaTitle: heading, ctaBody: z.string().trim().max(650), ctaLabel: label, ctaHref: editableLink,
  homeLinkLabel: label, homeLinkHref: editableLink, mobileNavLabel: z.string().trim().max(32),
  homeProjects: z.record(z.enum(homeProjectKeys), z.union([caseId, z.literal('')])),
  seo: z.object({
    title: z.string().trim().min(1).max(150), description: z.string().trim().max(320),
    canonical: z.union([originUrl, z.literal('')]), shareImage: editableImage, index: z.boolean(),
  }),
}).superRefine((page, context) => {
  const ids = new Set<string>();
  const slugs = new Set<string>();
  page.studies.forEach(({ id, slug }, index) => {
    if (ids.has(id)) context.addIssue({ code: 'custom', path: ['studies', index, 'id'], message: 'Case study IDs must be unique.' });
    if (slugs.has(slug)) context.addIssue({ code: 'custom', path: ['studies', index, 'slug'], message: `The anchor “${slug}” is already used by another case study.` });
    ids.add(id);
    slugs.add(slug);
  });
  for (const [project, id] of Object.entries(page.homeProjects)) {
    if (id && !ids.has(id)) context.addIssue({ code: 'custom', path: ['homeProjects', project], message: 'Choose a case study on this page.' });
  }
});

export type CaseStudy = z.infer<typeof caseStudySchema>;
export type CaseStudyImage = z.infer<typeof caseStudyImageSchema>;
export type CaseStudiesPage = z.infer<typeof caseStudiesPageSchema>;

const caseStudyDefaults = {
  challengeLabel: 'Challenge', approachLabel: 'Approach', outcomeLabel: 'Reported results',
};

export const initialCaseStudiesPage: CaseStudiesPage = {
  sectionOrder: initialPageSections(caseStudySectionIds),
  title: 'Case Studies',
  intro: 'A closer look at how I approach e-commerce sales, B2B lead generation, and conversion tracking.',
  heroImage: '', showJumpLinks: true, jumpLabel: 'Jump to a case study', emptyMessage: 'New case studies will be added here.',
  studies: [
    {
      ...caseStudyDefaults,
      id: 'meta-ads', slug: 'meta-ads', visible: true, icon: 'shopping', category: 'Meta Ads', context: 'Health & beauty e-commerce',
      title: 'Growing sales for a health and beauty store',
      challenge: 'Generate more website purchases for a health and beauty store and understand which audiences drive sales efficiently.',
      approach: 'I ran separate campaigns for interest-based audiences, lookalikes, and retargeting, then compared website purchases and purchase ROAS across the groups.',
      outcome: 'Interest-based targeting drove the most purchases. The lookalike campaign had the highest purchase ROAS in the Meta Ads Manager report.',
      metrics: [{ value: '10.68×', label: 'Average purchase ROAS' }, { value: '2,648', label: 'Reported purchases' }],
      images: [{
        id: 'original', image: '/assets/service/meta-case-960.webp', caption: 'Meta Ads Manager', fullImage: '', viewLabel: '',
        alt: 'Meta Ads Manager report with purchases and return on ad spend by campaign.',
      }],
      serviceLabel: 'Explore Meta Ads', serviceHref: '/facebook-ads-2',
    },
    {
      ...caseStudyDefaults,
      id: 'google-ads', slug: 'google-ads', visible: true, icon: 'search', category: 'Google Ads', context: 'B2B lead generation',
      title: 'Generating B2B leads with Search and Performance Max',
      challenge: 'Reach people actively searching for a B2B offer and see which campaigns contribute to the account’s conversion goals.',
      approach: 'I ran branded Search separately from the main Search campaign, with a lead-focused Performance Max campaign alongside both.',
      outcome: 'The main Search campaign accounted for most of the conversion credit among the enabled campaigns shown in Google Ads.',
      metrics: [{ value: '548.47', label: 'Attributed conversions' }, { value: '7,788', label: 'Clicks' }],
      images: [{
        id: 'original', image: '/assets/service/google-case-960.webp', caption: 'Google Ads campaign report', fullImage: '', viewLabel: '',
        alt: 'Google Ads report listing Search and Performance Max campaigns with clicks and conversions.',
      }],
      serviceLabel: 'Explore Google Ads', serviceHref: '/google-ads',
    },
    {
      ...caseStudyDefaults,
      id: 'web-analytics', slug: 'web-analytics', visible: true, icon: 'analytics', category: 'Web Analytics', context: 'Lead funnel tracking',
      title: 'Tracking lead qualification with GA4 and Meta Pixel',
      challenge: 'Measure how visitors progress through a lead qualification survey, from the landing page to the qualification decision.',
      approach: 'I configured Google Tag Manager to send matching GA4 and Meta Pixel events for survey starts, question responses, contact details, and qualification outcomes.',
      outcomeLabel: 'What the setup measures',
      outcome: 'The setup gives the team a way to measure survey drop-off and report on qualified and unqualified responses separately.',
      metrics: [],
      images: [{
        id: 'original', image: '/assets/service/analytics-case-960.webp', caption: 'Google Tag Manager workspace', fullImage: '', viewLabel: '',
        alt: 'Google Tag Manager workspace showing GA4 and Meta Pixel tags for survey and qualification events.',
      }],
      serviceLabel: 'Explore Web Analytics', serviceHref: '/web-analytics',
    },
  ],
  ctaTitle: 'Have a similar project?', ctaBody: 'Tell me what you want to improve in your ads or conversion tracking.',
  ctaLabel: 'Book a consultation', ctaHref: '/contact',
  homeLinkLabel: 'View all case studies', homeLinkHref: caseStudiesPath, mobileNavLabel: 'Work',
  homeProjects: { 'meta-ads': 'meta-ads', 'google-ads': 'google-ads', 'web-analytics': 'web-analytics' },
  seo: {
    title: 'Case Studies | Raisul’s Marketing Lab',
    description: 'Explore Meta Ads, Google Ads, and web analytics case studies with campaign results and conversion tracking examples from Raisul’s Marketing Lab.',
    canonical: '', shareImage: '', index: true,
  },
};

export function withCaseStudiesDefaults(page?: CaseStudiesPage): CaseStudiesPage {
  if (!page) return structuredClone(initialCaseStudiesPage);
  return {
    ...page,
    sectionOrder: orderedPageSections(caseStudySectionIds, page.sectionOrder),
    studies: page.studies.map((study) => upgradeCaseStudyImages(study) as CaseStudy),
  };
}

export function newCaseStudyImage(): CaseStudyImage {
  return { id: crypto.randomUUID(), image: '', alt: '', caption: '', fullImage: '', viewLabel: '' };
}

export function newCaseStudy(): CaseStudy {
  const id = 'case-' + crypto.randomUUID();
  return {
    ...caseStudyDefaults,
    id, slug: id, visible: false, title: 'New case study', category: '', context: '', icon: 'briefcase',
    challenge: '', approach: '', outcome: '', metrics: [], images: [], serviceLabel: '', serviceHref: '',
  };
}

export function visibleCaseStudies(page: CaseStudiesPage) {
  return page.sectionOrder.some(({ id, enabled }) => id === 'cases' && enabled)
    ? page.studies.filter((study) => study.visible)
    : [];
}

export function caseStudiesHomeDestination(page: CaseStudiesPage, group: string | undefined, href: string | undefined): { href: string; study?: CaseStudy } | undefined {
  if (href === '#work' && (group === 'home' || group === 'header' || group === 'footer')) return { href: caseStudiesPath };
  if (group !== 'work' && group !== 'previous-work') return;
  const project = caseStudyHomeProjects.find((item) => item.legacyHref === href);
  if (!project) return;
  const study = visibleCaseStudies(page).find((item) => item.id === page.homeProjects[project.key]);
  return { href: study ? caseStudiesPath + '#' + study.slug : caseStudiesPath, study };
}
