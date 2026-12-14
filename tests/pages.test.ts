import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { aboutAiPrompt, aboutAiProviderIds, aboutAiUrl, aboutPageSchema } from '../lib/about';
import { fields, initialSite, siteSchema, withSiteDefaults, type Site } from '../lib/site';
import { SiteView } from '../app/site-view';
import { SocialLinks } from '../app/social-links';
import { adminEntrySchema } from '../lib/admin-entry';

register('./ignore-css.mjs',import.meta.url);
const { AboutView }=await import('../app/about/about-view');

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
