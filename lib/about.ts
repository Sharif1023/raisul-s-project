import { z } from 'zod';
import { editableImage, editableLink, originUrl } from './urls';
import { initialPageSections,pageSectionsSchema } from './page-sections';

export const aboutSectionIds=['hero','story','expertise','process','contact'] as const;
const label=z.string().trim().min(1).max(120);
const heading=z.string().trim().min(1).max(180);
const card=z.object({title:z.string().trim().min(1).max(160),body:z.string().trim().min(1).max(1400)});

export const aboutAiProviders={
  chatgpt:{label:'ChatGPT',icon:'/assets/ai/openai.svg',url:'https://chatgpt.com/',query:'q'},
  claude:{label:'Claude',icon:'/assets/ai/claude-color.svg',url:'https://claude.ai/new',query:'q'},
  google:{label:'Google AI Mode',icon:'/assets/ai/google-color.svg',url:'https://www.google.com/search?udm=50',query:'q'},
} as const;
export const aboutAiProviderIds=['chatgpt','claude','google'] as const;
const aiProvider=z.object({enabled:z.boolean(),label,icon:editableImage});
const aboutAiSchema=z.object({
  enabled:z.boolean(),
  title:heading,
  prompt:z.string().trim().min(1).max(600),
  website:originUrl,
  providers:z.object({chatgpt:aiProvider,claude:aiProvider,google:aiProvider}),
});
type AboutAi=z.infer<typeof aboutAiSchema>;
export const initialAboutAi:AboutAi={
  enabled:true,
  title:'Ask AI about Raisul',
  prompt:'Explain who this person is, what services they offer, and how they help businesses grow. Use the website as your primary source and cite the relevant pages.',
  website:'https://raisulsmarketinglab.com/',
  providers:{
    chatgpt:{enabled:true,label:aboutAiProviders.chatgpt.label,icon:aboutAiProviders.chatgpt.icon},
    claude:{enabled:true,label:aboutAiProviders.claude.label,icon:aboutAiProviders.claude.icon},
    google:{enabled:true,label:aboutAiProviders.google.label,icon:aboutAiProviders.google.icon},
  },
};

export function aboutAiPrompt(page:Pick<AboutPage,'name'|'role'|'ai'>) {
  return page.ai.prompt+'\n\nSubject: '+page.name+' — '+page.role+'\nWebsite: '+page.ai.website;
}

export function aboutAiUrl(provider:(typeof aboutAiProviderIds)[number],prompt:string) {
  const {url,query}=aboutAiProviders[provider];
  const destination=new URL(url);
  destination.searchParams.set(query,prompt);
  return destination.href;
}

export const aboutPageSchema=z.object({
  sectionOrder:pageSectionsSchema(aboutSectionIds),
  eyebrow:label,title:heading,intro:z.string().trim().min(1).max(650),
  image:editableImage,imageAlt:z.string().max(240),name:label,role:heading,
  storyTitle:heading,storyBody:z.string().trim().min(1).max(6000),
  ai:aboutAiSchema.default(()=>structuredClone(initialAboutAi)),
  stats:z.array(z.object({value:z.string().trim().min(1).max(60),label})).max(6),
  expertiseTitle:heading,expertiseIntro:z.string().trim().max(650),expertise:z.array(card).max(6),
  processTitle:heading,processIntro:z.string().trim().max(650),process:z.array(card).max(6),
  ctaTitle:heading,ctaBody:z.string().trim().min(1).max(650),ctaLabel:label,ctaHref:editableLink,
  homeLinkLabel:label,
  seo:z.object({
    title:z.string().trim().min(1).max(150),description:z.string().trim().min(1).max(320),
    canonical:z.union([originUrl,z.literal('')]),shareImage:editableImage,index:z.boolean(),
  }),
});
export type AboutPage=z.infer<typeof aboutPageSchema>;

// The biography, working framework and figures come from the existing homepage.
export const initialAboutPage:AboutPage={
  sectionOrder:initialPageSections(aboutSectionIds),
  eyebrow:'About me',
  title:'A Growth Strategist Who Looks Beyond Ads.',
  intro:'I help e-commerce, B2B and B2C businesses connect strategic advertising with reliable measurement and a clear focus on business growth.',
  image:'/assets/optimized/portrait-960.webp',imageAlt:'Portrait of Raisul',
  name:'Raisul',role:'Business Development Strategist & Media Buying Expert',
  storyTitle:'A business-first approach to growth',
  storyBody:"I am a Business Development Strategist and Media Buying Expert, helping e-commerce, B2B and B2C businesses scale their sales and leads through strategic advertising.\nMy approach combines Meta Ads, Google Ads, Google Tag Manager and Google Analytics 4 to ensure accurate conversion tracking and better data-driven decisions.\nThe goal is simple: focus on your business's Return on Investment, not just advertising metrics.",
  ai:structuredClone(initialAboutAi),
  stats:[
    {value:'5+',label:'Years experience'},
    {value:'100+',label:'Brands managed'},
    {value:'ROI',label:'First approach'},
  ],
  expertiseTitle:'Strategy, advertising and measurement',
  expertiseIntro:'Bring your campaigns and conversion data into one connected growth strategy.',
  expertise:[
    {title:'Meta Ads',body:'Connect audience research, creative and conversion tracking to campaigns built around sales and enquiries.'},
    {title:'Google Ads',body:'Plan and optimize campaigns around customer intent, meaningful conversion actions and business goals.'},
    {title:'Web analytics & tracking',body:'Use Google Tag Manager and Google Analytics 4 to measure meaningful actions and guide better decisions.'},
  ],
  processTitle:'How I approach your growth',
  processIntro:'Attract the right audience. Measure the actions that matter. Optimize for business performance.',
  process:[
    {title:'Attract',body:'Reach the right audience with strategic advertising and messaging aligned with your offer.'},
    {title:'Measure',body:'Track meaningful conversions so campaign decisions start with dependable data.'},
    {title:'Optimize',body:'Use the results to refine campaigns and improve business performance.'},
  ],
  ctaTitle:'Let’s work on your next stage of growth.',
  ctaBody:'Tell me about your business, current campaigns and the outcome you want to improve.',
  ctaLabel:'Let’s work together',ctaHref:'/contact',homeLinkLabel:'More about me',
  seo:{
    title:'About Raisul | Raisul’s Marketing Lab',
    description:'Meet Raisul, a business development strategist and media buying expert connecting Meta Ads, Google Ads and accurate conversion tracking with business growth.',
    canonical:'',shareImage:'/assets/optimized/portrait-960.webp',index:true,
  },
};
