import type { ReactNode } from 'react';
import type { BlogPost } from '../../lib/blog';
import { blogArchive,blogFilters,blogPostPath,publishedBlogPosts,recentBlogPosts,relatedBlogPosts,withBlogDefaults } from '../../lib/blog';
import type { BlogRichDocument } from '../../lib/blog-rich-text';
import type { Site } from '../../lib/site';
import { SiteView,safeJson } from '../site-view';
import { PageArrow,PageBackdrop } from '../detail-page';
import { FooterSocialLinks } from '../social-links';
import { BlogRichText } from './blog-rich-text';
import './blog.css';

type BlogFilters=Partial<ReturnType<typeof blogFilters>>;
type BlogLinks={list:(filters?:BlogFilters)=>string;post:(post:BlogPost)=>string};
const longDate=new Intl.DateTimeFormat('en',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const monthDate=new Intl.DateTimeFormat('en',{month:'long',year:'numeric',timeZone:'UTC'});
const monthName=(month:string)=>monthDate.format(new Date(month+'-01T00:00:00Z'));
const sameCategory=(first:string,second:string)=>first.toLowerCase()===second.toLowerCase();

export function BlogBody({body,document}:{body:string;document?:BlogRichDocument}) {
  return <div className="rml-blog-body"><BlogRichText document={document} fallback={body}/></div>;
}

function ArticleTitle({post}:{post:BlogPost}) {
  return <BlogRichText document={post.titleRich} fallback={post.title} inline/>;
}

function ArticleExcerpt({post}:{post:BlogPost}) {
  return <BlogRichText document={post.excerptRich} fallback={post.excerpt} inline/>;
}

function ArticleIcon() {
  return <svg viewBox="0 0 48 48" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" focusable="false"><path d="M12 6h18l7 7v29H12V6Z"/><path d="M29 6v9h8M19 23h11M19 29h11M19 35h7"/></svg>;
}

function DateLabel({date}:{date:string}) {
  return date?<time dateTime={date}>{longDate.format(new Date(date+'T00:00:00Z'))}</time>:null;
}

function BlogContact({site,editing}:{site:Site;editing:boolean}) {
  const page=site.blog;
  return <section className="rml-blog-contact rml-page-container" data-editor-area={editing?'blog:contact':undefined}>
    <div className="rml-blog-contact-inner"><div><h2 data-editor-fields={editing?'ctaTitle':undefined}>{page.ctaTitle}</h2>
      {page.ctaBody&&<p data-editor-fields={editing?'ctaBody':undefined}>{page.ctaBody}</p>}</div>
      {page.ctaHref&&<a className="rml-page-button rml-page-button-primary" href={page.ctaHref} data-editor-fields={editing?'ctaLabel ctaHref':undefined}>
        {page.ctaLabel}<span className="rml-action-arrow"><PageArrow/></span></a>}
    </div>
  </section>;
}

function Partners({page,editing}:{page:Site['blog'];editing:boolean}) {
  if(page.listing.partnerLabel==='Marketing topics'&&page.listing.partners.every((partner)=>!partner.image))return null;
  const logos=page.listing.partners.filter((partner)=>partner.name);
  if(!logos.length)return null;
  const label=page.listing.partnerLabel||'Partners';
  return <section className="rml-blog-partners rml-page-container" aria-label={label} data-editor-area={editing?'blog:partners':undefined}>
    <ul>{logos.map(({id,name,image,href})=>{
      const mark=image?<img src={image} alt={name} width="132" height="44" loading="lazy" decoding="async"/>:<span>{name}</span>;
      return <li key={id}>{href&&!editing?<a href={href}>{mark}</a>:mark}</li>;
    })}</ul>
  </section>;
}

function Testimonial({page,editing}:{page:Site['blog'];editing:boolean}) {
  const {heading,intro,quote,name,role,photo,href,linkLabel}=page.listing.testimonial;
  if(!quote||!name)return null;
  return <section className="rml-blog-testimonial rml-page-container" aria-label={heading||'Client testimonial'} data-editor-area={editing?'blog:testimonial':undefined}>
    <div>{heading&&<h2>{heading}</h2>}{intro&&<p>{intro}</p>}
      {href&&linkLabel&&<a className="rml-page-button rml-page-button-soft" href={href}>{linkLabel}</a>}
    </div>
    <figure><blockquote><p>{quote}</p></blockquote><figcaption>
      {photo&&<img src={photo} alt="" width="44" height="44" loading="lazy"/>}<span><strong>{name}</strong>{role&&<small>{role}</small>}</span>
    </figcaption></figure>
  </section>;
}

function ArticleGrid({page,posts,links,filters,editing}:{page:Site['blog'];posts:BlogPost[];links:BlogLinks;filters:BlogFilters;editing:boolean}) {
  const {listing}=page;
  const {month,category}=filters;
  const monthlyPosts=month?posts.filter((post)=>post.publishedAt.startsWith(month)):posts;
  const categories=new Map<string,string>();
  if(listing.showFilters){
    for(const post of monthlyPosts){
      const key=post.category.toLowerCase();
      if(key&&!categories.has(key))categories.set(key,post.category);
    }
  }
  const activeCategory=category?.toLowerCase()??'';
  const visible=activeCategory?monthlyPosts.filter((post)=>post.category.toLowerCase()===activeCategory):monthlyPosts;
  return <section className="rml-blog-list rml-page-container" aria-label="Articles" data-editor-area={editing?'blog:posts':undefined}>
    {categories.size>0&&<nav className="rml-blog-filters" aria-label="Article categories">
      <a href={links.list({month})} aria-current={!category?'true':undefined}>All categories</a>
      {Array.from(categories,([key,label])=><a key={key} href={links.list({month,category:label})}
        aria-current={key===activeCategory?'true':undefined}>{label}</a>)}
    </nav>}
    {month&&<div className="rml-blog-filter-heading"><h2>{monthName(month)}</h2><a href={links.list({category})}>View all months</a></div>}
    {category&&!categories.has(activeCategory)&&<div className="rml-blog-filter-heading"><h2>{category}</h2><a href={links.list({month})}>View all topics</a></div>}
    {visible.length?<div className="rml-blog-grid">{visible.map((post)=>{
      const index=editing?page.posts.findIndex((item)=>item.id===post.id):-1;
      return <article className="rml-blog-card reveal" key={post.id} data-blog-month={post.publishedAt.slice(0,7)}
        data-blog-category={post.category} data-editor-fields={editing?`posts.${index}.image posts.${index}.title posts.${index}.category posts.${index}.excerpt`:undefined}>
        <a href={links.post(post)} className="rml-blog-card-image" tabIndex={-1} aria-hidden="true">
          {post.image?<img src={post.image} alt="" width="800" height="500" loading="lazy" decoding="async"/>:<span className="rml-blog-card-placeholder"><ArticleIcon/></span>}
        </a>
        <div className="rml-blog-card-copy">
          <div className="rml-blog-card-title"><h2><a href={links.post(post)}><ArticleTitle post={post}/></a></h2>
            <a className="rml-blog-read" href={links.post(post)} aria-label={(listing.readLabel||'Read article')+': '+post.title}><PageArrow/></a>
            {(listing.showCategory&&post.category||listing.showDate&&post.publishedAt||!post.published)&&<p className="rml-blog-card-meta">
              {listing.showCategory&&post.category&&<span>{post.category}</span>}{listing.showDate&&<DateLabel date={post.publishedAt}/>}
              {!post.published&&<span className="rml-blog-draft">Draft</span>}
            </p>}
          </div>
          {post.excerpt&&<p className="rml-blog-card-excerpt"><ArticleExcerpt post={post}/></p>}
        </div>
      </article>;
    })}</div>:<div className="rml-blog-empty" data-editor-fields={editing?'emptyTitle emptyBody':undefined}>
      <span className="rml-blog-empty-icon"><ArticleIcon/></span>
      <h2>{month||category?'No articles match this selection.':page.emptyTitle}</h2>
      {month||category?<a href={links.list()}>View all articles</a>:page.emptyBody&&<p>{page.emptyBody}</p>}
    </div>}
  </section>;
}

function authorProfile(site:Site,post:BlogPost) {
  const layout=site.blog.articleLayout;
  const defaultName=layout.authorName||site.aboutPage.name;
  const guest=Boolean(post.author&&!sameCategory(post.author,defaultName));
  return {name:post.author||defaultName,bio:post.authorBio||(guest?'':layout.authorBio||site.aboutPage.intro),
    photo:post.authorPhoto||(guest?'':layout.authorPhoto||site.aboutPage.image),href:guest?'':layout.authorHref,guest};
}

function AuthorProfile({profile,children}:{profile:ReturnType<typeof authorProfile>;children?:ReactNode}) {
  return <div className="rml-blog-profile">
    {profile.photo&&<img src={profile.photo} alt="" width="200" height="200" loading="lazy" decoding="async"/>}
    <div><strong>{profile.href?<a href={profile.href}>{profile.name}</a>:profile.name}</strong>
      {profile.bio&&<p>{profile.bio}</p>}{children}</div>
  </div>;
}

function ArticleView({site,post,posts,links,preview,canonical}:{
  site:Site;post:BlogPost;posts:BlogPost[];links:BlogLinks;preview:boolean;canonical:string;
}) {
  const {articleLayout:layout,navLabel}=site.blog;
  const profile=authorProfile(site,post);
  const recent=layout.showRecent?recentBlogPosts(posts).filter((item)=>item.id!==post.id).slice(0,layout.recentLimit):[];
  const archive=layout.showArchive?blogArchive(posts).slice(0,layout.archiveLimit):[];
  const related=layout.showRelated?relatedBlogPosts(posts,post,layout.relatedLimit):[];
  const fullUrl=/^https?:\/\//.test(canonical);
  return <>
    <header className="rml-blog-article-hero">
      <div className="rml-page-container">
        {post.sample&&<p className="rml-page-kicker">Sample article</p>}
        <nav className="rml-blog-breadcrumb" aria-label="Breadcrumb"><a href={links.list()}>{navLabel}</a><PageArrow/><span aria-current="page">{post.title}</span></nav>
        {preview&&!post.published&&<p className="rml-blog-draft">Unpublished article · draft preview</p>}
        <h1 className="rml-page-title"><ArticleTitle post={post}/></h1>
        <div className="rml-blog-byline">
          {layout.showCategory&&post.category&&<a href={links.list({category:post.category})}>{post.category}</a>}
          {layout.showDate&&<DateLabel date={post.publishedAt}/>}
          {layout.showByline&&profile.name&&<span>By {profile.name}</span>}
        </div>
        {layout.showExcerpt&&post.excerpt&&<p className="rml-page-lede"><ArticleExcerpt post={post}/></p>}
      </div>
    </header>
    <div className="rml-blog-reading rml-page-container" data-author={layout.showAuthor||undefined} data-sidebar={Boolean(recent.length||archive.length)||undefined}>
      <article className="rml-blog-article" aria-label={post.title}>
        {layout.showCover&&post.image&&<img className="rml-blog-cover" src={post.image} alt={post.imageAlt} width="1200" height="750" fetchPriority="high" decoding="async"/>}
        {post.body?<BlogBody body={post.body} document={post.bodyRich}/>:<p className="rml-blog-empty-copy">This draft has no article text yet.</p>}
        {layout.showShare&&fullUrl&&<section className="rml-blog-share" aria-label={layout.shareTitle||'Share this article'}>
          <h2>{layout.shareTitle}</h2><ul>
            <li><a href={'https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(canonical)} target="_blank" rel="noopener noreferrer">Facebook</a></li>
            <li><a href={'https://www.linkedin.com/sharing/share-offsite/?url='+encodeURIComponent(canonical)} target="_blank" rel="noopener noreferrer">LinkedIn</a></li>
            <li><a href={'mailto:?subject='+encodeURIComponent(post.title)+'&body='+encodeURIComponent(canonical)}>Email</a></li>
          </ul>
        </section>}
        {layout.showAuthorCard&&(profile.bio||profile.photo)&&<div className="rml-blog-author-card"><AuthorProfile profile={profile}/></div>}
        {related.length>0&&<section className="rml-blog-related" aria-label={layout.relatedTitle||'Related articles'}>
          <h2>{layout.relatedTitle}</h2><ul>{related.map((item)=><li key={item.id}><a href={links.post(item)}>
            {item.image&&<img src={item.image} alt="" width="320" height="200" loading="lazy" decoding="async"/>}<span><ArticleTitle post={item}/></span>
          </a></li>)}</ul>
        </section>}
        {layout.backLabel&&<a className="rml-page-button rml-page-button-soft rml-blog-back" href={links.list()}>{layout.backLabel}</a>}
      </article>
      {layout.showAuthor&&<aside className="rml-blog-author" aria-label={layout.authorTitle||'About the author'}>
        <h2>{layout.authorTitle}</h2>
        <AuthorProfile profile={profile}>{layout.showAuthorSocials&&!profile.guest&&<FooterSocialLinks settings={site.contactPage}/>}</AuthorProfile>
      </aside>}
      {(recent.length>0||archive.length>0)&&<aside className="rml-blog-sidebar" aria-label="More from the blog">
        {recent.length>0&&<section><h2>{layout.recentTitle}</h2><ul>{recent.map((item)=><li key={item.id}>
          {item.category&&<p>{item.category}</p>}<a href={links.post(item)}><ArticleTitle post={item}/></a>
        </li>)}</ul></section>}
        {archive.length>0&&<section className="rml-blog-archive"><h2>{layout.archiveTitle}</h2><ul>{archive.map(({month,count})=><li key={month}>
          <a href={links.list({month})}>{monthName(month)} <span>({count})</span></a>
        </li>)}</ul></section>}
      </aside>}
    </div>
  </>;
}

export function BlogView({site,post,preview=false,editing=false,base='',filters={}}:{
  site:Site;post?:BlogPost;preview?:boolean;editing?:boolean;base?:string;filters?:BlogFilters;
}) {
  const page=withBlogDefaults(site.blog);
  const normalizedSite={...site,blog:page};
  const drafts=preview||editing;
  const posts=drafts?page.posts:publishedBlogPosts(page);
  const links:BlogLinks={
    list(filter={}) {
      const query=new URLSearchParams(drafts?{page:'blog'}:{});
      if(filter.month)query.set('month',filter.month);
      if(filter.category)query.set('category',filter.category);
      return (drafts?'/preview':'/blog')+(query.size?'?'+query:'');
    },
    post(item) { return drafts?'/preview?page=blog&post='+encodeURIComponent(item.slug):blogPostPath(item); },
  };
  const entry=post?page.posts.find((item)=>item.id===post.id)??post:undefined;
  const canonical=entry?(entry.seo.canonical||(base?new URL(blogPostPath(entry),base).href:blogPostPath(entry))):'';
  const author=entry?.author||page.articleLayout.authorName||site.aboutPage.name;
  const schema=entry&&base&&!drafts?{
    '@context':'https://schema.org','@type':'BlogPosting',headline:entry.title,description:entry.excerpt,
    mainEntityOfPage:{'@type':'WebPage','@id':canonical},url:canonical,
    ...(author?{author:{'@type':'Person',name:author}}:{}),
    ...(entry.category?{articleSection:entry.category}:{}),
    ...(entry.publishedAt?{datePublished:entry.publishedAt}:{}),
    ...(entry.image?{image:[new URL(entry.image,base).href]}:{}),
  }:null;
  const enabled=page.sectionOrder.filter((section)=>section.enabled&&section.id!=='intro');
  return <SiteView site={normalizedSite} preview={preview} editing={editing} blogPage blogSlug={entry?.slug} routeVariant={JSON.stringify(filters)}>
    {schema&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJson(schema)}}/>}
    <main id="blog-main" className="rml-blog rml-page-surface rml-page-surface-fade" data-page-animate={editing?undefined:''} tabIndex={-1} data-leading-intro={entry?true:undefined}>
      <PageBackdrop/>
      {entry?<>
        <ArticleView site={normalizedSite} post={entry} posts={posts} links={links} preview={preview} canonical={canonical}/>
        {enabled.some(({id})=>id==='contact')&&<BlogContact site={normalizedSite} editing={editing}/>}
      </>:<>
        <header className="rml-blog-label rml-page-container" data-editor-area={editing?'blog:listing':undefined}>
          <p className="rml-page-kicker" data-editor-fields={editing?'navLabel':undefined}>{page.navLabel}</p>
          <h1 className="rml-blog-sr-only">{page.title}</h1>
        </header>
        {enabled.map(({id})=>{
          switch(id) {
            case 'partners':return <Partners key={id} page={page} editing={editing}/>;
            case 'posts':return <ArticleGrid key={id} page={page} posts={posts} links={links} filters={filters} editing={editing}/>;
            case 'testimonial':return <Testimonial key={id} page={page} editing={editing}/>;
            case 'contact':return <BlogContact key={id} site={normalizedSite} editing={editing}/>;
          }
        })}
      </>}
    </main>
  </SiteView>;
}
