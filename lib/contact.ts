import { z } from 'zod';
import { editableImage, originUrl } from './urls';
import { initialPageSections, pageSectionsSchema } from './page-sections';

const label = z.string().trim().min(1).max(120);
export const bookingTimeZone = 'Asia/Dhaka';
export const bookingTimeZoneLabel = 'Bangladesh time (UTC+6)';
export const contactSectionIds = ['page', 'channels', 'socials', 'booking'] as const;
const questionId = z.string().regex(/^[a-z][a-z0-9-]{0,59}$/);
export const bookingQuestionTypes = ['text','textarea','select','checkboxes'] as const;
export const bookingQuestionSchema = z.object({
  id:questionId, label:z.string().trim().min(1).max(180), type:z.enum(bookingQuestionTypes), required:z.boolean(),
  options:z.array(z.string().trim().min(1).max(75)).max(12).optional(),
}).superRefine((question,context)=>{
  if ((question.type==='select'||question.type==='checkboxes') &&
    (!question.options || question.options.length<2 || new Set(question.options).size!==question.options.length)) {
    context.addIssue({code:'custom',path:['options'],message:'Enter at least two different answer choices.'});
  }
});
export type BookingQuestion = z.infer<typeof bookingQuestionSchema>;
export type BookingAnswer = { id:string; label:string; value:string };
export type BookingInput = Record<string,string|string[]>;

const legacyQuestions:BookingQuestion[] = [
  {id:'business-goal',label:'What is the main challenge or goal you want to discuss?',type:'textarea',required:true},
  {id:'monthly-budget',label:'What is your approximate monthly advertising budget?',type:'text',required:false},
  {id:'start-timeline',label:'When would you like to get started?',type:'text',required:false},
];
export const initialBookingQuestions:BookingQuestion[] = [
  {id:'business-goal',label:'What are your business goals?',type:'checkboxes',required:true,
    options:['Sales','Leads','Appointment booking','Sign-ups or subscriptions','More walk-in customers','Calls','Website traffic','Brand awareness']},
  {id:'monthly-budget',label:'What is your monthly ad spend budget?',type:'select',required:true,
    options:['Under $1,000','$1K–$5K','$5K–$10K','$10K–$15K','$15K–$20K','$20K–$30K','$30K–$50K','$50K+']},
  {id:'decision-maker',label:'Are you the decision maker for this business?',type:'select',required:true,options:['Yes','No']},
];
const legacyChannels=['Google Ads','Facebook and Instagram Ads','Other paid ads','No active ads'];
const initialChannels=['Facebook Ads','Google Ads','Conversion Tracking','Other or not sure yet'];

export const bookingQuestionsSchema = z.array(bookingQuestionSchema).max(8).refine((items)=>new Set(items.map((item)=>item.id)).size===items.length,'Question IDs must be unique.');
export const bookingAnswersSchema = z.record(questionId,z.union([
  z.string().trim().max(1000), z.array(z.string().trim().min(1).max(75)).max(12),
])).default({});
export const initialBookingDetails = {
  host:'Raisul Islam',
  title:'Get a free consultation',
  description:'I offer a free ad campaign audit or a 30-minute consultation to help you grow your business.',
  meetingNote:'Online meeting details are shared after confirmation.',
  calendarHeading:'Select a date and time',
  detailsHeading:'Enter your details',
  phoneLabel:'Phone number',
  websiteLabel:'Website or Facebook page link',
  platformLabel:'Which platforms do you need help with?',
  confirmLabel:'Schedule consultation',
  requirePhone:true,
  showService:false,
};
const bookingDetailsSchema = z.object({
  host:z.string().trim().max(120), title:label, description:z.string().trim().min(1).max(420),
  meetingNote:label, calendarHeading:label, detailsHeading:label, phoneLabel:label, websiteLabel:label,
  platformLabel:label, confirmLabel:label, requirePhone:z.boolean(), showService:z.boolean(),
}).default(initialBookingDetails);

export function validBookingPhone(value:string) {
  const digits=value.replace(/[^\d]/g,'');
  return /^\+?[\d ().-]+$/.test(value) && digits.length>=7 && digits.length<=15;
}
export function bookingWebsite(value:string) {
  const trimmed=value.trim();
  if (!trimmed) return '';
  const result=originUrl.safeParse(trimmed.includes('://')?trimmed:'https://'+trimmed);
  const url=result.success?new URL(result.data):null;
  if (!url || !url.hostname.includes('.') || url.href.length>500) throw new Error('Enter a valid website or Facebook page link.');
  return url.href;
}
export function validBookingTimeZone(value:string) {
  if (value.toLowerCase() === 'factory' || !/^[a-z][a-z0-9._+-]*(?:\/[a-z0-9._+-]+)*$/i.test(value)) return false;
  try { new Intl.DateTimeFormat('en',{timeZone:value});return true; } catch {return false;}
}
export const visitorTimeZoneSchema = z.string().trim().max(100).refine(validBookingTimeZone,'Choose a valid IANA time zone.').default(bookingTimeZone);
export function snapshotBookingAnswers(questions:readonly BookingQuestion[],values:BookingInput):BookingAnswer[] {
  if (Object.keys(values).some((id)=>!questions.some((question)=>question.id===id))) throw new Error('The consultation questions changed. Refresh the page before continuing.');
  return questions.flatMap((question)=>{
    const entry=Object.hasOwn(values,question.id)?values[question.id]:undefined;
    let value='';
    if (question.type==='checkboxes') {
      if (entry!==undefined && !Array.isArray(entry)) throw new Error('Select your answers for '+question.label);
      const selected=new Set(entry);
      const choices=(question.options??[]).filter((option)=>selected.has(option));
      if (choices.length!==selected.size) throw new Error('Choose from the available options for '+question.label);
      value=choices.join(', ');
    } else {
      if (Array.isArray(entry)) throw new Error('Enter one answer for '+question.label);
      value=(entry??'').trim();
      if (value && question.type==='select' && !question.options?.includes(value)) {
        throw new Error('Choose from the available options for '+question.label);
      }
    }
    if (question.required&&!value) throw new Error('Please answer: '+question.label);
    return value?[{id:question.id,label:question.label,value}]:[];
  });
}
function bookingDayFormatter(timeZone:string) {
  return new Intl.DateTimeFormat('en',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
}
function dayKey(formatter:Intl.DateTimeFormat,date:Date) {
  const parts=formatter.formatToParts(date);
  return ['year','month','day'].map((type)=>parts.find((part)=>part.type===type)!.value).join('-');
}
export function bookingDayKey(slot:string,timeZone:string) {
  return dayKey(bookingDayFormatter(timeZone),new Date(slot));
}
export function groupBookingSlots(slots:readonly string[],timeZone:string) {
  if (!slots.length) return [];
  const groups=new Map<string,{key:string;label:string;slots:string[]}>();
  const formatter=bookingDayFormatter(timeZone);
  const label=new Intl.DateTimeFormat('en-GB',{timeZone,weekday:'long',day:'numeric',month:'short',year:'numeric'});
  for (const slot of slots) {
    const date=new Date(slot);
    const key=dayKey(formatter,date);
    if (!groups.has(key)) groups.set(key,{key,label:label.format(date),slots:[]});
    groups.get(key)!.slots.push(slot);
  }
  return [...groups.values()];
}
export function bookingTimeFormatter(timeZone:string,hour12=true) {
  return new Intl.DateTimeFormat('en-GB',{timeZone,hour:'numeric',minute:'2-digit',hour12,timeZoneName:'short'});
}
export function formatBookingTime(slot:string,timeZone:string,hour12=true) {
  return bookingTimeFormatter(timeZone,hour12).format(new Date(slot));
}
export function formatBookingDateTime(slot:string,timeZone:string,hour12=true) {
  return new Intl.DateTimeFormat('en-GB',{timeZone,weekday:'long',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12,timeZoneName:'short'}).format(new Date(slot));
}
const socialUrl = z.union([originUrl, z.literal('')]).default('');
export const socialPlatforms = { facebook:'Facebook', linkedin:'LinkedIn', instagram:'Instagram', twitter:'X (Twitter)' } as const;
export const initialSocials = { facebook:'', linkedin:'', instagram:'', twitter:'' };
const contactFieldsSchema = z.object({
  eyebrow: label, title: label, intro: z.string().trim().min(1).max(420),
  detailLink: label, bookingPrompt: label, backgroundImage: editableImage,
  socialHeading: label.default('Find me online'),
  socials: z.object({ facebook:socialUrl, linkedin:socialUrl, instagram:socialUrl, twitter:socialUrl }).default(initialSocials),
  channels: z.array(label).min(1).max(12),
  questions: bookingQuestionsSchema.default(initialBookingQuestions),
  bookingDetails: bookingDetailsSchema,
  sectionOrder: pageSectionsSchema(contactSectionIds),
  whatsapp: z.object({
    visible: z.boolean(), avatar: editableImage, title: label, bookingTitle: label,
    status: z.string().max(90), response: z.string().max(90), button: label,
  }),
  schedule: z.object({
    enabled: z.boolean(),
    days: z.array(z.number().int().min(0).max(6)).max(7),
    startHour: z.number().int().min(0).max(23),
    endHour: z.number().int().min(1).max(24),
  }).refine((schedule)=>schedule.startHour<schedule.endHour && (!schedule.enabled||schedule.days.length>0),
    'Choose working days and an end time after the start time.'),
});
export type ContactPage = z.infer<typeof contactFieldsSchema>;

export function upgradeContactPage(input:unknown) {
  if (!input || typeof input!=='object' || 'bookingDetails' in input) return input;
  const page=input as Partial<ContactPage>;
  const usesDefaultQuestions=Array.isArray(page.questions) && page.questions.length===legacyQuestions.length &&
    page.questions.every((question,index)=>{
      const original=legacyQuestions[index];
      return question?.id===original.id && question.label===original.label &&
        question.type===original.type && question.required===original.required;
    });
  const usesDefaultChannels=Array.isArray(page.channels) && page.channels.length===legacyChannels.length &&
    page.channels.every((channel,index)=>channel===legacyChannels[index]);
  return {
    ...page,
    questions:usesDefaultQuestions?initialBookingQuestions:page.questions,
    channels:usesDefaultChannels?initialChannels:page.channels,
    bookingDetails:initialBookingDetails,
  };
}

export const contactPageSchema=z.preprocess(upgradeContactPage,contactFieldsSchema);

export const initialContactPage:ContactPage = {
  eyebrow:'Contact',
  title:'Let’s talk about growing your business.',
  intro:'Choose a time in your time zone, then share a few details about your ads, tracking or growth goals.',
  detailLink:'More contact options and call times',
  bookingPrompt:'or send the form and book a call',
  backgroundImage:'',
  socialHeading:'Find me online', socials:initialSocials,
  channels:initialChannels,
  questions:initialBookingQuestions,
  bookingDetails:initialBookingDetails,
  sectionOrder:initialPageSections(contactSectionIds),
  whatsapp:{
    visible:true, avatar:'/assets/optimized/portrait-320.webp', title:'Chat on WhatsApp',
    bookingTitle:'Fastest: message me on WhatsApp', status:'Available now', response:'Replies in ~5 min', button:'Chat now',
  },
  schedule:{enabled:true,days:[0,1,2,3,4],startHour:10,endHour:16},
};
