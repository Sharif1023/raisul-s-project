import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { initialPageSections,orderedPageSections,pageSectionsSchema } from '../lib/page-sections';
import { aboutPageSchema,aboutSectionIds } from '../lib/about';
import { contactPageSchema,contactSectionIds } from '../lib/contact';
import { servicePageSchema,serviceSectionIds } from '../lib/service-model';
import { initialSite } from '../lib/site';
import { PageSections } from '../app/page-sections';
import { ServiceWorkEditor } from '../app/admin/service-work';

register('./ignore-css.mjs',import.meta.url);
const { AboutView }=await import('../app/about/about-view');
const { ContactView }=await import('../app/contact/contact-view');
const { ServiceView }=await import('../app/service-view');
const { ServiceWorkCarousel }=await import('../app/service-work-carousel');

test('page section schemas require every known section once and default legacy content safely',()=>{
  const ids=['hero','body','contact'] as const;
  const schema=pageSectionsSchema(ids);
  assert.deepEqual(schema.parse(undefined),initialPageSections(ids));
  assert.equal(schema.safeParse([{id:'hero',enabled:true},{id:'hero',enabled:false},{id:'contact',enabled:true}]).success,false);
  assert.equal(schema.safeParse([{id:'hero',enabled:true},{id:'unknown',enabled:true},{id:'contact',enabled:true}]).success,false);
  assert.equal(schema.safeParse([{id:'hero',enabled:true}]).success,false);
  assert.deepEqual(orderedPageSections(ids,[{id:'contact',enabled:false},{id:'unknown',enabled:true}]),[
    {id:'contact',enabled:false},{id:'hero',enabled:true},{id:'body',enabled:true},
  ]);
  const {sectionOrder:aboutOrder,...aboutLegacy}=initialSite.aboutPage;
  const {sectionOrder:contactOrder,...contactLegacy}=initialSite.contactPage;
  const {sectionOrder:serviceOrder,...serviceLegacy}=initialSite.servicePages['google-ads'];
  assert.deepEqual(aboutPageSchema.parse(aboutLegacy).sectionOrder,aboutOrder);
  assert.deepEqual(contactPageSchema.parse(contactLegacy).sectionOrder,contactOrder);
  assert.deepEqual(servicePageSchema.parse(serviceLegacy).sectionOrder,serviceOrder);
});

test('the shared renderer changes DOM order, omits disabled sections and preserves an H1',()=>{
  const ids=['hero','body','contact'] as const;
  const html=renderToStaticMarkup(createElement(PageSections,{ids,heroId:'hero',title:'Page title',value:[
    {id:'contact',enabled:true},{id:'hero',enabled:false},{id:'body',enabled:true},
  ],children:[
    createElement('section',{'data-page-section':'hero',key:'hero'},createElement('h1',null,'Visible hero')),
    createElement('section',{'data-page-section':'body',key:'body'},'Body content'),
    createElement('section',{'data-page-section':'contact',key:'contact'},'Contact content'),
  ]}));
  assert.equal((html.match(/<h1\b/g)||[]).length,1);
  assert.ok(html.includes('class="sr-only">Page title</h1>'));
  assert.ok(!html.includes('Visible hero'));
  assert.ok(html.indexOf('Contact content')<html.indexOf('Body content'));
});

test('About, Contact and every service honor independent section settings without removing main landmarks',()=>{
  const site=structuredClone(initialSite);
  site.aboutPage.sectionOrder=initialPageSections(aboutSectionIds).map((item)=>({...item,enabled:item.id==='story'}));
  site.contactPage.sectionOrder=initialPageSections(contactSectionIds).map((item)=>({...item,enabled:item.id==='channels'}));
  const about=renderToStaticMarkup(createElement(AboutView,{site}));
  const contact=renderToStaticMarkup(createElement(ContactView,{site}));
  assert.ok(about.includes('id="about-main"'));
  assert.ok(about.includes('data-page-section="story"'));
  assert.ok(!about.includes('data-page-section="hero"'));
  assert.ok(contact.includes('id="contact-main"'));
  assert.ok(!contact.includes('Consultation progress'));
  assert.equal((about.match(/<h1\b/g)||[]).length,1);
  assert.equal((contact.match(/<h1\b/g)||[]).length,1);
  for(const slug of ['facebook-ads-2','google-ads','web-analytics'] as const){
    site.servicePages[slug].sectionOrder=[
      {id:'contact',enabled:true},...initialPageSections(serviceSectionIds).filter((item)=>item.id!=='contact').map((item)=>({...item,enabled:item.id==='hero'})),
    ];
    const html=renderToStaticMarkup(createElement(ServiceView,{site,slug,base:'https://example.com'}));
    assert.ok(html.includes('id="service-main"'));
    assert.ok(html.indexOf('data-page-section="contact"')<html.indexOf('data-page-section="hero"'));
    assert.ok(!html.includes('href="#service-offerings"'));
    assert.equal((html.match(/<h1\b/g)||[]).length,1);
  }
});

test('Offering cards keep the bundled background for older content and honor saved overrides',()=>{
  const site=structuredClone(initialSite);
  const slug='facebook-ads-2';
  const page=site.servicePages[slug];
  const [legacy,custom,flat,hidden]=page.offerings;
  page.offerings=[legacy,{...custom,image:'/custom.webp',badge:'Custom badge',badgeColor:'#c18433',ctaLabel:'Schedule a call',ctaHref:'/contact'},
    {...flat,image:'',ctaHref:''},{...hidden,visible:false}];
  site.servicePages[slug]=servicePageSchema.parse(page);
  const html=renderToStaticMarkup(createElement(ServiceView,{site,slug,base:'https://example.com'}));
  assert.match(html,/rml-offering-image[^<]*<img[^>]+src="\/assets\/service\/offering-meta\.webp"/);
  assert.match(html,/rml-offering-image[^<]*<img[^>]+src="\/custom\.webp"/);
  assert.match(html,/background-color:#c18433/);
  assert.match(html,/Custom badge/);
  assert.match(html,/href="\/contact"[^>]+class="rml-gradient-card-cta[^>]+>Schedule a call/);
  assert.equal((html.match(/class="rml-offering-image"/g)||[]).length,2);
  assert.ok(!html.includes(hidden.title));
});

test('Related Work presents the active project, accessible navigation and decorative images',()=>{
  const projects=['First project','Second project','Third project'].map((title,index)=>({
    title,body:'Project details',image:index===0?'':'/project.webp',alt:'Campaign screenshot',href:'/sample-'+index,
  }));
  const props={label:'Related work',fallbackImage:'/assets/service/offering-meta.webp'};
  const html=renderToStaticMarkup(createElement(ServiceWorkCarousel,{...props,autoplay:true,projects}));
  assert.ok(html.includes('aria-roledescription="carousel"'));
  assert.match(html,/<h3>First project<\/h3>/);
  assert.match(html,/href="\/sample-0"/);
  assert.doesNotMatch(html,/href="\/sample-1"/);
  assert.match(html,/Show project 2: Second project/);
  assert.match(html,/Show project 3: Third project/);
  assert.match(html,/src="\/assets\/service\/offering-meta\.webp" alt=""/);
  assert.ok(html.includes('Previous project'));
  assert.ok(html.includes('Next project'));
  assert.ok(html.includes('Pause slideshow'));
  const single=renderToStaticMarkup(createElement(ServiceWorkCarousel,{...props,projects:projects.slice(0,1)}));
  assert.ok(single.includes('First project'));
  assert.ok(!single.includes('aria-roledescription="carousel"'));
  assert.doesNotMatch(single,/Next project|Pause slideshow/);
  assert.equal(renderToStaticMarkup(createElement(ServiceWorkCarousel,{...props,projects:[]})),'');
});

test('Related work shows how to enable a hidden section from its editor',()=>{
  const service=structuredClone(initialSite.servicePages['google-ads']);
  const render=()=>renderToStaticMarkup(createElement(ServiceWorkEditor,{service,change:()=>{}}));
  assert.doesNotMatch(render(),/Show Related work/);
  service.sectionOrder=service.sectionOrder.map((item)=>item.id==='examples'?{...item,enabled:false}:item);
  assert.match(render(),/Related work is hidden on this service page/);
  assert.match(render(),/Show Related work/);
  assert.match(render(),/Add project/);
});
