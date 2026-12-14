import test from 'node:test';
import assert from 'node:assert/strict';
import { initialSite,siteSchema,withSiteDefaults,type Site } from '../lib/site';
import { initialReviews,newClientReview,reviewsSchema } from '../lib/reviews';

test('legacy layouts gain reviews before contact without losing order, content or visibility',()=>{
  const legacy=structuredClone(initialSite) as Partial<Site>;
  delete legacy.reviews;
  legacy.layout=initialSite.layout.filter((item)=>item.id!=='reviews').reverse().map((item)=>({...item,enabled:item.id!=='about'}));
  legacy.fields={'n3.1.3.0.1.t0':'A preserved edited heading'};
  const previousLayout=structuredClone(legacy.layout);
  const upgraded=siteSchema.parse(legacy);
  assert.deepEqual(upgraded.layout.filter((item)=>item.id!=='reviews'),previousLayout);
  assert.equal(upgraded.layout[upgraded.layout.findIndex((item)=>item.id==='contact')-1].id,'reviews');
  assert.equal(upgraded.layout.find((item)=>item.id==='about')?.enabled,false);
  assert.deepEqual(upgraded.fields,legacy.fields);
  assert.deepEqual(upgraded.reviews,initialReviews);
  assert.deepEqual(legacy.layout,previousLayout);
  const served=withSiteDefaults(legacy as Site);
  assert.deepEqual(served.layout,upgraded.layout);
  assert.deepEqual(served.reviews,initialReviews);
});

test('layout compatibility does not admit missing, duplicate or unknown original sections',()=>{
  const legacy=initialSite.layout.filter((item)=>item.id!=='reviews');
  const badLayouts=[
    legacy.slice(1),
    [...legacy.slice(1),legacy[1]],
    legacy.map((item,index)=>index===0?{...item,id:'unknown-section'}:item),
    [...initialSite.layout,initialSite.layout[0]],
    initialSite.layout.map((item)=>item.id==='reviews'?{...item,id:'home'}:item),
  ];
  for(const layout of badLayouts) assert.equal(siteSchema.safeParse({...initialSite,layout}).success,false);
});

test('existing reviews and explicit placement or disabled state survive defaults and saves',()=>{
  const site=structuredClone(initialSite);
  site.layout=[{id:'reviews',enabled:false},...site.layout.filter((item)=>item.id!=='reviews')];
  site.reviews={eyebrow:'Feedback',title:'Client feedback',intro:'',items:[]};
  assert.deepEqual(siteSchema.parse(site).reviews,site.reviews);
  assert.deepEqual(siteSchema.parse(site).layout,site.layout);
  assert.deepEqual(withSiteDefaults(site).reviews,site.reviews);
  assert.deepEqual(withSiteDefaults(site).layout,site.layout);
});

test('reviews validate bounded content, ratings and unique identities',()=>{
  assert.ok(reviewsSchema.safeParse(initialReviews).success);
  assert.ok(initialReviews.items.every((item)=>item.sample&&item.name==='Sample client'));
  const valid={...initialReviews,items:[{...initialReviews.items[0],sample:undefined}]};
  assert.equal(reviewsSchema.parse(valid).items[0].sample,false);
  for(const patch of [
    {quote:' '},{quote:'x'.repeat(1801)},{name:''},{name:'x'.repeat(101)},
    {role:'x'.repeat(161)},{rating:0},{rating:6},{rating:2.5},{id:'not-a-uuid'},
  ]) assert.equal(reviewsSchema.safeParse({...initialReviews,items:[{...initialReviews.items[0],...patch}]}).success,false);
  assert.equal(reviewsSchema.safeParse({...initialReviews,title:''}).success,false);
  assert.equal(reviewsSchema.safeParse({...initialReviews,eyebrow:'x'.repeat(101)}).success,false);
  assert.equal(reviewsSchema.safeParse({...initialReviews,intro:'x'.repeat(601)}).success,false);
  assert.equal(reviewsSchema.safeParse({...initialReviews,items:[initialReviews.items[0],initialReviews.items[0]]}).success,false);
  assert.equal(reviewsSchema.safeParse({...initialReviews,items:Array.from({length:21},newClientReview)}).success,false);
  const first=newClientReview(),second=newClientReview();
  assert.notEqual(first.id,second.id);
  assert.equal(first.sample,true);
  assert.ok(reviewsSchema.safeParse({...initialReviews,items:[first,second]}).success);
});
