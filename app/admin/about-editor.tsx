'use client';
import { useState } from 'react';
import { aboutAiProviderIds, aboutAiProviders, aboutSectionIds,type AboutPage } from '../../lib/about';
import { PageSectionEditor } from './page-section-editor';
import type { Site } from '../../lib/site';
import { ImageInput } from './image-input';

export const aboutEditorSections = {
  hero:'Page introduction',stats:'Experience highlights',story:'My story',expertise:'Expertise',process:'Working process',contact:'Contact invitation',
} as const;
export type AboutEditorSection = keyof typeof aboutEditorSections;

export function AboutEditor({site,change,section,canEditContent,canEditSeo}:{
  site:Site;change:(site:Site)=>void;section?:AboutEditorSection;canEditContent:boolean;canEditSeo:boolean;
}) {
  const [activeTab,setTab]=useState<'content'|'seo'>('content');
  const page=site.aboutPage;
  const tab=canEditContent?(canEditSeo&&activeTab==='seo'?'seo':'content'):'seo';
  const update=(patch:Partial<AboutPage>)=>change({...site,aboutPage:{...page,...patch}});
  const seo=(patch:Partial<AboutPage['seo']>)=>update({seo:{...page.seo,...patch}});
  const ai=(patch:Partial<AboutPage['ai']>)=>update({ai:{...page.ai,...patch}});
  const show=(area:AboutEditorSection)=>canEditContent&&tab==='content'&&(!section||section===area);
  function move(group:'stats'|'expertise'|'process',index:number,delta:number) {
    const items=[...page[group]];
    [items[index],items[index+delta]]=[items[index+delta],items[index]];
    update({[group]:items});
  }
  if(!canEditContent&&!canEditSeo)return null;
  return <div className="rml-stack">
    {!section&&<nav className="rml-tabs" aria-label="About page settings">
      {canEditContent&&<button type="button" aria-pressed={tab==='content'} onClick={()=>setTab('content')}>Page content</button>}
      {canEditSeo&&<button type="button" aria-pressed={tab==='seo'} onClick={()=>setTab('seo')}>Page SEO</button>}
    </nav>}
    {!section&&canEditContent&&tab==='content'&&<PageSectionEditor ids={aboutSectionIds} labels={{hero:'Introduction and highlights',story:'My story',expertise:'Expertise',process:'Working process',contact:'Contact invitation'}}
      value={page.sectionOrder} onChange={(sectionOrder)=>update({sectionOrder})}/>}
    {show('hero')&&<section className="rml-panel rml-stack">
      <h2>About page introduction</h2>
      <label>Page label<input value={page.eyebrow} maxLength={120} onChange={(event)=>update({eyebrow:event.target.value})}/></label>
      <label>Main heading<input value={page.title} maxLength={180} onChange={(event)=>update({title:event.target.value})}/></label>
      <label>Introduction<textarea value={page.intro} rows={3} maxLength={650} onChange={(event)=>update({intro:event.target.value})}/></label>
      <div className="rml-grid">
        <ImageInput label="About portrait" value={page.image} onChange={(image)=>update({image})}/>
        <label>Portrait description<input value={page.imageAlt} maxLength={240} onChange={(event)=>update({imageAlt:event.target.value})}/></label>
        <label>Name<input value={page.name} maxLength={120} onChange={(event)=>update({name:event.target.value})}/></label>
        <label>Role<input value={page.role} maxLength={180} onChange={(event)=>update({role:event.target.value})}/></label>
      </div>
      <label>Link text on the home page<input value={page.homeLinkLabel} maxLength={120} onChange={(event)=>update({homeLinkLabel:event.target.value})}/></label>
    </section>}
    {show('story')&&<section className="rml-panel rml-stack">
      <h2>Ask AI links</h2>
      <label className="rml-inline"><input type="checkbox" checked={page.ai.enabled} onChange={(event)=>ai({enabled:event.target.checked})}/> Show AI links on the About page</label>
      <label>AI links heading<input value={page.ai.title} maxLength={180} onChange={(event)=>ai({title:event.target.value})}/></label>
      <label>Website included in the prompt<input value={page.ai.website} maxLength={500} onChange={(event)=>ai({website:event.target.value.trim()})}/></label>
      <label>AI prompt instructions<textarea value={page.ai.prompt} maxLength={600} rows={3} onChange={(event)=>ai({prompt:event.target.value})}/></label>
      <div className="rml-grid">{aboutAiProviderIds.map((id)=>{
        const provider=page.ai.providers[id];
        const changeProvider=(patch:Partial<typeof provider>)=>ai({providers:{...page.ai.providers,[id]:{...provider,...patch}}});
        const name=aboutAiProviders[id].label;
        return <fieldset key={id} className="rml-field rml-stack">
          <legend>{name}</legend>
          <label className="rml-inline"><input type="checkbox" checked={provider.enabled} onChange={(event)=>changeProvider({enabled:event.target.checked})}/> Show {name}</label>
          <label>{name} button text<input value={provider.label} maxLength={120} onChange={(event)=>changeProvider({label:event.target.value})}/></label>
          <ImageInput label={name+' icon'} value={provider.icon} onChange={(icon)=>changeProvider({icon})}/>
        </fieldset>;
      })}</div>
    </section>}
    {show('stats')&&<section className="rml-panel rml-stack">
      <h2>Experience highlights</h2>
      {page.stats.map((item,index)=><div className="rml-field" key={index}>
        <label>Value<input value={item.value} maxLength={60} onChange={(event)=>update({stats:page.stats.map((row,i)=>i===index?{...row,value:event.target.value}:row)})}/></label>
        <label>Label<input value={item.label} maxLength={120} onChange={(event)=>update({stats:page.stats.map((row,i)=>i===index?{...row,label:event.target.value}:row)})}/></label>
        <div className="rml-actions">
          <button type="button" disabled={index===0} onClick={()=>move('stats',index,-1)}>Move up</button>
          <button type="button" disabled={index===page.stats.length-1} onClick={()=>move('stats',index,1)}>Move down</button>
          <button type="button" className="rml-danger" onClick={()=>update({stats:page.stats.filter((_,i)=>i!==index)})}>Remove highlight</button>
        </div>
      </div>)}
      <div><button type="button" disabled={page.stats.length>=6} onClick={()=>update({stats:[...page.stats,{value:'New highlight',label:'Describe your experience'}]})}>Add highlight</button></div>
    </section>}
    {show('story')&&<section className="rml-panel rml-stack">
      <h2>My story</h2>
      <label>Story heading<input value={page.storyTitle} maxLength={180} onChange={(event)=>update({storyTitle:event.target.value})}/></label>
      <label>My story<textarea value={page.storyBody} rows={8} maxLength={6000} onChange={(event)=>update({storyBody:event.target.value})}/></label>
      <p className="rml-muted">Start a new line for each paragraph.</p>
    </section>}
    {(['expertise','process'] as const).map((group)=>show(group)&&<section className="rml-panel rml-stack" key={group}>
      <h2>{aboutEditorSections[group]}</h2>
      <label>Section heading<input value={page[group+'Title' as 'expertiseTitle'|'processTitle']} maxLength={180} onChange={(event)=>update({[group+'Title']:event.target.value})}/></label>
      <label>Section introduction<textarea value={page[group+'Intro' as 'expertiseIntro'|'processIntro']} rows={3} maxLength={650} onChange={(event)=>update({[group+'Intro']:event.target.value})}/></label>
      {page[group].map((item,index)=><div className="rml-field" key={index}>
        <label>Heading<input value={item.title} maxLength={160} onChange={(event)=>update({[group]:page[group].map((row,i)=>i===index?{...row,title:event.target.value}:row)})}/></label>
        <label>Description<textarea value={item.body} maxLength={1400} rows={3} onChange={(event)=>update({[group]:page[group].map((row,i)=>i===index?{...row,body:event.target.value}:row)})}/></label>
        <div className="rml-actions">
          <button type="button" disabled={index===0} onClick={()=>move(group,index,-1)}>Move up</button>
          <button type="button" disabled={index===page[group].length-1} onClick={()=>move(group,index,1)}>Move down</button>
          <button type="button" className="rml-danger" onClick={()=>update({[group]:page[group].filter((_,i)=>i!==index)})}>Remove item</button>
        </div>
      </div>)}
      <div><button type="button" disabled={page[group].length>=6} onClick={()=>update({[group]:[...page[group],{title:'New item',body:'Describe this part of your work.'}]})}>Add item</button></div>
    </section>)}
    {show('contact')&&<section className="rml-panel rml-stack">
      <h2>Contact invitation</h2>
      <label>Heading<input value={page.ctaTitle} maxLength={180} onChange={(event)=>update({ctaTitle:event.target.value})}/></label>
      <label>Text<textarea value={page.ctaBody} maxLength={650} rows={3} onChange={(event)=>update({ctaBody:event.target.value})}/></label>
      <label>Button label<input value={page.ctaLabel} maxLength={120} onChange={(event)=>update({ctaLabel:event.target.value})}/></label>
      <label>Button destination<input value={page.ctaHref} maxLength={1800} onChange={(event)=>update({ctaHref:event.target.value})}/></label>
    </section>}
    {!section&&tab==='seo'&&canEditSeo&&<section className="rml-panel rml-stack">
      <h2>About page SEO</h2>
      <label>Page title<input value={page.seo.title} maxLength={150} onChange={(event)=>seo({title:event.target.value})}/></label>
      <label>Meta description<textarea value={page.seo.description} maxLength={320} rows={3} onChange={(event)=>seo({description:event.target.value})}/></label>
      <label>Canonical URL<input value={page.seo.canonical} maxLength={500} placeholder="Default: site origin + /about" onChange={(event)=>seo({canonical:event.target.value})}/></label>
      <ImageInput label="Share image" value={page.seo.shareImage} onChange={(shareImage)=>seo({shareImage})}/>
      <label className="rml-inline"><input type="checkbox" checked={page.seo.index} onChange={(event)=>seo({index:event.target.checked})}/> Include the About page in search indexing and sitemap</label>
    </section>}
  </div>;
}
