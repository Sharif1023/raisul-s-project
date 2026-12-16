'use client';
import { useState } from 'react';
import { caseStudiesKey } from '../../lib/case-studies';
import { can } from '../../lib/permissions';
import { isServiceSlug, serviceNames } from '../../lib/service-model';
import type { Site, User } from '../../lib/site';
import { ContactEditor } from './contact-editor';
import { WebsiteEditor, type HomeEditorTab } from './editor';

import { EnquiryEmailEditor } from './enquiry-email';
import { ServiceEditor } from './services';
import { VisualEditor } from './visual-editor';
import { AboutEditor } from './about-editor';
import { BlogEditor } from './blog-editor';
import { CaseStudiesEditor } from './case-studies-editor';
import { ReviewsEditor } from './reviews-editor';
import { allowedModes, contentSelection, modeLabels, pages, type ContentPage, type ContentSelection } from './content-selection';
export { contentSelection };
export type { ContentPage, ContentSelection };

export function ContentWorkspace({site,change,user,disabled,selection,onSelect,openEmailSettings}:{
  site:Site;change:(site:Site)=>void;user:User;disabled:boolean;
  selection:ContentSelection;onSelect:(selection:ContentSelection)=>void;openEmailSettings?:()=>void;
}) {
  const {page,mode}=selection;
  const [workPage,setWorkPage]=useState<ContentPage>();
  const [homeTab,setHomeTab]=useState<HomeEditorTab>('fields');
  const modes=allowedModes(user,page);
  const canEditContent=can(user,'content');
  const canEditSeo=can(user,'seo');
  function editReviews() {
    onSelect({page:'home',mode:'reviews'});
  }
  return <div className="rml-stack">
    <section className="rml-panel rml-content-toolbar">
      <label>Editing page<select aria-label="Editing page" value={page} disabled={disabled} onChange={(event)=>{
        setWorkPage(undefined);
        setHomeTab('fields');
        onSelect(contentSelection(user,event.target.value,mode));
      }}>
        {pages.filter((option)=>allowedModes(user,option).length).map((option)=><option key={option} value={option}>
          {option==='home'?'Home':option==='about'?'About':option==='blog'?'Blog':option==='contact'?'Contact':option===caseStudiesKey?'Case Studies':serviceNames[option]}
        </option>)}
      </select></label>
      <div className="rml-tabs rml-content-modes" aria-label="Editing mode">
        {modes.map((option)=><button type="button" aria-pressed={option===mode} key={option} disabled={disabled}
          onClick={()=>{setWorkPage(undefined);onSelect({page,mode:option});}}>{modeLabels[option]}</button>)}
      </div>
    </section>
    {mode==='email'&&<EnquiryEmailEditor openEmailSettings={openEmailSettings}/>}
    {mode==='visual'&&<VisualEditor site={site} change={change} user={user} disabled={disabled} page={page} openFields={(section)=>{
      if(page==='home'&&section==='reviews'){editReviews();return;}
      setWorkPage(section==='work'?page:undefined);
      setHomeTab(section==='footer'?'footer':'fields');
      onSelect({page,mode:'fields'});
    }}/>}
    {mode==='reviews'&&page==='home'&&canEditContent&&<ReviewsEditor site={site} change={change}/>}
    {mode==='fields'&&page==='home'&&canEditContent&&<WebsiteEditor site={site} change={change} activeTab={homeTab} onTabChange={setHomeTab}/>}
    {mode==='fields'&&page==='contact'&&<ContactEditor site={site} change={change}/>}
    {mode==='fields'&&page==='about'&&<AboutEditor site={site} change={change} canEditContent={canEditContent} canEditSeo={canEditSeo}/>}
    {mode==='fields'&&page==='blog'&&<BlogEditor site={site} change={change} disabled={disabled} canEditContent={canEditContent} canEditSeo={canEditSeo}/>}
    {mode==='fields'&&page===caseStudiesKey&&<CaseStudiesEditor site={site} change={change} canEditContent={canEditContent} canEditSeo={canEditSeo}/>}
    {mode==='fields'&&isServiceSlug(page)&&<ServiceEditor key={page} site={site} change={change} slug={page}
      initialTab={workPage===page?'work':'hero'} canEditContent={canEditContent} canEditSeo={canEditSeo}/>}
  </div>;
}
