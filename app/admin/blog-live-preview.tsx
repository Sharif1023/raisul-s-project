'use client';

import type {CSSProperties} from 'react';
import type {Blog,BlogPost} from '../../lib/blog';
import {legacyBlogDocument} from '../../lib/blog-rich-text';
import {fonts,palettesFor,type Site} from '../../lib/site';
import {BlogRichText} from '../blog/blog-rich-text';
import '../detail-page.css';
import '../blog/blog.css';
import './blog-rich-editor.css';

export function BlogLivePreview({post,layout,appearance}:{post:BlogPost;layout:Blog['articleLayout'];appearance:Site['appearance']}) {
  const palette=palettesFor(appearance)[appearance.theme];
  const values={...palette.modes[appearance.mode].values,...palette.style,
    '--body-font':fonts[appearance.bodyFont],
    '--heading-font':appearance.headingFont==='theme'?palette.style['--heading-font']||fonts.manrope:fonts[appearance.headingFont],
  } as CSSProperties;
  const title=post.titleRich?<BlogRichText document={post.titleRich} inline allowLinks={false}/>:post.title||'Untitled article';
  const excerpt=post.excerptRich?<BlogRichText document={post.excerptRich} inline allowLinks={false}/>:post.excerpt;
  return <section className="rml-blog-live rml-stack" aria-label="Live article preview">
    <div className="rml-blog-live-article" style={values}>
      <h3>Article preview</h3>
      <p className="rml-page-title">{title}</p>
      {layout.showExcerpt&&post.excerpt&&<p className="rml-page-lede">{excerpt}</p>}
      {layout.showCover&&post.image&&<img className="rml-blog-cover" src={post.image} alt={post.imageAlt} width="1200" height="750" loading="lazy"/>}
      {post.body?<div className="rml-blog-body" onClick={event=>{
        if(event.target instanceof Element&&event.target.closest('a'))event.preventDefault();
      }}><BlogRichText document={post.bodyRich??legacyBlogDocument(post.body)}/></div>:
        <p className="rml-muted">This draft has no article text yet.</p>}
    </div>
    <div className="rml-blog-live-card" style={values}>
      <h3>Blog card preview</h3>
      <div className="rml-blog-card rml-blog-card-copy">
        <h4>{title}</h4>
        {post.excerpt&&<p className="rml-blog-card-excerpt">{excerpt}</p>}
      </div>
    </div>
  </section>;
}
