'use client';
import { useState } from 'react';
import { enquiryOnlineLabel, enquirySubmitField, fields, fonts, palettes, paletteTokens, sections, themeChoices, type Site } from '../../lib/site';
import { caseStudiesHomeDestination } from '../../lib/case-studies';
import { visibleContentField } from '../../lib/site-content-fields';
import { ImageInput } from './image-input';
import { FooterEditor } from './footer-editor';
import { ReviewsEditor } from './reviews-editor';

type Props = { site:Site; change:(site:Site)=>void };
export const shortGroups: Record<string,string> = { branding:'Brand assets and floating controls', header:'Header and navigation', footer:'Footer', home:'Hero', expertise:'Statistics', services:'Skills', 'my-services':'My Services', about:'About', work:'Featured work carousel', 'previous-work':'Explore My Previous Work', 'why-me':'The Advantage', reviews:'Client reviews', contact:'Consultation and form' };
const homeFields=Object.entries(fields).filter(([id,field])=>field.group!=='footer'&&visibleContentField(id));
const groups=[...new Set(homeFields.map(([,field])=>field.group))];
export type HomeEditorTab='fields'|'sections'|'blocks'|'reviews'|'footer';

export function HomeField({site,change,fieldId}:Props&{fieldId:string}) {
  const spec=fields[fieldId];
  const isSubmit=fieldId===enquirySubmitField;
  const caseLink=spec.kind==='link'?caseStudiesHomeDestination(site.caseStudiesPage,spec.group,spec.value):undefined;
  const fallback=caseLink?.href??(isSubmit&&site.consultation.online?enquiryOnlineLabel:spec.value);
  const stored=site.fields[fieldId];
  const value=caseLink&&stored===spec.value?fallback:stored??fallback;
  function edit(next:string) {
    const overrides={...site.fields};
    if (next===fallback) delete overrides[fieldId];
    else overrides[fieldId]=next;
    change({...site,fields:overrides});
  }
  return <div className="rml-field">
    {spec.kind==='image'
      ? <ImageInput id={fieldId} label={spec.label.replace(/ · src$/,'')} value={value} onChange={edit}/>
      : <>
        <label htmlFor={fieldId}>{isSubmit?'Enquiry submit button':spec.label}</label>
        {spec.kind==='text' && spec.value.length>80
          ? <textarea id={fieldId} value={value} rows={3} maxLength={2500} onChange={(e)=>edit(e.target.value)}/>
          : <input id={fieldId} value={value} maxLength={spec.kind==='text'?2500:1800} onChange={(e)=>edit(e.target.value)}/>}
      </>}
    {site.fields[fieldId]!==undefined && <button type="button" className="rml-subtle" onClick={()=>edit(fallback)}>Reset field</button>}
  </div>;
}

export function CustomSectionFields({site,change,block}:Props&{block:Site['blocks'][number]}) {
  const update=(patch:Partial<typeof block>)=>change({...site,blocks:site.blocks.map((entry)=>entry.id===block.id?{...entry,...patch}:entry)});
  return <div className="rml-field">
    <label>Title<input value={block.title} maxLength={180} onChange={(e)=>update({title:e.target.value})}/></label>
    <label>Text<textarea value={block.body} maxLength={2500} rows={4} onChange={(e)=>update({body:e.target.value})}/></label>
    <div className="rml-grid">
      <ImageInput label="Section image" value={block.photo} onChange={(photo)=>update({photo})}/>
      <label>Image alt text<input value={block.alt} maxLength={240} onChange={(e)=>update({alt:e.target.value})}/></label>
      <label>Button label<input value={block.linkLabel} maxLength={100} onChange={(e)=>update({linkLabel:e.target.value})}/></label>
      <label>Button destination<input value={block.link} onChange={(e)=>update({link:e.target.value})}/></label>
      <label>Insert after<select value={block.after} onChange={(e)=>update({after:e.target.value})}>{Object.keys(sections).map((id)=><option value={id} key={id}>{shortGroups[id]||sections[id]}</option>)}</select></label>
      <label className="rml-inline"><input type="checkbox" checked={block.enabled} onChange={(e)=>update({enabled:e.target.checked})}/> Visible</label>
    </div>
    <button type="button" className="rml-danger" onClick={()=>change({...site,blocks:site.blocks.filter((entry)=>entry.id!==block.id)})}>Remove custom section</button>
  </div>;
}

export function WebsiteEditor({site,change,initialTab='fields',activeTab,onTabChange}:Props&{
  initialTab?:HomeEditorTab;activeTab?:HomeEditorTab;onTabChange?:(tab:HomeEditorTab)=>void;
}) {
  const [group,setGroup]=useState('home');
  const [search,setSearch]=useState('');
  const [localTab,setLocalTab]=useState<HomeEditorTab>(initialTab);
  const tab=activeTab??localTab;
  const setTab=onTabChange??setLocalTab;
  const found=homeFields.filter(([,spec])=>(group==='all'||spec.group===group) && [spec.label,spec.value].some((text)=>text.toLowerCase().includes(search.toLowerCase())));
  function move(index:number,offset:number) {
    const layout=[...site.layout];
    [layout[index],layout[index+offset]]=[layout[index+offset],layout[index]];
    change({...site,layout});
  }
  return <div className="rml-stack">
    <div className="rml-tabs" aria-label="Website editor">
      {([['fields','Content fields'],['sections','Section order'],['reviews','Client reviews'],['footer','Footer'],['blocks','Custom sections']] as const).map(([value,label])=><button type="button" aria-pressed={tab===value} key={value} onClick={()=>setTab(value)}>{label}</button>)}
    </div>
    {tab==='fields' && <section className="rml-panel">
      <div className="rml-grid">
        <label>Section<select value={group} onChange={(e)=>{
          if(e.target.value==='reviews')setTab('reviews');
          else setGroup(e.target.value);
        }}>
          <option value="all">All fields</option>{groups.map((id)=><option key={id} value={id}>{shortGroups[id]||id}</option>)}
          <option value="reviews">Client reviews</option>
        </select></label>
        <label>Search fields<input type="search" value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search by original text or label" /></label>
      </div>
      <p className="rml-muted">{found.length} editable fields. The shared logo updates the header and footer together.</p>
      <div className="rml-field-list">{found.map(([key])=><HomeField key={key} fieldId={key} site={site} change={change}/>)}</div>
      {!found.length && <p>No matching fields.</p>}
    </section>}
    {tab==='sections' && <section className="rml-panel">
      <h2>Section order and visibility</h2>
      <p className="rml-muted">Header and floating controls are managed in Content fields. The shared footer has its own Home tab.</p>
      <ol className="rml-order">{site.layout.map((item,index)=><li key={item.id}>
        <span>{shortGroups[item.id]||sections[item.id]}</span>
        <label className="rml-inline"><input type="checkbox" checked={item.enabled} onChange={(e)=>change({...site,layout:site.layout.map((entry)=>entry.id===item.id?{...entry,enabled:e.target.checked}:entry)})}/> Visible</label>
        <button type="button" aria-label={'Move '+item.id+' up'} disabled={index===0} onClick={()=>move(index,-1)}>↑</button>
        <button type="button" aria-label={'Move '+item.id+' down'} disabled={index===site.layout.length-1} onClick={()=>move(index,1)}>↓</button>
      </li>)}</ol>
    </section>}
    {tab==='reviews'&&<ReviewsEditor site={site} change={change}/>}
    {tab==='footer'&&<FooterEditor site={site} change={change}/>}
    {tab==='blocks' && <section className="rml-panel">
      <div className="rml-head"><h2>Custom sections</h2><button type="button" className="rml-primary" disabled={site.blocks.length>=30} onClick={()=>change({...site,blocks:[...site.blocks,{id:crypto.randomUUID(),title:'New section',body:'',photo:'',alt:'',link:'',linkLabel:'',after:'why-me',enabled:true}]})}>Add section</button></div>
      {!site.blocks.length && <p className="rml-muted">Add a section with text, an image and an optional call to action.</p>}
      {site.blocks.map((block)=><CustomSectionFields key={block.id} block={block} site={site} change={change}/>)}
    </section>}
  </div>;
}
const fontLabels:Record<keyof typeof fonts,string>={
  'dm-sans':'DM Sans',manrope:'Manrope',inter:'Inter','plus-jakarta-sans':'Plus Jakarta Sans',outfit:'Outfit',lora:'Lora',
  system:'System Sans',georgia:'Georgia',
};

export function AppearanceEditor({site,change}:Props) {
  const [palette,setPalette]=useState(site.appearance.theme);
  const [mode,setMode]=useState<'light'|'dark'>(site.appearance.mode);
  const {appearance}=site;
  const update=(patch:Partial<Site['appearance']>)=>change({...site,appearance:{...appearance,...patch}});
  return <div className="rml-stack">
    <section className="rml-panel">
      <h2>Default appearance</h2>
      <div className="rml-grid">
        <label>Mode<select value={appearance.mode} onChange={(e)=>update({mode:e.target.value as typeof mode})}><option value="light">Light</option><option value="dark">Night</option></select></label>
        <label>Website font<select value={appearance.bodyFont} onChange={(e)=>{
          const font=e.target.value as keyof typeof fonts;
          update({bodyFont:font,headingFont:font});
        }}>{Object.entries(fontLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        <label>Heading font<select value={appearance.headingFont} onChange={(e)=>update({headingFont:e.target.value as keyof typeof fonts|'theme'})}><option value="theme">Theme default</option>{Object.entries(fontLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      </div>
      <fieldset className="rml-theme-choices">
        <legend>Website theme</legend>
        {themeChoices.map(([id,label])=><label className="rml-theme-option" key={id}>
          <input type="radio" name="website-theme" checked={appearance.theme===id} onChange={()=>update({theme:id})}/>
          <span>{label}</span>
          <span className="rml-theme-swatches" aria-hidden="true">
            {palettes[id].swatches.map((fallback,index)=>{
              const token=['brand','growth','paper'][index];
              const color=appearance.colors[[id,appearance.mode,token].join('.')]??(appearance.mode==='light'?fallback:palettes[id].modes.dark.colors[token]);
              return <i key={token} style={{backgroundColor:color}}/>;
            })}
          </span>
        </label>)}
      </fieldset>
      <label className="rml-inline"><input type="checkbox" checked={appearance.switcher} onChange={(e)=>update({switcher:e.target.checked})}/> Allow visitors to switch between Light and Night</label>
      <label className="rml-inline"><input type="checkbox" checked={appearance.tintLogo} onChange={(e)=>update({tintLogo:e.target.checked})}/> Apply theme tint to the logo</label>
    </section>
    <section className="rml-panel">
      <h2>Palette editor</h2>
      <div className="rml-grid">
        <label>Palette<select value={palette} onChange={(e)=>setPalette(e.target.value)}>{themeChoices.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        <label>Palette mode<select value={mode} onChange={(e)=>setMode(e.target.value as typeof mode)}><option value="light">Light</option><option value="dark">Night</option></select></label>
      </div>
      <div className="rml-color-grid">{paletteTokens.map((token)=>{
        const id=[palette,mode,token].join('.');
        const value=appearance.colors[id]??palettes[palette].modes[mode].colors[token];
        return <div className="rml-color" key={id}>
          <label><input aria-label={token} type="color" value={value} onChange={(e)=>update({colors:{...appearance.colors,[id]:e.target.value}})}/><span>{token}<small>{value}</small></span></label>
          {appearance.colors[id]&&<button type="button" onClick={()=>{const colors={...appearance.colors};delete colors[id];update({colors});}}>Reset</button>}
        </div>;
      })}</div>
    </section>
  </div>;
}
export function SeoEditor({site,change}:Props) {
  const update=(patch:Partial<Site['seo']>)=>change({...site,seo:{...site.seo,...patch}});
  return <section className="rml-panel rml-stack">
    <h2>Search and sharing</h2>
    <label>Page title<input value={site.seo.title} maxLength={150} onChange={(e)=>update({title:e.target.value})}/></label>
    <label>Meta description<textarea value={site.seo.description} maxLength={320} rows={3} onChange={(e)=>update({description:e.target.value})}/></label>
    <div className="rml-grid">
      <label>Canonical URL<input value={site.seo.canonical} placeholder="Uses SITE_ORIGIN if empty" onChange={(e)=>update({canonical:e.target.value})}/></label>
      <ImageInput label="Share image" value={site.seo.shareImage} onChange={(shareImage)=>update({shareImage})}/>
      <ImageInput label="Favicon" value={site.seo.favicon} onChange={(favicon)=>update({favicon})}/>
      <label className="rml-inline"><input type="checkbox" checked={site.seo.index} onChange={(e)=>update({index:e.target.checked})}/> Allow search indexing</label>
    </div>
    <h2>Enquiry form</h2>
    <label className="rml-inline"><input type="checkbox" checked={site.consultation.online} onChange={(e)=>change({...site,consultation:{...site.consultation,online:e.target.checked}})}/> Save enquiries to admin inbox</label>
    <label>Submission confirmation<input value={site.consultation.success} maxLength={240} onChange={(e)=>change({...site,consultation:{...site.consultation,success:e.target.value}})}/></label>
  </section>;
}
export function TrackingEditor({site,change}:Props) {
  const {tracking}=site;
  const update=(patch:Partial<Site['tracking']>)=>change({...site,tracking:{...tracking,...patch}});
  return <section className="rml-panel rml-stack">
    <h2>Tracking integrations</h2>
    <label className="rml-inline"><input type="checkbox" checked={tracking.pageViews} onChange={(e)=>update({pageViews:e.target.checked})}/> Count first-party page views</label>
    <label className="rml-inline"><input type="checkbox" checked={tracking.analytics} onChange={(e)=>update({analytics:e.target.checked})}/> Count first-party clicks and enquiry events</label>
    <p className="rml-muted">Page views and an approximate country, when available, are counted without cookies or a popup.</p>
    <div className="rml-grid">
      <label>Integration mode<select value={tracking.channelMode} onChange={(e)=>update({channelMode:e.target.value as typeof tracking.channelMode})}><option value="direct">Direct GA4 and Meta Pixel</option><option value="gtm">Google Tag Manager</option></select></label>
      <label>GA4 measurement ID<input placeholder="G-XXXXXXXXXX" disabled={tracking.channelMode!=='direct'} value={tracking.ga4} onChange={(e)=>update({ga4:e.target.value.trim().toUpperCase()})}/></label>
      <label>Meta Pixel ID<input placeholder="Digits only" inputMode="numeric" disabled={tracking.channelMode!=='direct'} value={tracking.pixel} onChange={(e)=>update({pixel:e.target.value.trim()})}/></label>
      <label>GTM container ID<input placeholder="GTM-XXXXXXX" disabled={tracking.channelMode!=='gtm'} value={tracking.gtm} onChange={(e)=>update({gtm:e.target.value.trim().toUpperCase()})}/></label>
      <label>Analytics retention in days<input type="number" min={7} max={365} value={tracking.retentionDays} onChange={(e)=>update({retentionDays:Number(e.target.value)})}/></label>
      <label>Consent version<input type="number" min={1} max={10000} value={tracking.consentVersion} onChange={(e)=>update({consentVersion:Number(e.target.value)})}/></label>
    </div>
    <p className="rml-muted">Publish to apply the settings. GA4 waits for Analytics consent. Meta waits for Marketing consent. GTM waits for both. Increase the consent version when changing the purpose or vendors.</p>
    <p className="rml-muted">GTM receives rml_page_view, rml_contact_click, rml_whatsapp_click, rml_portfolio_view and rml_lead_submit. Use GTM to add future tags.</p>
  </section>;
}
