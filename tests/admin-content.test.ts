import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { fields, initialSite, type User } from '../lib/site';
import type { Permission } from '../lib/permissions';
import { ContentWorkspace, contentSelection } from '../app/admin/content-workspace';
import { AboutEditor } from '../app/admin/about-editor';
import { BlogEditor } from '../app/admin/blog-editor';
import { CaseStudiesEditor } from '../app/admin/case-studies-editor';
import { ContactEditor } from '../app/admin/contact-editor';
import { FooterEditor } from '../app/admin/footer-editor';
import { WebsiteEditor } from '../app/admin/editor';
import { ReviewsEditor } from '../app/admin/reviews-editor';
import { VisualEditor } from '../app/admin/visual-editor';
import { visibleContentField } from '../lib/site-content-fields';

const member=(permissions:Permission[]):User=>({id:2,name:'Test member',email:'member@example.test',role:'editor',permissions});

test('legacy Footer selection recovers to Home fields without granting content rights',()=>{
  const user=member(['content']);
  for(const mode of ['visual','fields','email']) {
    assert.deepEqual(contentSelection(user,'footer',mode),{page:'home',mode:'fields'});
  }
  assert.deepEqual(contentSelection(member(['seo']),'footer','fields'),{page:'about',mode:'fields'});
  assert.deepEqual(contentSelection(member(['appearance']),'footer','fields'),{page:'home',mode:'visual'});
  assert.deepEqual(contentSelection(member(['publish']),'footer','fields'),{page:'home',mode:'visual'});
});

test('About SEO access selects fields without granting visual content editing',()=>{
  const user=member(['seo']);
  assert.deepEqual(contentSelection(user,'about','fields'),{page:'about',mode:'fields'});
  assert.deepEqual(contentSelection(user,'about','visual'),{page:'about',mode:'fields'});
  assert.deepEqual(contentSelection(member(['content']),'about','fields'),{page:'about',mode:'fields'});
  assert.deepEqual(contentSelection(member(['publish']),'about','fields'),{page:'about',mode:'visual'});
});

test('About editor renders only the controls the member can change',()=>{
  const render=(canEditContent:boolean,canEditSeo:boolean)=>renderToStaticMarkup(createElement(AboutEditor,{
    site:initialSite,change:()=>{},canEditContent,canEditSeo,
  }));
  const metadataOnly=render(false,true);
  assert.ok(metadataOnly.includes('About page SEO'));
  assert.ok(!metadataOnly.includes('About page introduction'));
  assert.ok(!metadataOnly.includes('Experience highlights'));
  const contentOnly=render(true,false);
  assert.ok(contentOnly.includes('About page introduction'));
  assert.ok(contentOnly.includes('Experience highlights'));
  assert.ok(!contentOnly.includes('Meta description'));
  assert.equal(render(false,false),'');
});

test('Case Studies has page fields, visual controls and scoped SEO access',()=>{
  const change=()=>{};
  assert.deepEqual(contentSelection(member(['seo']),'case-studies','visual'),{page:'case-studies',mode:'fields'});
  assert.deepEqual(contentSelection(member(['content']),'case-studies','visual'),{page:'case-studies',mode:'visual'});
  const workspace=(permissions:Permission[])=>{
    const user=member(permissions);
    return renderToStaticMarkup(createElement(ContentWorkspace,{site:initialSite,change,user,disabled:false,
      selection:contentSelection(user,'case-studies','fields'),onSelect:()=>{}}));
  };
  assert.match(workspace(['content']),/<option value="case-studies" selected="">Case Studies<\/option>/);
  assert.match(workspace(['content']),/Section order and visibility/);
  assert.doesNotMatch(workspace(['content']),/Meta description/);
  assert.match(workspace(['seo']),/Case Studies page SEO/);
  assert.doesNotMatch(workspace(['seo']),/Case Studies introduction|Add case study/);
  const cases=renderToStaticMarkup(createElement(CaseStudiesEditor,{site:initialSite,change,section:'cases',canEditContent:true,canEditSeo:false}));
  assert.match(cases,/Add case study/);
  assert.match(cases,/Add metric/);
  assert.match(cases,/Add image/);
  assert.match(cases,/Image 1 URL/);
  assert.match(cases,/Full-size image URL/);
  const visual=renderToStaticMarkup(createElement(VisualEditor,{site:initialSite,change,user:member(['content']),disabled:false,
    page:'case-studies',openFields:()=>{}}));
  assert.match(visual,/case-studies:cases/);
  assert.match(visual,/case-studies:links/);
});

test('Home field list and visual inspector omit retired controls and keep the live hero fields',()=>{
  const site=structuredClone(initialSite);
  site.fields['n3.1.3.1.3.1.0.t0']='Saved legacy note';
  const change=()=>{};
  const fieldsEditor=renderToStaticMarkup(createElement(WebsiteEditor,{site,change}));
  const visualEditor=renderToStaticMarkup(createElement(VisualEditor,{
    site,change,user:member(['content']),disabled:false,page:'home',openFields:()=>{},
  }));
  for(const markup of [fieldsEditor,visualEditor]) {
    assert.match(markup,/id="n3\.1\.3\.1\.2\.0\.src"/);
    assert.doesNotMatch(markup,/Saved legacy note|Business-focused growth|Decisions backed by data/);
  }
  assert.equal(visibleContentField('n2.0.1.1.href'),false);
  assert.equal(visibleContentField('n3.17.0.1.0.3.t0'),false);
  assert.equal(visibleContentField('n3.17.0.1.0.1.t0'),true);
});

test('Blog and Contact content editors show the live controls without the retired introductions',()=>{
  const site=structuredClone(initialSite);
  site.blog.eyebrow='Saved legacy Blog eyebrow';
  site.contactPage.intro='Saved legacy Contact intro';
  const change=()=>{};
  const blog=renderToStaticMarkup(createElement(BlogEditor,{site,change,canEditContent:true,canEditSeo:true}));
  assert.match(blog,/Blog label and navigation text/);
  assert.match(blog,/Show category filters/);
  assert.match(blog,/Add partner/);
  assert.doesNotMatch(blog,/Saved legacy Blog eyebrow|Home breadcrumb label|Partner name 1|Fill empty Blog sections/);
  const contact=renderToStaticMarkup(createElement(ContactEditor,{site,change,section:'page'}));
  assert.match(contact,/Contact background image/);
  assert.doesNotMatch(contact,/Saved legacy Contact intro|Link text on the home page/);
  const homeLink=renderToStaticMarkup(createElement(ContactEditor,{site,change,section:'home-link'}));
  assert.match(homeLink,/Link text on the home page/);
  assert.doesNotMatch(homeLink,/Contact background image/);
});

test('Footer editor keeps content and the shared logo available after removing theme controls',()=>{
  const markup=renderToStaticMarkup(createElement(FooterEditor,{site:initialSite,change:()=>{}}));
  const expected=['shared.logo',...Object.keys(fields).filter((key)=>fields[key].group==='footer'&&!key.startsWith('n4.0.1.1.'))];
  assert.ok(expected.length>1);
  for(const fieldId of expected)assert.ok(markup.includes('id="'+fieldId+'"'),fieldId);
  const home=renderToStaticMarkup(createElement(WebsiteEditor,{site:initialSite,change:()=>{},initialTab:'footer'}));
  assert.ok(home.includes('Shared footer'));
  assert.ok(!home.includes('Website color theme'));
  for(const fieldId of expected)assert.ok(home.includes('id="'+fieldId+'"'),fieldId);
});

test('Home owns review and footer tabs while page choices omit the former Footer page',()=>{
  const markup=renderToStaticMarkup(createElement(ContentWorkspace,{
    site:initialSite,change:()=>{},user:member(['content']),disabled:false,
    selection:{page:'home',mode:'fields'},onSelect:()=>{},
  }));
  assert.ok(markup.includes('>Client reviews</button>'));
  assert.ok(markup.includes('<option value="reviews">Client reviews</option>'));
  assert.ok(markup.includes('>Footer</button>'));
  assert.ok(!markup.includes('<option value="footer"'));
  for(const permissions of [['appearance'],['publish']] as Permission[][]) {
    assert.deepEqual(contentSelection(member(permissions),'home','fields'),{page:'home',mode:'visual'});
  }
  const restricted=renderToStaticMarkup(createElement(ContentWorkspace,{
    site:initialSite,change:()=>{},user:member(['seo']),disabled:false,
    selection:{page:'home',mode:'fields'},onSelect:()=>{},
  }));
  assert.ok(!restricted.includes('>Client reviews</button>'));
  assert.ok(!restricted.includes('>Edit client reviews</button>'));
  assert.ok(!restricted.includes('>Footer</button>'));
  assert.deepEqual(contentSelection(member(['content']),'home','reviews'),{page:'home',mode:'reviews'});
  const reviewMode=renderToStaticMarkup(createElement(ContentWorkspace,{
    site:initialSite,change:()=>{},user:member(['content']),disabled:false,
    selection:{page:'home',mode:'reviews'},onSelect:()=>{},
  }));
  assert.match(reviewMode,/Show client reviews on Home/);
  assert.match(reviewMode,/Add image review/);
  assert.match(reviewMode,/Add video review/);
});

test('review fields retain editable copy, attribution, rating and explicit sample controls',()=>{
  const site=structuredClone(initialSite);
  site.reviews.items[0]={...site.reviews.items[0],quote:'Clear <care> & communication.',name:'A client',role:'Owner',rating:4,sample:false};
  const markup=renderToStaticMarkup(createElement(ReviewsEditor,{site,change:()=>{}}));
  assert.ok(markup.includes('Clear &lt;care&gt; &amp; communication.'));
  assert.ok(markup.includes('value="A client"'));
  assert.ok(markup.includes('value="Owner"'));
  assert.ok(markup.includes('<option value="4" selected="">4 stars</option>'));
  assert.ok(markup.includes('Mark review 1 as a sample'));
  assert.ok(markup.includes('Move review 1 earlier'));
  assert.ok(markup.includes('Remove review 1'));
  assert.ok(markup.includes('>Add text review</button>'));
  const home=renderToStaticMarkup(createElement(WebsiteEditor,{site,change:()=>{},initialTab:'reviews'}));
  assert.ok(home.includes('Clear &lt;care&gt; &amp; communication.'));
});
