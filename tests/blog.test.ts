import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { addBlogStarterContent,blogContent,blogFilters,blogPostPath,blogPostSchema,blogSchema,blogSeo,defaultBlogListing,initialBlog,newBlogPost,publishedBlogPosts } from '../lib/blog';
import type { BlogRichDocument } from '../lib/blog-rich-text';
import { initialSite,siteSchema,withSiteDefaults,type Site } from '../lib/site';
import { blogMetadata } from '../app/blog/metadata';
import { BlogEditor } from '../app/admin/blog-editor';
import { contentSelection } from '../app/admin/content-workspace';
import type { User } from '../lib/site';

register('./ignore-css.mjs',import.meta.url);
const { BlogView,BlogBody }=await import('../app/blog/blog-view');
function article() { return {...newBlogPost(),title:'An article for testing',slug:'article-for-testing',excerpt:'A short test excerpt.',body:'First paragraph.\n\n## A useful heading\n\nSecond paragraph.',author:'Test author',publishedAt:'2026-12-11'}; }

test('Blog defaults show the preview articles and sections with independent editable content',()=>{
  assert.ok(blogSchema.safeParse(initialBlog).success);
  assert.equal(initialBlog.posts.length,6);
  assert.ok(initialBlog.posts.every((post)=>post.sample&&post.published));
  const {blog,...legacy}=structuredClone(initialSite);
  const parsed=siteSchema.parse(legacy);
  assert.deepEqual(parsed.blog,initialBlog);
  const served=withSiteDefaults(legacy as Site);
  assert.deepEqual(served.blog,initialBlog);
  served.blog.posts.push(article());
  assert.equal(initialBlog.posts.length,6);
  assert.equal(blog.posts.length,6);
  const html=renderToStaticMarkup(createElement(BlogView,{site:initialSite}));
  assert.match(html,/Insights for smarter marketing/);
  assert.match(html,/<p class="rml-page-kicker">Blog<\/p>/);
  assert.match(html,/class="rml-page-backdrop"/);
  assert.match(html,/aria-label="Article categories"/);
  assert.match(html,/href="\/blog" aria-current="true">All categories<\/a>/);
  assert.doesNotMatch(html,/aria-label="Marketing topics"|class="rml-blog-hero"/);
  assert.match(html,/Preview of the optional testimonial section/);
  assert.equal((html.match(/class="rml-blog-card reveal"/g)||[]).length,6);
  const canvas=renderToStaticMarkup(createElement(BlogView,{site:initialSite,preview:true,editing:true}));
  assert.match(canvas,/data-editor-area="blog:listing"/);
  assert.doesNotMatch(canvas,/class="rml-blog-hero"|aria-label="Marketing topics"/);
  const post=initialBlog.posts[0];
  const reading=renderToStaticMarkup(createElement(BlogView,{site:initialSite,post,base:'https://example.com'}));
  assert.match(reading,/class="rml-page-backdrop"/);
  for (const copy of ['Sample article','Recent articles','Archive','Related articles','Preview editorial team']) assert.ok(reading.includes(copy));
  assert.deepEqual(blogMetadata(initialSite,'https://example.com',post).robots,{index:false,follow:false});
});

test('old blank installs gain samples once and customized or emptied Blogs remain editable',()=>{
  const {starterInitialized:_marker,...previous}=structuredClone(initialBlog);
  const blank={...previous,title:'Notes on strategy, advertising & measurement.',eyebrow:'Insights & ideas',
    intro:'Practical perspectives on clearer campaigns, reliable measurement and meaningful business growth.',
    listing:structuredClone(defaultBlogListing),posts:[]};
  const restored=blogSchema.parse(blank);
  assert.deepEqual(restored,initialBlog);
  assert.deepEqual(withSiteDefaults({...initialSite,blog:blank} as unknown as Site).blog,restored);

  const custom={...blank,title:'Our articles',posts:[article()]};
  const existing=blogSchema.parse(custom);
  const filled=addBlogStarterContent(existing);
  assert.deepEqual(existing.posts,[custom.posts[0]]);
  assert.deepEqual(filled.posts,existing.posts);
  assert.equal(filled.title,custom.title);
  assert.equal(filled.listing.partners.length,5);

  const edited={...restored,...blank,starterInitialized:true};
  assert.deepEqual(blogSchema.parse(edited).posts,[]);
  assert.deepEqual(withSiteDefaults({...initialSite,blog:edited} as unknown as Site).blog.posts,[]);
});

test('Blog validates unique slugs and identities, safe URLs, section order and publication content',()=>{
  const post=article();
  const valid={...initialBlog,posts:[post]};
  assert.ok(blogSchema.safeParse(valid).success);
  assert.ok(blogSchema.safeParse({...initialBlog,posts:[newBlogPost()]}).success);
  for(const patch of [{slug:'Unsafe Slug'},{slug:'../admin'},{slug:'double--dash'},{slug:'-start'},
    {image:'javascript:alert(1)'},{seo:{...post.seo,canonical:'https://user:secret@example.com'}},
    {publishedAt:'2026-02-30'},{published:true,body:''},{published:true,excerpt:''}]) {
    assert.equal(blogSchema.safeParse({...valid,posts:[{...post,...patch}]}).success,false);
  }
  assert.equal(blogSchema.safeParse({...valid,posts:[post,{...post,id:crypto.randomUUID()}]}).success,false);
  assert.equal(blogSchema.safeParse({...valid,posts:[post,{...post,slug:'second-article'}]}).success,false);
  assert.equal(blogSchema.safeParse({...valid,posts:Array.from({length:51},newBlogPost)}).success,false);
  assert.equal(blogSchema.safeParse({...valid,sectionOrder:[{id:'intro',enabled:true},{id:'intro',enabled:true},{id:'posts',enabled:true}]}).success,false);
  assert.equal(blogPostPath(post),'/blog/article-for-testing');
  assert.notEqual(newBlogPost().id,newBlogPost().id);
});

test('Blog permission projections separate article content and explicit metadata',()=>{
  const blog=structuredClone(initialBlog);
  const before=blogSeo(blog);
  blog.posts.push(article());
  assert.deepEqual(blogSeo(blog),before,'default article SEO does not require an extra grant to add content');
  const content=blogContent(blog);
  blog.posts[0].seo.title='Edited metadata';
  assert.deepEqual(blogContent(blog),content);
  assert.notDeepEqual(blogSeo(blog),before);
  const metadata=blogSeo(blog);
  blog.posts[0].body='Changed body';
  assert.deepEqual(blogSeo(blog),metadata);
  assert.notDeepEqual(blogContent(blog),content);
});

test('Blog limits aggregate serialized bytes including multilingual article content',()=>{
  const posts=Array.from({length:50},()=>({...newBlogPost(),body:'ব'.repeat(15000)}));
  const valid={...initialBlog,posts:posts.slice(0,40)};
  assert.ok(blogSchema.safeParse(valid).success);
  const oversized=blogSchema.safeParse({...valid,posts});
  assert.equal(oversized.success,false);
  if(!oversized.success)assert.ok(oversized.error.issues.some((issue)=>issue.message.includes('below 2 MB')));
});

test('Blog lists only published articles publicly and keeps unpublished content in authenticated preview',()=>{
  const site=structuredClone(initialSite);
  const published={...article(),published:true};
  const draft={...article(),id:crypto.randomUUID(),slug:'unpublished-article',title:'Unpublished title'};
  site.blog.posts=[published,draft];
  assert.deepEqual(publishedBlogPosts(site.blog),[published]);
  const html=renderToStaticMarkup(createElement(BlogView,{site}));
  assert.equal((html.match(/<h1\b/g)||[]).length,1);
  assert.ok(html.includes('An article for testing'));
  assert.ok(!html.includes('Unpublished title'));
  assert.ok(html.includes('href="/blog/article-for-testing"'));
  const preview=renderToStaticMarkup(createElement(BlogView,{site,preview:true}));
  assert.ok(preview.includes('Unpublished title'));
  assert.ok(preview.includes('/preview?page=blog&amp;post=unpublished-article'));
  site.blog.posts=[];
  const empty=renderToStaticMarkup(createElement(BlogView,{site}));
  assert.ok(empty.includes(initialBlog.emptyTitle));
});

test('Blog section configuration changes order, preserves one H1 and hides article lists',()=>{
  const site=structuredClone(initialSite);
  site.blog.posts=[{...article(),published:true}];
  site.blog.sectionOrder=[{id:'contact',enabled:true},{id:'posts',enabled:true},{id:'intro',enabled:false}];
  let html=renderToStaticMarkup(createElement(BlogView,{site}));
  assert.equal((html.match(/<h1\b/g)||[]).length,1);
  assert.ok(html.indexOf('rml-blog-contact-inner')<html.indexOf('rml-blog-grid'));
  site.blog.sectionOrder[1].enabled=false;
  html=renderToStaticMarkup(createElement(BlogView,{site}));
  assert.ok(!html.includes('An article for testing'));
});

test('Existing Blog orders and published articles gain the new editable fields without losing settings',()=>{
  const site=structuredClone(initialSite);
  const {listing:_listing,articleLayout,starterInitialized:_marker,...existing}=site.blog;
  const {category,authorBio,authorPhoto,relatedIds,...oldPost}={...article(),published:true};
  const saved={...existing,sectionOrder:[{id:'contact',enabled:false},{id:'intro',enabled:true},{id:'posts',enabled:true}],posts:[oldPost]};
  const parsed=blogSchema.parse(saved);
  assert.deepEqual(parsed.listing,defaultBlogListing);
  assert.deepEqual(parsed.articleLayout,articleLayout);
  assert.deepEqual(parsed.sectionOrder.map(({id})=>id),['contact','intro','partners','posts','testimonial']);
  assert.equal(parsed.sectionOrder[0].enabled,false);
  assert.deepEqual(withSiteDefaults({...site,blog:saved} as unknown as Site).blog,parsed);
  assert.equal(parsed.posts[0].body,oldPost.body);
});

test('Blog archive and categories filter published posts and the article sidebars respect settings',()=>{
  const site=structuredClone(initialSite);
  const focus={...article(),published:true,category:'Analytics',author:'Raisul',publishedAt:'2026-12-01'};
  const older={...article(),id:crypto.randomUUID(),slug:'older-article',title:'Earlier marketing notes',published:true,category:'Campaigns',publishedAt:'2026-11-10'};
  const sameCategory={...older,id:crypto.randomUUID(),slug:'older-campaign',title:'Another campaign',category:'campaigns'};
  const hidden={...article(),id:crypto.randomUUID(),slug:'hidden-article',title:'Secret draft',category:'Draft topic',published:false,publishedAt:'2026-11-02'};
  site.blog.posts=[{...focus,relatedIds:[hidden.id,older.id]},older,sameCategory,hidden];
  const filter=blogFilters({month:'2026-11',category:'campaigns'});
  const listing=renderToStaticMarkup(createElement(BlogView,{site,filters:filter}));
  assert.match(listing,/November 2026/);
  assert.match(listing,/Earlier marketing notes/);
  assert.match(listing,/Another campaign/);
  assert.match(listing,/href="\/blog\?month=2026-11">All categories<\/a>/);
  assert.equal((listing.match(/month=2026-11&amp;category=Campaigns" aria-current="true"/g)||[]).length,1);
  assert.doesNotMatch(listing,/category=campaigns" aria-current|An article for testing|Secret draft|Draft topic/);
  site.blog.listing.showFilters=false;
  const unlisted=renderToStaticMarkup(createElement(BlogView,{site,filters:filter}));
  assert.doesNotMatch(unlisted,/aria-label="Article categories"/);
  assert.match(unlisted,/Earlier marketing notes/);
  assert.equal(blogFilters({month:'2026-13'}).month,undefined);
  site.blog.articleLayout.showRecent=false;
  const page=renderToStaticMarkup(createElement(BlogView,{site,post:site.blog.posts[0],base:'https://example.com'}));
  assert.match(page,/About the author/);
  assert.match(page,/href="\/blog\?month=2026-11"/);
  assert.match(page,/Earlier marketing notes/);
  assert.doesNotMatch(page,/Secret draft|Recent articles/);
});

test('article text stays escaped and supports semantic paragraphs, headings and lists',()=>{
  const body='First paragraph.\n\n## Section heading\n\n### Detail heading\n\n- First item\n- Second item\n\n<script>alert(1)</script>';
  const html=renderToStaticMarkup(createElement(BlogBody,{body}));
  assert.ok(html.includes('<h2>Section heading</h2>'));
  assert.ok(html.includes('<h3>Detail heading</h3>'));
  assert.match(html,/<li><p>First item<\/p><\/li>/);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!html.includes('<script>'));
  const site=structuredClone(initialSite);
  const post={...article(),title:'Safe </script> title',published:true};
  const page=renderToStaticMarkup(createElement(BlogView,{site,post,base:'https://example.com'}));
  assert.equal((page.match(/<h1\b/g)||[]).length,1);
  assert.ok(page.includes('application/ld+json'));
  assert.ok(page.includes('"@type":"BlogPosting"'));
  assert.ok(page.includes('Safe \\u003c/script\\u003e title'));
  assert.ok(page.includes('2026-12-11'));
});

test('Blog metadata uses article fallbacks, canonical, social images and index controls',()=>{
  const site=structuredClone(initialSite);
  const post={...article(),image:'/cover.webp',published:true};
  let metadata=blogMetadata(site,'https://example.com',post);
  assert.equal(metadata.title,post.title);
  assert.equal(metadata.description,post.excerpt);
  assert.deepEqual(metadata.alternates,{canonical:'https://example.com/blog/article-for-testing'});
  assert.ok(metadata.openGraph&&'type' in metadata.openGraph);
  assert.equal(metadata.openGraph.type,'article');
  assert.deepEqual(metadata.openGraph?.images,['/cover.webp']);
  post.seo={...post.seo,title:'SEO title',description:'SEO description',canonical:'https://canonical.example/article',index:false};
  metadata=blogMetadata(site,'https://example.com',post);
  assert.equal(metadata.title,'SEO title');
  assert.deepEqual(metadata.robots,{index:false,follow:false});
  site.blog.seo.index=false;
  assert.deepEqual(blogMetadata(site,'https://example.com').robots,{index:false,follow:false});
});

test('formatted titles and excerpts fit the cards and article formatting survives the publish schema',()=>{
  const inline=(content:BlogRichDocument[]):BlogRichDocument=>({type:'doc',content:[{type:'paragraph',content}]});
  const text=(value:string,marks:BlogRichDocument['marks']=[]):BlogRichDocument=>({type:'text',text:value,marks});
  const articleBody:BlogRichDocument={type:'doc',content:[
    {type:'heading',attrs:{level:4,textAlign:'center'},content:[text('Formatted heading')]},
    {type:'paragraph',attrs:{lineHeight:'1.8'},content:[
      text('Red text',[{type:'textStyle',attrs:{color:'#ff0000',fontSize:'24px'}}]),
      text(' and blue text',[{type:'textStyle',attrs:{color:'#0000ff'}},{type:'bold'},{type:'italic'}]),
      text(' Underlined text',[{type:'underline'},{type:'strike'}]),
      text(' Highlighted',[{type:'highlight',attrs:{color:'#ffdd00'}},{type:'blur',attrs:{radius:1.5}}]),
      text(' Linked',[{type:'link',attrs:{href:'/contact'}}]),
    ]},
    {type:'orderedList',attrs:{start:3},content:[{type:'listItem',content:[{type:'paragraph',content:[text('Numbered step')]}]}]},
    {type:'blockquote',content:[{type:'paragraph',content:[text('Block quotation')]}]},
  ]};
  const post=blogPostSchema.parse({...article(),published:true,bodyRich:articleBody,
    titleRich:inline([text('Formatted title',[{type:'bold'}])]),
    excerptRich:inline([text('Blue excerpt',[{type:'textStyle',attrs:{color:'#0000ff'}}])])});
  const persisted=blogSchema.parse(JSON.parse(JSON.stringify({...initialBlog,posts:[post]})));
  const site={...initialSite,blog:persisted};
  assert.equal(persisted.posts[0].title,'Formatted title');
  assert.equal(persisted.posts[0].excerpt,'Blue excerpt');
  assert.match(persisted.posts[0].body,/Red text and blue text/);
  const listing=renderToStaticMarkup(createElement(BlogView,{site}));
  assert.match(listing,/<strong>Formatted title<\/strong>/);
  assert.match(listing,/<p class="rml-blog-card-excerpt"><span style="color:#0000ff">Blue excerpt<\/span><\/p>/);
  const detail=renderToStaticMarkup(createElement(BlogView,{site,post:persisted.posts[0]}));
  assert.match(detail,/<h4 style="text-align:center">Formatted heading<\/h4>/);
  assert.match(detail,/line-height:1\.8/);
  assert.match(detail,/color:#ff0000;font-size:24px/);
  assert.match(detail,/<em><strong><span style="color:#0000ff"> and blue text<\/span><\/strong><\/em>/);
  assert.match(detail,/<s><u> Underlined text<\/u><\/s>/);
  assert.match(detail,/filter:blur\(1\.5px\).*background-color:#ffdd00/);
  assert.match(detail,/<a href="\/contact"> Linked<\/a>/);
  assert.match(detail,/<ol start="3"><li><p>Numbered step<\/p><\/li><\/ol>/);
  assert.match(detail,/<blockquote><p>Block quotation<\/p><\/blockquote>/);
});

test('unsafe rich-text attributes and unsupported nodes are discarded before persistence and rendering',()=>{
  const document:BlogRichDocument={type:'doc',content:[
    {type:'paragraph',attrs:{textAlign:'unknown',lineHeight:'999px',style:'display:none'},content:[
      {type:'text',text:'<b>literal text</b>',marks:[
        {type:'link',attrs:{href:'data:text/plain,unapproved'}},
        {type:'textStyle',attrs:{color:'var(--unapproved)',fontSize:'100vh'}},
        {type:'blur',attrs:{radius:12}},
        {type:'bold',attrs:{style:'display:none'}},
      ]},
    ]},
    {type:'unsupported',attrs:{display:'none'},content:[{type:'text',text:'discarded node'}]},
  ]};
  const parsed=blogPostSchema.parse({...article(),bodyRich:document});
  assert.deepEqual(parsed.bodyRich,{type:'doc',content:[{type:'paragraph',content:[
    {type:'text',text:'<b>literal text</b>',marks:[{type:'bold'}]},
  ]}]});
  const html=renderToStaticMarkup(createElement(BlogBody,{body:parsed.body,document}));
  assert.match(html,/<strong>&lt;b&gt;literal text&lt;\/b&gt;<\/strong>/);
  assert.doesNotMatch(html,/unapproved|discarded node|display:none|filter:/);
});

test('Blog workspace grants SEO fields without article editing or section actions',()=>{
  const user:User={id:2,email:'editor@example.test',name:'SEO editor',role:'editor',permissions:['seo']};
  assert.deepEqual(contentSelection(user,'blog','visual'),{page:'blog',mode:'fields'});
  const site=structuredClone(initialSite);site.blog.posts=[article()];
  const seo=renderToStaticMarkup(createElement(BlogEditor,{site,change:()=>{},canEditContent:false,canEditSeo:true}));
  assert.ok(seo.includes('Blog page SEO'));
  assert.ok(seo.includes('Article SEO'));
  assert.ok(!seo.includes('Add article'));
  assert.ok(!seo.includes('Article text'));
  assert.ok(!seo.includes('Section order'));
  const content=renderToStaticMarkup(createElement(BlogEditor,{site,change:()=>{},section:'posts',canEditContent:true,canEditSeo:false}));
  assert.ok(content.includes('Add article'));
  assert.ok(content.includes('Article text'));
  assert.ok(!content.includes('Meta description'));
});
