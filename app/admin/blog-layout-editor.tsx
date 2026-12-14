'use client';

import type { Blog } from '../../lib/blog';
import { blogStarterTopics } from '../../lib/blog-starter';
import { ImageInput } from './image-input';

type Layout=Blog['articleLayout'];
const articleToggles=[
  ['showCategory','Show category'],['showDate','Show publication date'],['showByline','Show author byline'],
  ['showExcerpt','Show excerpt under the title'],['showCover','Show cover image'],
  ['showAuthor','Show author sidebar'],['showAuthorSocials','Show shared Contact social profiles in the sidebar'],
  ['showAuthorCard','Show author card below the article'],['showShare','Show sharing links'],
] as const;
const sidebarLists=[
  ['showRecent','Recent articles','recentTitle','recentLimit',8],
  ['showArchive','Archive','archiveTitle','archiveLimit',12],
  ['showRelated','Related articles','relatedTitle','relatedLimit',4],
] as const;

export function BlogLayoutEditor({layout,change}:{layout:Layout;change:(patch:Partial<Layout>)=>void}) {
  return <section className="rml-panel rml-stack">
    <h2>Article layout</h2>
    <div className="rml-grid">
      {articleToggles.map(([key,label])=><label key={key} className="rml-inline">
        <input type="checkbox" checked={layout[key]} onChange={(event)=>change({[key]:event.target.checked})}/>{label}
      </label>)}
    </div>
    <fieldset className="rml-field rml-stack">
      <legend>Default author profile</legend>
      <p className="rml-muted">Blank profile fields use the author information on the About page. Individual articles can set a different author.</p>
      <div className="rml-grid">
        <label>Author sidebar heading<input value={layout.authorTitle} maxLength={120} onChange={(event)=>change({authorTitle:event.target.value})}/></label>
        <label>Default author name<input value={layout.authorName} maxLength={120} onChange={(event)=>change({authorName:event.target.value})}/></label>
        <label>Author profile link<input value={layout.authorHref} maxLength={1800} onChange={(event)=>change({authorHref:event.target.value.trim()})}/></label>
        <ImageInput label="Default author photo" value={layout.authorPhoto} onChange={(authorPhoto)=>change({authorPhoto})}/>
      </div>
      <label>Default author bio<textarea rows={4} maxLength={1200} value={layout.authorBio} onChange={(event)=>change({authorBio:event.target.value})}/></label>
    </fieldset>
    <div className="rml-grid">
      {sidebarLists.map(([toggle,label,title,limit,max])=><fieldset key={toggle} className="rml-field rml-stack">
        <legend>{label}</legend>
        <label className="rml-inline"><input type="checkbox" checked={layout[toggle]} onChange={(event)=>change({[toggle]:event.target.checked})}/> Show {label.toLowerCase()}</label>
        <label>{label} heading<input value={layout[title]} maxLength={120} onChange={(event)=>change({[title]:event.target.value})}/></label>
        <label>{label} limit<select value={layout[limit]} onChange={(event)=>change({[limit]:Number(event.target.value)})}>
          {Array.from({length:max},(_,index)=><option key={index+1} value={index+1}>{index+1}</option>)}
        </select></label>
      </fieldset>)}
    </div>
    <div className="rml-grid">
      <label>Sharing heading<input value={layout.shareTitle} maxLength={120} onChange={(event)=>change({shareTitle:event.target.value})}/></label>
      <label>Back to blog button text<input value={layout.backLabel} maxLength={60} onChange={(event)=>change({backLabel:event.target.value})}/></label>
    </div>
  </section>;
}

type Listing=Blog['listing'];
export function BlogPartnersEditor({listing,change}:{listing:Listing;change:(patch:Partial<Listing>)=>void}) {
  const hasHiddenTopics=listing.partnerLabel==='Marketing topics'&&listing.partners.every(({image})=>!image);
  const partners=hasHiddenTopics?listing.partners.filter((partner)=>
    !blogStarterTopics.some(({id,name})=>partner.id===id&&partner.name===name&&!partner.href)):listing.partners;
  function move(index:number,delta:number) {
    const next=[...partners];
    [next[index],next[index+delta]]=[next[index+delta],next[index]];
    change({partners:next});
  }
  return <section className="rml-panel rml-stack">
    <div className="rml-head"><h2>Partner logos</h2><button type="button" disabled={partners.length>=8} onClick={()=>{
      change({partners:[...partners,{id:crypto.randomUUID(),name:'',image:'',href:''}],
        ...(hasHiddenTopics&&!partners.length?{partnerLabel:'Partners'}:{})});
    }}>Add partner</button></div>
    {partners.length>0&&<label>Partner strip label<input value={listing.partnerLabel} maxLength={120} onChange={(event)=>change({partnerLabel:event.target.value,partners})}/></label>}
    {partners.map((partner,index)=>{
      const update=(patch:Partial<typeof partner>)=>change({partners:partners.map((item)=>item.id===partner.id?{...item,...patch}:item)});
      return <fieldset key={partner.id} className="rml-field rml-stack">
        <legend>{partner.name||'New partner'}</legend>
        <label>Partner name {index+1}<input value={partner.name} maxLength={100} onChange={(event)=>update({name:event.target.value})}/></label>
        <ImageInput label={'Partner logo '+(index+1)} value={partner.image} onChange={(image)=>update({image})}/>
        <label>Partner link {index+1}<input value={partner.href} maxLength={1800} onChange={(event)=>update({href:event.target.value.trim()})}/></label>
        <div className="rml-actions">
          <button type="button" disabled={index===0} onClick={()=>move(index,-1)}>Move up</button>
          <button type="button" disabled={index===partners.length-1} onClick={()=>move(index,1)}>Move down</button>
          <button type="button" className="rml-danger" onClick={()=>change({partners:partners.filter((item)=>item.id!==partner.id)})}>Remove partner</button>
        </div>
      </fieldset>;
    })}
  </section>;
}

export function BlogTestimonialEditor({value,change}:{value:Listing['testimonial'];change:(patch:Partial<Listing['testimonial']>)=>void}) {
  return <section className="rml-panel rml-stack">
    <h2>Blog testimonial</h2>
    <p className="rml-muted">Add a quote and client name to show the testimonial on the Blog page.</p>
    <label>Testimonial heading<input value={value.heading} maxLength={180} onChange={(event)=>change({heading:event.target.value})}/></label>
    <label>Testimonial introduction<textarea value={value.intro} maxLength={450} rows={2} onChange={(event)=>change({intro:event.target.value})}/></label>
    <label>Client quote<textarea value={value.quote} maxLength={1200} rows={4} onChange={(event)=>change({quote:event.target.value})}/></label>
    <div className="rml-grid">
      <label>Client name<input value={value.name} maxLength={100} onChange={(event)=>change({name:event.target.value})}/></label>
      <label>Client role or company<input value={value.role} maxLength={120} onChange={(event)=>change({role:event.target.value})}/></label>
      <ImageInput label="Client photo" value={value.photo} onChange={(photo)=>change({photo})}/>
      <label>Testimonial link text<input value={value.linkLabel} maxLength={60} onChange={(event)=>change({linkLabel:event.target.value})}/></label>
      <label>Testimonial link<input value={value.href} maxLength={1800} onChange={(event)=>change({href:event.target.value.trim()})}/></label>
    </div>
  </section>;
}
