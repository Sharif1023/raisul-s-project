'use client';
import dynamic from 'next/dynamic';
import { useEffect,useId,useState } from 'react';
import { blogListingSectionIds,blogPostPath,blogSectionLabels,newBlogPost,type Blog,type BlogPost } from '../../lib/blog';
import type { BlogRichDocument } from '../../lib/blog-rich-text';
import type { Site } from '../../lib/site';
import { ImageInput } from './image-input';
import { PageSectionEditor } from './page-section-editor';
import { BlogLayoutEditor,BlogPartnersEditor,BlogTestimonialEditor } from './blog-layout-editor';

const loading=()=><div className="rml-blog-editor-loading" role="status">Loading formatting controls…</div>;
const RichEditor=dynamic(()=>import('./blog-rich-editor').then(module=>module.BlogRichEditor),{ssr:false,loading});
const LivePreview=dynamic(()=>import('./blog-live-preview').then(module=>module.BlogLivePreview),{ssr:false});

function ArticleTextField({label,plain,document,inline,disabled,maxLength,change}:{
  label:string;plain:string;document?:BlogRichDocument;inline?:boolean;disabled:boolean;maxLength:number;
  change:(plain:string,document?:BlogRichDocument)=>void;
}) {
  const labelId=useId();
  return <div>
    <span id={labelId} className="rml-blog-field-name">{label}</span>
    <RichEditor label={label} labelId={labelId} plain={plain} document={document} inline={inline} disabled={disabled} maxLength={maxLength} change={change}/>
  </div>;
}

export const blogEditorSections={listing:'Blog listing',...blogSectionLabels,reading:'Article layout'} as const;
export type BlogEditorSection=keyof typeof blogEditorSections;
type Seo=Blog['seo'];
function SeoFields({value,change,article=false}:{value:Seo;change:(patch:Partial<Seo>)=>void;article?:boolean}) {
  return <div className="rml-stack">
    {article&&<p className="rml-muted">Leave the title and description blank to use the article title and excerpt. The cover image is the default sharing image.</p>}
    <label>Page title<input value={value.title} maxLength={150} onChange={(event)=>change({title:event.target.value})}/></label>
    <label>Meta description<textarea value={value.description} maxLength={320} rows={3} onChange={(event)=>change({description:event.target.value})}/></label>
    <label>Canonical URL<input value={value.canonical} maxLength={500} placeholder="Leave blank for the website address" onChange={(event)=>change({canonical:event.target.value.trim()})}/></label>
    <ImageInput label="Sharing image" value={value.shareImage} onChange={(shareImage)=>change({shareImage})}/>
    <label className="rml-inline"><input type="checkbox" checked={value.index} onChange={(event)=>change({index:event.target.checked})}/> Allow search engines to index {article?'this article':'the Blog and its articles'}</label>
  </div>;
}

export function BlogEditor({site,change,section,canEditContent,canEditSeo,disabled=false,selected=[]}:{
  site:Site;change:(site:Site)=>void;section?:BlogEditorSection;canEditContent:boolean;canEditSeo:boolean;disabled?:boolean;selected?:string[];
}) {
  const page=site.blog;
  const [activeTab,setTab]=useState<'content'|'posts'|'reading'|'sections'|'seo'>('content');
  const [postId,setPostId]=useState(page.posts[0]?.id||'');
  const [livePreview,setLivePreview]=useState(false);
  const previewId=useId();
  const selectedIndex=selected.map((key)=>key.match(/^posts\.(\d+)\./)?.[1]).find((value)=>value!==undefined);
  const selectedId=selectedIndex===undefined?undefined:page.posts[Number(selectedIndex)]?.id;
  useEffect(()=>{if(selectedId)setPostId(selectedId);},[selectedId]);
  const tab=canEditContent?activeTab:'seo';
  const post=page.posts.find((item)=>item.id===postId)??page.posts[0];
  const index=post?page.posts.findIndex((item)=>item.id===post.id):-1;
  const update=(patch:Partial<Blog>)=>change({...site,blog:{...page,...patch}});
  const editListing=(patch:Partial<Blog['listing']>)=>update({listing:{...page.listing,...patch}});
  const editPost=(patch:Partial<BlogPost>)=>post&&update({posts:page.posts.map((item)=>item.id===post.id?{...item,...patch}:item)});
  const show=(area:BlogEditorSection)=>canEditContent&&(section?section===area:
    area==='posts'?tab==='posts':area==='reading'?tab==='reading':tab==='content');
  function move(delta:number) {
    if(index<0||index+delta<0||index+delta>=page.posts.length)return;
    const posts=[...page.posts];[posts[index],posts[index+delta]]=[posts[index+delta],posts[index]];
    update({posts});
  }
  function chooser() {
    return page.posts.length?<label>Editing article<select aria-label="Editing article" value={post?.id||''} onChange={(event)=>setPostId(event.target.value)}>
      {page.posts.map((item)=><option key={item.id} value={item.id}>{item.title} {item.published?'':'(draft)'}</option>)}
    </select></label>:null;
  }
  if(!canEditContent&&!canEditSeo)return null;
  return <div className="rml-stack">
    {!section&&<nav className="rml-tabs" aria-label="Blog page settings">
      {canEditContent&&<><button type="button" aria-pressed={tab==='content'} onClick={()=>setTab('content')}>Page content</button>
        <button type="button" aria-pressed={tab==='posts'} onClick={()=>setTab('posts')}>Articles</button>
        <button type="button" aria-pressed={tab==='reading'} onClick={()=>setTab('reading')}>Article layout</button>
        <button type="button" aria-pressed={tab==='sections'} onClick={()=>setTab('sections')}>Section order</button></>}
      {canEditSeo&&<button type="button" aria-pressed={tab==='seo'} onClick={()=>setTab('seo')}>Page and article SEO</button>}
    </nav>}
    {show('listing')&&<section className="rml-panel rml-stack"><h2>Blog listing</h2>
      <label>Blog label and navigation text<input value={page.navLabel} maxLength={60} onChange={(event)=>update({navLabel:event.target.value})}/></label>
      <div className="rml-grid">
        <label>Read article label<input value={page.listing.readLabel} maxLength={60} onChange={(event)=>editListing({readLabel:event.target.value})}/></label>
        <label className="rml-inline"><input type="checkbox" checked={page.listing.showCategory} onChange={(event)=>editListing({showCategory:event.target.checked})}/> Show categories on cards</label>
        <label className="rml-inline"><input type="checkbox" checked={page.listing.showDate} onChange={(event)=>editListing({showDate:event.target.checked})}/> Show dates on cards</label>
        <label className="rml-inline"><input type="checkbox" checked={page.listing.showFilters} onChange={(event)=>editListing({showFilters:event.target.checked})}/> Show category filters</label>
      </div>
      <h3>When no articles are published</h3>
      <label>Empty state heading<input value={page.emptyTitle} maxLength={180} onChange={(event)=>update({emptyTitle:event.target.value})}/></label>
      <label>Empty state text<textarea value={page.emptyBody} rows={3} maxLength={650} onChange={(event)=>update({emptyBody:event.target.value})}/></label>
    </section>}
    {show('partners')&&<BlogPartnersEditor listing={page.listing} change={editListing}/>}
    {show('testimonial')&&<BlogTestimonialEditor value={page.listing.testimonial} change={(patch)=>editListing({testimonial:{...page.listing.testimonial,...patch}})}/>}
    {show('reading')&&<BlogLayoutEditor layout={page.articleLayout} change={(patch)=>update({articleLayout:{...page.articleLayout,...patch}})}/>}
    {show('posts')&&<section className="rml-panel rml-stack">
      <div className="rml-head"><h2>Blog articles</h2><button type="button" disabled={page.posts.length>=50} onClick={()=>{const next=newBlogPost();update({posts:[...page.posts,next]});setPostId(next.id);}}>Add article</button></div>
      <p className="rml-muted">Use live preview to check your formatting. Only articles marked visible appear on the website after publishing.</p>
      {chooser()}
      {post?<div className="rml-stack" key={post.id}>
        <div className="rml-actions"><button type="button" disabled={index===0} onClick={()=>move(-1)}>Move article up</button>
          <button type="button" disabled={index===page.posts.length-1} onClick={()=>move(1)}>Move article down</button>
          <button type="button" className="rml-danger" onClick={()=>update({posts:page.posts.filter((item)=>item.id!==post.id)})}>Remove article</button></div>
        <ArticleTextField label="Article title" plain={post.title} document={post.titleRich} inline disabled={disabled} maxLength={180}
          change={(title,titleRich)=>editPost({title,titleRich})}/>
        <label>Article slug<input value={post.slug} maxLength={100} aria-invalid={!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug)||page.posts.some((item)=>item.id!==post.id&&item.slug===post.slug)} onChange={(event)=>editPost({slug:event.target.value.toLowerCase().replace(/\s+/g,'-')})}/></label>
        <small className="rml-muted">Article address: {blogPostPath(post)}. Use a unique slug with lower-case letters, numbers and hyphens.</small>
        <ArticleTextField label="Excerpt" plain={post.excerpt} document={post.excerptRich} inline disabled={disabled} maxLength={600}
          change={(excerpt,excerptRich)=>editPost({excerpt,excerptRich})}/>
        <ImageInput label="Article cover" value={post.image} onChange={(image)=>editPost({image})}/>
        <label>Cover image description<input value={post.imageAlt} maxLength={240} onChange={(event)=>editPost({imageAlt:event.target.value})}/></label>
        <ArticleTextField label="Article text" plain={post.body} document={post.bodyRich} disabled={disabled} maxLength={40000}
          change={(body,bodyRich)=>editPost({body,bodyRich})}/>
        <div>
          <button type="button" aria-expanded={livePreview} aria-controls={previewId} onClick={()=>setLivePreview(open=>!open)}>
            {livePreview?'Hide live preview':'Show live preview'}
          </button>
        </div>
        <div id={previewId} hidden={!livePreview}>
          {livePreview&&<LivePreview post={post} layout={page.articleLayout} appearance={site.appearance}/>}
        </div>
        <div className="rml-grid"><label>Author<input value={post.author} maxLength={120} onChange={(event)=>editPost({author:event.target.value})}/></label>
          <label>Publication date<input type="date" value={post.publishedAt} onChange={(event)=>editPost({publishedAt:event.target.value})}/></label>
          <label>Article category<input value={post.category} maxLength={80} onChange={(event)=>editPost({category:event.target.value})}/></label>
          <ImageInput label="Article author photo" value={post.authorPhoto} onChange={(authorPhoto)=>editPost({authorPhoto})}/>
        </div>
        <label>Article author bio<textarea value={post.authorBio} rows={3} maxLength={1200} onChange={(event)=>editPost({authorBio:event.target.value})}/></label>
        {page.posts.length>1&&<fieldset className="rml-field rml-stack">
          <legend>Related articles</legend><p className="rml-muted">Choose up to four articles or leave this blank to use the category and recent articles.</p>
          {page.posts.filter((item)=>item.id!==post.id).map((item)=>{
            const checked=post.relatedIds.includes(item.id);
            return <label key={item.id} className="rml-inline"><input type="checkbox" checked={checked} disabled={!checked&&post.relatedIds.length>=4}
              onChange={()=>editPost({relatedIds:checked?post.relatedIds.filter((id)=>id!==item.id):[...post.relatedIds,item.id]})}/>
              {item.title}{item.published?'':' (draft)'}</label>;
          })}
        </fieldset>}
        <label className="rml-inline"><input type="checkbox" checked={post.sample??false} onChange={(event)=>editPost({sample:event.target.checked})}/> Mark as a sample article</label>
        <label className="rml-inline"><input type="checkbox" checked={post.published} onChange={(event)=>editPost({published:event.target.checked})}/> Show this article after publishing</label>
        <a className="rml-button" href={'/preview?page=blog&post='+encodeURIComponent(post.slug)} target="_blank" rel="noopener noreferrer">Preview saved article</a>
      </div>:<p className="rml-muted">No articles yet. Add an article to start writing.</p>}
    </section>}
    {show('contact')&&<section className="rml-panel rml-stack"><h2>Contact invitation</h2>
      <label>Heading<input value={page.ctaTitle} maxLength={180} onChange={(event)=>update({ctaTitle:event.target.value})}/></label>
      <label>Text<textarea value={page.ctaBody} rows={3} maxLength={650} onChange={(event)=>update({ctaBody:event.target.value})}/></label>
      <label>Button label<input value={page.ctaLabel} maxLength={120} onChange={(event)=>update({ctaLabel:event.target.value})}/></label>
      <label>Button destination<input value={page.ctaHref} maxLength={1800} onChange={(event)=>update({ctaHref:event.target.value})}/></label>
    </section>}
    {!section&&canEditContent&&tab==='sections'&&<PageSectionEditor ids={blogListingSectionIds} labels={blogSectionLabels}
      value={page.sectionOrder.flatMap(({id,enabled})=>id==='intro'?[]:[{id,enabled}])}
      onChange={(sectionOrder)=>update({sectionOrder:[...page.sectionOrder.filter(({id})=>id==='intro'),...sectionOrder]})}/>}
    {!section&&canEditSeo&&tab==='seo'&&<>
      <section className="rml-panel rml-stack"><h2>Blog page SEO</h2><SeoFields value={page.seo} change={(patch)=>update({seo:{...page.seo,...patch}})}/></section>
      <section className="rml-panel rml-stack"><h2>Article SEO</h2>{chooser()}
        {post?<><h3>{post.title}</h3><SeoFields article value={post.seo} change={(patch)=>editPost({seo:{...post.seo,...patch}})}/></>:<p className="rml-muted">Article SEO settings appear after an article is added.</p>}
      </section>
    </>}
  </div>;
}
