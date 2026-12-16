'use client';
import { useEffect, useRef, useState } from 'react';
import { can } from '../../lib/permissions';
import { caseStudiesKey } from '../../lib/case-studies';
import { isServiceSlug,offeringBookingHref,serviceOfferingDefaults,serviceProjectLimit,type ServicePage,type ServiceSlug } from '../../lib/service-model';
import { fields, type Site, type User } from '../../lib/site';
import { visibleContentField } from '../../lib/site-content-fields';
import type { CanvasSelection, CanvasState } from './canvas/visual-canvas';
import { AppearanceEditor, CustomSectionFields, HomeField, shortGroups } from './editor';
import { ImageInput } from './image-input';
import { ContactEditor, type ContactEditorSection } from './contact-editor';
import { newServiceProject } from './service-work';
import { AboutEditor, aboutEditorSections, type AboutEditorSection } from './about-editor';
import { FooterEditor } from './footer-editor';
import { ReviewsEditor } from './reviews-editor';
import { BlogEditor, blogEditorSections, type BlogEditorSection } from './blog-editor';
import { CaseStudiesEditor, caseStudiesEditorSections, type CaseStudiesEditorSection } from './case-studies-editor';

const serviceSections = {
  hero:'Hero',overview:'Overview',benefits:'Business benefits',deliverables:'Deliverables',
  offerings:'Service offerings',tools:'Tools and platforms',process:'Working process',
  approach:'Why work with me',examples:'Related work',faqs:'Frequently asked questions',
  related:'Related services',contact:'Consultation',
};
type ServiceSection = keyof typeof serviceSections;
type EditorProps = {site:Site;change:(site:Site)=>void};
type TextField = {key:string;label:string;value:string;limit:number;image?:boolean;multiline?:boolean;edit:(value:string)=>void};
const cardSections=['benefits','deliverables','offerings','process','approach','faqs'] as const;

function ServiceInspector({site,change,slug,section,selected}:EditorProps&{slug:ServiceSlug;section:ServiceSection;selected:string[]}) {
  const page=site.servicePages[slug];
  const update=(patch:Partial<ServicePage>)=>change({...site,servicePages:{...site.servicePages,[slug]:{...page,...patch}}});
  const inputs:TextField[]=[];
  function input(key:string,label:string,value:string,edit:(next:string)=>void,limit=160,multiline=false,image=false) {
    inputs.push({key,label,value,edit,limit,multiline,image});
  }
  function simple(key:'label'|'eyebrow'|'title'|'intro'|'heroImage'|'heroAlt'|'overviewTitle'|'overview'|'consultationTitle'|'consultationBody'|'consultationLabel',label:string,limit=160,multiline=false) {
    input(key,label,page[key],(value)=>update({[key]:value}),limit,multiline,key==='heroImage');
  }
  if (section==='hero') {
    simple('title','Main heading');simple('intro','Introduction',1800,true);simple('eyebrow','Hero label');
    simple('label','Navigation label');simple('heroImage','Hero image',1800);simple('heroAlt','Hero image description',240);
    simple('consultationLabel','Consultation button label');
  } else if (section==='overview') {
    simple('overviewTitle','Overview heading');simple('overview','Overview',1800,true);
  } else if (section==='contact') {
    simple('consultationTitle','Consultation heading');simple('consultationBody','Consultation text',1800,true);
    simple('consultationLabel','Consultation button label');
  } else {
    input('headings.'+section,'Section heading',page.headings[section],(value)=>update({headings:{...page.headings,[section]:value}}));
  }
  const cards=cardSections.find((name)=>name===section);
  if (cards) page[cards].forEach((item,index)=>{
    function edit(key:'title'|'body',value:string) {
      update({[cards!]:page[cards!].map((record,i)=>index===i?{...record,[key]:value}:record)});
    }
    input(cards+'.'+index+'.title',`${cards==='faqs'?'Question':'Card heading'} ${index+1}`,item.title,(value)=>edit('title',value));
    input(cards+'.'+index+'.body',`${cards==='faqs'?'Answer':'Card description'} ${index+1}`,item.body,(value)=>edit('body',value),1800,true);
    if(cards==='offerings'){
      const entry=page.offerings[index];
      const change=(patch:Partial<typeof entry>)=>update({offerings:page.offerings.map((row,i)=>i===index?{...row,...patch}:row)});
      const prefix=`offerings.${index}.`;
      const defaults=serviceOfferingDefaults[slug];
      input(prefix+'image','Background image '+(index+1),entry.image??defaults.image,(image)=>change({image}),1800,false,true);
      input(prefix+'alt','Background image alternative text '+(index+1),entry.alt??'',(alt)=>change({alt}),240);
      input(prefix+'badge','Badge label '+(index+1),entry.badge??defaults.badge,(badge)=>change({badge}),100);
      input(prefix+'badgeColor','Badge dot color (hex) '+(index+1),entry.badgeColor??'',(badgeColor)=>change({badgeColor}),7);
      input(prefix+'ctaLabel','Button label '+(index+1),entry.ctaLabel??page.consultationLabel,(ctaLabel)=>change({ctaLabel}));
      input(prefix+'ctaHref','Button link '+(index+1),entry.ctaHref??offeringBookingHref,(ctaHref)=>change({ctaHref:ctaHref.trim()}),1800);
    }
  });
  if (section==='tools') page.tools.forEach((tool,index)=>
    input('tools.'+index,'Tool '+(index+1),tool,(value)=>update({tools:page.tools.map((item,i)=>i===index?value:item)})));
  if (section==='examples') page.examples.forEach((item,index)=>{
    function edit(key:keyof typeof item,value:string) {
      update({examples:page.examples.map((record,i)=>index===i?{...record,[key]:value}:record)});
    }
    const prefix='examples.'+index+'.';
    input(prefix+'title','Work sample title '+(index+1),item.title,(value)=>edit('title',value));
    input(prefix+'body','Work sample description '+(index+1),item.body,(value)=>edit('body',value),1800,true);
    input(prefix+'image','Work sample image '+(index+1),item.image,(value)=>edit('image',value),1800,false,true);
    input(prefix+'alt','Image description '+(index+1),item.alt,(value)=>edit('alt',value),240);
    input(prefix+'href','Work sample link '+(index+1),item.href,(value)=>edit('href',value),1800);
  });
  const focused=inputs.filter((field)=>selected.includes(field.key));
  function control(field:TextField) {
    return field.image?<ImageInput key={field.key} label={field.label} value={field.value} onChange={field.edit}/>
      :<label key={field.key}>{field.label}
        {field.multiline?<textarea value={field.value} maxLength={field.limit} rows={3} onChange={(event)=>field.edit(event.target.value)}/>
          :<input value={field.value} maxLength={field.limit} onChange={(event)=>field.edit(event.target.value)}/>}
      </label>;
  }
  return <div className="rml-stack">
    {(focused.length?focused:inputs).map(control)}
    {!!focused.length&&focused.length<inputs.length&&<details className="rml-group"><summary>Other fields in this section</summary>
      <div className="rml-stack">{inputs.filter((field)=>!selected.includes(field.key)).map(control)}</div>
    </details>}
    {cards&&<div><button type="button" disabled={page[cards].length>=12} onClick={()=>update({[cards]:[...page[cards],{title:'New item',body:'Add a description.'}]})}>Add item</button></div>}
    {section==='examples'&&<div><button type="button" disabled={page.examples.length>=serviceProjectLimit}
      onClick={()=>update({examples:[...page.examples,newServiceProject()]})}>Add project</button></div>}
    {section==='tools'&&<div><button type="button" disabled={page.tools.length>=24} onClick={()=>update({tools:[...page.tools,'New tool']})}>Add tool</button></div>}
  </div>;
}

export function VisualEditor({site,change,user,disabled,page,openFields}:EditorProps&{
  user:User;disabled:boolean;page:CanvasState['page'];openFields:(section?:'work'|'footer'|'reviews')=>void;
}) {
  const canEdit=can(user,'content');
  const canAppear=can(user,'appearance');
  const [selection,setSelection]=useState<CanvasSelection>({area:canEdit?'home:home':canAppear?'appearance':'',keys:[]});
  const [viewport,setViewport]=useState<'desktop'|'mobile'>('desktop');
  const [bounds,setBounds]=useState({width:1,height:1});
  const [connected,setConnected]=useState(false);
  const [jump,setJump]=useState(0);
  const frame=useRef<HTMLIFrameElement>(null);
  const viewportRef=useRef<HTMLDivElement>(null);
  const inspector=useRef<HTMLElement>(null);

  useEffect(()=>{
    setSelection({area:canEdit?(page==='home'?'home:home':page==='about'?'about:hero':page==='contact'?'contact:page':page==='blog'?'blog:listing':
      page===caseStudiesKey?caseStudiesKey+':hero':'service:hero'):canAppear?'appearance':'',keys:[]});
  },[page,canEdit,canAppear]);
  useEffect(()=>{
    if (matchMedia('(max-width: 600px)').matches) setViewport('mobile');
    const observer=new ResizeObserver(([entry])=>setBounds({width:entry.contentRect.width,height:entry.contentRect.height}));
    if (viewportRef.current) observer.observe(viewportRef.current);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    function receive(event:MessageEvent) {
      if (event.origin!==location.origin||event.source!==frame.current?.contentWindow) return;
      if (event.data?.type==='rml:ready') setConnected(true);
      if (!canEdit||disabled||event.data?.type!=='rml:select') return;
      const next=event.data.selection as CanvasSelection;
      const home=next.area.startsWith('home:');
      const branding=home&&next.keys.some((key)=>fields[key]?.group==='branding');
      const area=branding?'home:branding':next.area;
      setSelection({area,keys:next.keys});
      if (matchMedia('(max-width: 1100px)').matches) inspector.current?.scrollIntoView({block:'start',behavior:'instant'});
    }
    window.addEventListener('message',receive);
    return ()=>window.removeEventListener('message',receive);
  },[canEdit,disabled]);
  useEffect(()=>{
    if (connected) frame.current?.contentWindow?.postMessage({type:'rml:render',page,site,selection,jump} satisfies CanvasState,location.origin);
  },[connected,page,site,selection,jump]);

  function openSection(area:string) { setSelection({area,keys:[]});setJump((value)=>value+1); }

  const options:[string,string][]=[];
  if (canEdit) {
    options.push(['home:header',shortGroups.header],['home:branding',shortGroups.branding]);
    if (page==='home') site.layout.forEach(({id})=>{
      options.push(['home:'+id,shortGroups[id]||id]);
      for (const block of site.blocks.filter((item)=>item.after===id)) options.push(['block:'+block.id,block.title||'Custom section']);
    });
    else if (page==='about') options.push(...Object.entries(aboutEditorSections).map(([key,label]):[string,string]=>['about:'+key,label]));
    else if (page==='blog') options.push(...Object.entries(blogEditorSections).map(([key,label]):[string,string]=>['blog:'+key,label]));
    else if (page===caseStudiesKey) options.push(...Object.entries(caseStudiesEditorSections).map(([key,label]):[string,string]=>[caseStudiesKey+':'+key,label]));
    else if (isServiceSlug(page)) options.push(...Object.entries(serviceSections).map(([key,label]):[string,string]=>['service:'+key,label]));
    options.push(['contact:whatsapp','WhatsApp card']);
    if (page==='home') options.push(['contact:home-link','Contact link on Home'],[caseStudiesKey+':links','Case Studies links on Home']);
    if (page==='contact') options.push(['contact:page','Contact page details']);
    options.push(['contact:socials','Social profiles']);
    if (page==='contact') options.push(['contact:booking','Consultation booking form']);
    options.push(['home:footer',shortGroups.footer]);
  }
  if (canAppear) options.push(['appearance','Theme and typography']);
  const activeArea=options.some(([key])=>key===selection.area)?selection.area:options[0]?.[0];
  const areaId=activeArea?.split(':')[1];
  const block=activeArea?.startsWith('block:')?site.blocks.find((item)=>item.id===areaId):undefined;
  const home=activeArea?.startsWith('home:')&&areaId;
  const homeKeys=home?Object.keys(fields).filter((key)=>fields[key].group===home&&visibleContentField(key)):[];
  const focused=homeKeys.filter((key)=>selection.keys.includes(key));
  const layoutItem=page==='home'&&home?site.layout.find((item)=>item.id===home):undefined;
  const renderField=(key:string)=><HomeField key={key} fieldId={key} site={site} change={change}/>;
  const deviceWidth=viewport==='desktop'?1280:390;
  const scale=Math.min(1,Math.max(.05,bounds.width/deviceWidth));
  return <div className="rml-stack rml-visual">
    <div className="rml-visual-grid">
      <section className="rml-canvas-shell" aria-label="Visual page preview">
        <div className="rml-canvas-label">
          <span>{canEdit?'Click an element to edit it.':'Draft preview'}</span>
          <div className="rml-tabs" aria-label="Preview device">
            <button type="button" aria-pressed={viewport==='desktop'} onClick={()=>setViewport('desktop')}>Desktop</button>
            <button type="button" aria-pressed={viewport==='mobile'} onClick={()=>setViewport('mobile')}>Mobile</button>
          </div>
        </div>
        <div className="rml-canvas-viewport" ref={viewportRef}>
          {!connected&&<p role="status" className="rml-canvas-loading">Loading preview…</p>}
          <iframe ref={frame} src="/admin/canvas" title="Editable page preview"
            style={{width:deviceWidth,height:bounds.height/scale,transform:`scale(${scale})`,left:Math.max(0,(bounds.width-deviceWidth*scale)/2)}}/>
        </div>
      </section>
      <aside className="rml-inspector rml-panel rml-stack" ref={inspector} aria-label="Page editor inspector">
        {activeArea&&<label>Editing section<select value={activeArea} onChange={(event)=>openSection(event.target.value)}>
          {options.map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select></label>}
        {layoutItem&&<label className="rml-inline"><input type="checkbox" checked={layoutItem.enabled} onChange={(event)=>{
          const enabled=event.target.checked;
          change({...site,layout:site.layout.map((item)=>item.id===home?{...item,enabled}:item)});
        }}/> Show this section on the website</label>}
        {home&&home!=='footer'&&home!=='reviews'&&<>
          {(focused.length?focused:homeKeys).map(renderField)}
          {!!focused.length&&focused.length<homeKeys.length&&<details className="rml-group"><summary>Other fields in this section</summary>
            <div className="rml-stack">{homeKeys.filter((key)=>!focused.includes(key)).map(renderField)}</div>
          </details>}
        </>}
        {home==='footer'&&<FooterEditor site={site} change={change}/>}
        {page==='home'&&home==='reviews'&&<ReviewsEditor site={site} change={change} selected={selection.keys}/>}
        {block&&<CustomSectionFields site={site} change={change} block={block}/>}
        {isServiceSlug(page)&&activeArea?.startsWith('service:')&&areaId&&<ServiceInspector site={site} change={change} slug={page} section={areaId as ServiceSection} selected={selection.keys}/>}
        {page==='about'&&activeArea?.startsWith('about:')&&areaId&&<AboutEditor site={site} change={change} section={areaId as AboutEditorSection} canEditContent={canEdit} canEditSeo={false}/>}
        {page==='blog'&&activeArea?.startsWith('blog:')&&areaId&&<BlogEditor site={site} change={change} section={areaId as BlogEditorSection}
          selected={selection.keys} disabled={disabled} canEditContent={canEdit} canEditSeo={false}/>}
        {activeArea?.startsWith(caseStudiesKey+':')&&areaId&&<CaseStudiesEditor site={site} change={change} section={areaId as CaseStudiesEditorSection}
          selected={selection.keys} canEditContent={canEdit} canEditSeo={false}/>}
        {activeArea?.startsWith('contact:')&&areaId&&<ContactEditor site={site} change={change} section={areaId as ContactEditorSection}/>}
        {activeArea==='appearance'&&<AppearanceEditor site={site} change={change}/>}
        {!activeArea&&<p className="rml-muted">You can preview and publish the saved draft.</p>}
        {canEdit&&<button type="button" onClick={()=>openFields(activeArea==='service:examples'?'work':page==='home'&&home==='footer'?'footer':page==='home'&&home==='reviews'?'reviews':undefined)}>
          {activeArea==='service:examples'?'Manage related projects':page==='home'&&home==='footer'?'Manage footer settings':page==='home'&&home==='reviews'?'Manage client reviews':page==='home'?'Manage section order and custom sections':page==='about'?'Manage About page and SEO':page==='contact'?'Manage contact and booking settings':page==='blog'?'Manage Blog articles and SEO':page===caseStudiesKey?'Manage Case Studies and SEO':'Manage service sections and page settings'}
        </button>}
      </aside>
    </div>
  </div>;
}
