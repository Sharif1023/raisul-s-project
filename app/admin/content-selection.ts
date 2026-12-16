import { can } from '../../lib/permissions';
import { caseStudiesKey } from '../../lib/case-studies';
import { isServiceSlug, serviceSlugs } from '../../lib/service-model';
import type { User } from '../../lib/site';

export const pages=['home','about',...serviceSlugs,caseStudiesKey,'blog','contact'] as const;
export type ContentPage=typeof pages[number];
type ContentMode='visual'|'fields'|'reviews'|'email';
export type ContentSelection={page:ContentPage;mode:ContentMode};
export const modeLabels={visual:'Visual editor',fields:'Page fields',reviews:'Client reviews',email:'Email notifications'} as const;

function canPreview(user:User) { return can(user,'content','appearance','publish'); }
export function allowedModes(user:User,page:ContentPage):ContentMode[] {
  const modes:ContentMode[]=[];
  if (canPreview(user)) modes.push('visual');
  if (can(user,'content')||((page==='about'||page==='blog'||page===caseStudiesKey||isServiceSlug(page))&&can(user,'seo'))) modes.push('fields');
  if (page==='home'&&can(user,'content')) modes.push('reviews');
  if (page==='contact'&&user.role==='admin') modes.push('email');
  return modes;
}
export function contentSelection(user:User,page?:string,mode?:string):ContentSelection {
  if(page==='footer') {page='home';mode='fields';}
  const available=pages.filter((option)=>allowedModes(user,option).length);
  const selected=available.find((option)=>option===page)??available[0]??'home';
  const modes=allowedModes(user,selected);
  return {page:selected,mode:modes.find((option)=>option===mode)??modes[0]??'visual'};
}

