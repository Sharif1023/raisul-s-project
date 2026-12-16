import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { aboutAiPrompt, aboutAiProviderIds, aboutAiUrl, aboutPageSchema } from '../lib/about';
import { caseStudyHomeProjects, caseStudiesPath, initialCaseStudiesPage, newCaseStudy, newCaseStudyImage } from '../lib/case-studies';
import { fields, initialSite, siteSchema, withSiteDefaults, type Site } from '../lib/site';
import { SiteView } from '../app/site-view';
import { SocialLinks } from '../app/social-links';
import { adminEntrySchema } from '../lib/admin-entry';

register('./ignore-css.mjs',import.meta.url);
const { AboutView }=await import('../app/about/about-view');
const { CaseStudiesView }=await import('../app/case-studies/case-studies-view');

test('legacy saved content receives About and social defaults while retaining existing edits', () => {
  const { aboutPage, ...legacy } = structuredClone(initialSite);
  const { socials, socialHeading, ...contactPage } = legacy.contactPage;
  const saved = { ...legacy, contactPage, seo:{...legacy.seo,title:'Existing saved title'}, fields:{'shared.logo':'/existing-logo.webp'} };
  const parsed = siteSchema.parse(saved);
  assert.deepEqual(parsed.aboutPage, aboutPage);
  assert.deepEqual(parsed.contactPage.socials, socials);
  assert.equal(parsed.contactPage.socialHeading, socialHeading);
  const normalized = withSiteDefaults(saved as unknown as Site);
  assert.equal(normalized.seo.title, 'Existing saved title');
  assert.equal(normalized.fields['shared.logo'], '/existing-logo.webp');
  assert.deepEqual(normalized.aboutPage, aboutPage);
  assert.deepEqual(normalized.contactPage.socials, socials);
});

test('About content and social destinations validate safe URLs and bounded lists', () => {
  assert.equal(aboutPageSchema.safeParse(initialSite.aboutPage).success, true);
  assert.equal(aboutPageSchema.safeParse({...initialSite.aboutPage,ctaHref:'javascript:alert(1)'}).success, false);
  assert.equal(aboutPageSchema.safeParse({...initialSite.aboutPage,stats:Array(7).fill({value:'1',label:'Test'})}).success, false);
  for (const url of ['javascript:alert(1)','//example.com','https://user:password@example.com']) {
    assert.equal(siteSchema.safeParse({...initialSite,contactPage:{...initialSite.contactPage,socials:{...initialSite.contactPage.socials,facebook:url}}}).success,false);
  }
  assert.equal(adminEntrySchema.safeParse('about').success, false);
});

test('About AI links pass the configured prompt and website and drop legacy Gemini settings',()=>{
  const site=structuredClone(initialSite);
  site.aboutPage.ai.website='https://marketing.example.test/';
  site.aboutPage.ai.prompt='Summarize this marketing practice.';
  const prompt=aboutAiPrompt(site.aboutPage);
  assert.match(prompt,/Website: https:\/\/marketing\.example\.test\//);
  for(const id of aboutAiProviderIds)assert.equal(new URL(aboutAiUrl(id,prompt)).searchParams.get('q'),prompt);
  assert.equal(new URL(aboutAiUrl('google',prompt)).searchParams.get('udm'),'50');
  site.aboutPage.ai.providers.claude.enabled=false;
  const html=renderToStaticMarkup(createElement(AboutView,{site}));
  assert.match(html,/https:\/\/chatgpt\.com\/\?q=/);
  assert.doesNotMatch(html,/https:\/\/claude\.ai\/new/);
  assert.doesNotMatch(html,/Gemini|gemini\.google/);
  const legacy={...site.aboutPage,ai:{...site.aboutPage.ai,providers:{
    ...site.aboutPage.ai.providers,gemini:{enabled:true,label:'Gemini',icon:'/assets/ai/gemini-color.svg'},
  }}};
  assert.deepEqual(aboutPageSchema.parse(legacy).ai.providers,site.aboutPage.ai.providers);
  assert.match(html,/Copy prompt/);
});

test('social links render only configured profiles with accessible labels and safe external behavior', () => {
  assert.equal(renderToStaticMarkup(createElement(SocialLinks,{settings:initialSite.contactPage})), '');
  const settings={...initialSite.contactPage,socialHeading:'Connect with me',socials:{facebook:'https://facebook.com/example',linkedin:'https://linkedin.com/in/example',instagram:'',twitter:''}};
  const html=renderToStaticMarkup(createElement(SocialLinks,{settings}));
  assert.equal((html.match(/<a /g)||[]).length,2);
  assert.ok(html.includes('Facebook'));
  assert.ok(html.includes('LinkedIn'));
  assert.ok(!html.includes('Instagram'));
  assert.ok(html.includes('rel="noopener noreferrer"'));
});

test('About uses CMS content, optional sections and shared footer; Home connects to its About page', () => {
  const site=structuredClone(initialSite);
  const footer=Object.keys(fields).find((key)=>fields[key].group==='footer'&&fields[key].value.startsWith('Performance marketing'))!;
  site.fields[footer]='Shared footer regression';
  site.aboutPage.title='A custom growth story';
  site.aboutPage.storyBody='First paragraph\nSecond paragraph';
  site.aboutPage.expertise=[];
  site.contactPage.socials.facebook='https://facebook.com/example';
  const about=renderToStaticMarkup(createElement(AboutView,{site}));
  assert.equal((about.match(/<h1\b/g)||[]).length,1);
  assert.ok(about.includes('A custom growth story'));
  assert.ok(about.includes('<p>First paragraph</p><p>Second paragraph</p>'));
  assert.ok(about.includes('Shared footer regression'));
  assert.ok(about.includes('class="rml-footer-socials"'));
  assert.ok(about.includes('href="https://facebook.com/example"'));
  assert.ok(!about.includes('data-theme-option'));
  assert.ok(!about.includes('id="about-expertise-title"'));
  assert.ok(about.includes('href="/about"'));
  const home=renderToStaticMarkup(createElement(SiteView,{site}));
  assert.ok(home.includes('href="/about"'));
  assert.ok(home.includes(site.aboutPage.homeLinkLabel));
  assert.ok(home.includes('href="/blog"'));
  assert.ok(!home.includes('class="theme-picker'));
});

test('Home project links match the case-study anchors and retain custom destinations', () => {
  const site=structuredClone(initialSite);
  const metaProjectLink='n3.11.0.3.0.1.0.1.3.href';
  site.fields[metaProjectLink]='https://portfolio.example.test/custom-project';
  site.fields['n2.0.1.3.href']='#work';

  const home=renderToStaticMarkup(createElement(SiteView,{site}));
  const page=renderToStaticMarkup(createElement(CaseStudiesView,{site}));
  assert.ok(home.includes('href="/case-studies"')&&home.includes('View all case studies'));
  assert.match(home,/<a [^>]*href="\/case-studies"[^>]*data-case-studies-link=""[^>]*><span[^>]*>View Case Studies<\/span>/);
  assert.ok(home.includes('href="https://portfolio.example.test/custom-project"'));
  assert.ok(!home.includes(caseStudyHomeProjects[0].legacyHref));
  assert.equal(adminEntrySchema.safeParse(caseStudiesPath.slice(1)).success,false);
  assert.match(page,/<h1[^>]*>Case Studies<\/h1>/);
  for (const study of site.caseStudiesPage.studies) {
    assert.ok(home.includes(`href="${caseStudiesPath}#${study.slug}"`));
    assert.ok(page.includes(`href="#${study.slug}"`));
    assert.ok(page.includes(`<article id="${study.slug}"`));
    assert.ok(page.includes(`src="${study.images[0].image}"`));
    assert.ok(!page.includes(`href="${study.images[0].image.replace('-960.webp','-full.webp')}"`));
  }
});

test('Case Studies defaults backfill older content and reject duplicate anchors or dangling assignments', () => {
  const { caseStudiesPage: _caseStudies, ...legacy } = structuredClone(initialSite);
  const fromSchema=siteSchema.parse(legacy);
  assert.deepEqual(fromSchema.caseStudiesPage,initialCaseStudiesPage);
  assert.deepEqual(withSiteDefaults(legacy as Site).caseStudiesPage,initialCaseStudiesPage);
  const study=newCaseStudy();
  assert.equal(study.visible,false);
  const page=fromSchema.caseStudiesPage;
  page.studies.push(study);
  assert.ok(siteSchema.safeParse(fromSchema).success);
  study.slug=page.studies[0].slug;
  assert.equal(siteSchema.safeParse(fromSchema).success,false);
  study.slug='case-studies-main';
  assert.equal(siteSchema.safeParse(fromSchema).success,false);
  study.slug='new-project';
  const maliciousImage = newCaseStudyImage();
  maliciousImage.fullImage='javascript:alert(1)';
  study.images=[maliciousImage];
  assert.equal(siteSchema.safeParse(fromSchema).success,false);
  maliciousImage.fullImage='';
  page.homeProjects['meta-ads']='missing-case';
  assert.equal(siteSchema.safeParse(fromSchema).success,false);
});

test('Saved single screenshots migrate into ordered galleries, and saved empty galleries stay empty', () => {
  const site=structuredClone(initialSite);
  const [original,...otherStudies]=site.caseStudiesPage.studies;
  const {images:_images,...legacyCase}=original;
  const oldScreenshot={ image:'/api/media/legacy',alt:'Saved screenshot',caption:'Results',linkLabel:'Read the report',href:'/assets/service/meta-case-full.webp' };
  const legacy={...site,caseStudiesPage:{...site.caseStudiesPage,studies:[{...legacyCase,evidence:oldScreenshot},...otherStudies]}};
  const parsed=siteSchema.parse(legacy);
  const [image]=parsed.caseStudiesPage.studies[0].images;
  assert.deepEqual(image,{id:'original',image:oldScreenshot.image,alt:oldScreenshot.alt,caption:oldScreenshot.caption,
    viewLabel:oldScreenshot.linkLabel,fullImage:oldScreenshot.href});
  assert.deepEqual(withSiteDefaults(legacy as unknown as Site).caseStudiesPage,parsed.caseStudiesPage);
  const study=parsed.caseStudiesPage.studies[0];
  study.images=Array.from({length:32},(_,index)=>({...image,id:'image-'+index}));
  assert.ok(siteSchema.safeParse(parsed).success);
  study.images.push({...image,id:'image-0'});
  assert.equal(siteSchema.safeParse(parsed).success,false);
  study.images=[];
  assert.deepEqual(withSiteDefaults(parsed).caseStudiesPage.studies[0].images,[]);
});

test('Published case copy, media, section order and default Home destinations follow CMS settings', () => {
  const site=structuredClone(initialSite);
  const page=site.caseStudiesPage;
  const [meta, google, analytics]=page.studies;
  meta.visible=false;
  google.slug='search-results';
  google.title='New Search report';
  google.images=[
    {id:'report',image:'/api/media/preview',alt:'Updated screenshot',caption:'Search export',fullImage:'/api/media/report',viewLabel:'Inspect the report'},
    {id:'detail',image:'/assets/service/google-case-480.webp',alt:'Detail',caption:'Campaign detail',fullImage:'',viewLabel:''},
  ];
  google.serviceLabel='Start a Search project';
  google.serviceHref='/contact';
  page.studies=[analytics,google,meta];
  page.homeProjects['meta-ads']=google.id;
  page.sectionOrder=[{id:'cases',enabled:true},{id:'contact',enabled:false},{id:'hero',enabled:true}];
  page.homeLinkLabel='See our portfolio';
  page.mobileNavLabel='Projects';
  const html=renderToStaticMarkup(createElement(CaseStudiesView,{site,preview:true}));
  const home=renderToStaticMarkup(createElement(SiteView,{site}));
  assert.ok(html.indexOf('id="web-analytics"')<html.indexOf('id="search-results"'));
  assert.ok(html.indexOf('id="search-results"')<html.indexOf('<h1'));
  assert.doesNotMatch(html,/id="meta-ads"|case-contact-title/);
  assert.match(html,/Updated screenshot/);
  assert.match(html,/src="\/api\/media\/preview"/);
  assert.doesNotMatch(html,/href="\/api\/media\/(preview|report)"/);
  assert.match(html,/aria-haspopup="dialog"/);
  assert.match(html,/aria-label="Inspect the report, image 1 of 2"/);
  assert.match(html,/aria-label="Next full-size image"/);
  assert.match(html,/aria-label="Pause slideshow"/);
  assert.match(html,/Start a Search project/);
  assert.match(home,/See our portfolio/);
  assert.match(home,/href="\/case-studies#search-results"/);
  assert.doesNotMatch(home,/href="\/case-studies#meta-ads"|href="\/case-studies#google-ads"/);
  assert.match(home,/>Projects<\/span>/);
  page.sectionOrder[0].enabled=false;
  assert.doesNotMatch(renderToStaticMarkup(createElement(SiteView,{site})),/href="\/case-studies#/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(CaseStudiesView,{site})),/Jump to a case study|id="search-results"/);
});
