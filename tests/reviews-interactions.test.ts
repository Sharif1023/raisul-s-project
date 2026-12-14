import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

type Listener=(event:any)=>void;
class TestNode {
  dataset:Record<string,string>={};
  attrs=new Map<string,string>();
  selectors=new Map<string,TestNode[]>();
  listeners=new Map<string,Listener[]>();
  children:TestNode[]=[];
  hidden=false; disabled=false; isConnected=true; textContent='';
  scrollLeft=0; scrollWidth=2400; clientWidth=800;
  getBoundingClientRect=()=>({left:0});
  scrolls:{left:number;behavior:string}[]=[];
  addEventListener(type:string,callback:Listener) { this.listeners.set(type,[...this.listeners.get(type)||[],callback]); }
  removeEventListener(type:string,callback:Listener) { this.listeners.set(type,(this.listeners.get(type)||[]).filter((item)=>item!==callback)); }
  dispatch(type:string,event:Record<string,any>={}) { for(const callback of [...this.listeners.get(type)||[]])callback({type,target:this,...event}); }
  setAttribute(name:string,value:string) { this.attrs.set(name,value); }
  getAttribute(name:string) { return this.attrs.get(name)??null; }
  querySelectorAll(selector:string) { return this.selectors.get(selector)||[]; }
  querySelector(selector:string) { return this.querySelectorAll(selector)[0]??null; }
  contains(node:TestNode|null):boolean { return node===this||this.children.some((child)=>child.contains(node)); }
  scrollTo(options:{left:number;behavior:string}) { this.scrolls.push(options);this.scrollLeft=options.left; }
}

function fixture({count=3,editing=false,reduced=false}={}) {
  const section=new TestNode(),viewport=new TestNode(),controls=new TestNode();
  const previous=new TestNode(),next=new TestNode(),toggle=new TestNode(),status=new TestNode();
  const cards=Array.from({length:count},(_,index)=>{
    const card=new TestNode();card.getBoundingClientRect=()=>({left:index*viewport.clientWidth-viewport.scrollLeft});return card;
  });
  viewport.children=cards;viewport.scrollWidth=count*viewport.clientWidth;
  controls.hidden=true;previous.disabled=next.disabled=toggle.disabled=true;
  section.children=[viewport,controls];controls.children=[previous,next,toggle,status];
  section.dataset.reviewsEditing=String(editing);
  section.selectors.set('[data-reviews-viewport]',[viewport]);
  viewport.selectors.set('[data-review-card]',cards);
  for(const [selector,node]of Object.entries({controls,prev:previous,next,toggle,status}))section.selectors.set(`[data-reviews-${selector}]`,[node]);
  const document=Object.assign(new TestNode(),{readyState:'complete',hidden:false,activeElement:null as TestNode|null});
  document.selectors.set('[data-reviews-carousel]',[section]);
  const motion=Object.assign(new TestNode(),{matches:reduced});
  const intervals=new Map<number,{callback:()=>void;delay:number}>();
  const timeouts=new Map<number,{callback:()=>void;delay:number}>();let timerId=0;
  const observations:{callback:Listener;disconnected:boolean;target:TestNode|null}[]=[];
  const resizes:{callback:()=>void;disconnected:boolean;target:TestNode|null}[]=[];
  class IntersectionObserver {
    record:{callback:Listener;disconnected:boolean;target:TestNode|null};
    constructor(callback:Listener) { this.record={callback,disconnected:false,target:null};observations.push(this.record); }
    observe(target:TestNode) { this.record.target=target; }
    disconnect() { this.record.disconnected=true; }
  }
  class ResizeObserver {
    record:{callback:()=>void;disconnected:boolean;target:TestNode|null};
    constructor(callback:()=>void) { this.record={callback,disconnected:false,target:null};resizes.push(this.record); }
    observe(target:TestNode) { this.record.target=target; }
    disconnect() { this.record.disconnected=true; }
  }
  const window=Object.assign(new TestNode(),{
    IntersectionObserver,ResizeObserver,matchMedia:()=>motion,
    setInterval:(callback:()=>void,delay:number)=>{const id=++timerId;intervals.set(id,{callback,delay});return id;},
    clearInterval:(id:number)=>intervals.delete(id),
    setTimeout:(callback:()=>void,delay:number)=>{const id=++timerId;timeouts.set(id,{callback,delay});return id;},
    clearTimeout:(id:number)=>timeouts.delete(id),
    rmlReviewsInit:()=>{},
  });
  runInNewContext(readFileSync(new URL('../public/reviews.js',import.meta.url),'utf8'),{
    document,window,IntersectionObserver,ResizeObserver,queueMicrotask:(callback:()=>void)=>callback(),
  });
  return {
    section,viewport,controls,previous,next,toggle,status,cards,document,window,intervals,timeouts,observations,resizes,
    visible(value=true) { observations.filter((item)=>!item.disconnected).forEach((item)=>item.callback([{isIntersecting:value}])); },
    tick() { [...intervals.values()].forEach(({callback})=>callback()); },
    settle() { [...timeouts].forEach(([id,{callback}])=>{timeouts.delete(id);callback();}); },
    reduced(value:boolean) { motion.matches=value;motion.dispatch('change'); },
    resize() { resizes.filter((item)=>!item.disconnected).forEach(({callback})=>callback()); },
  };
}

test('reviews advance every two seconds only when visible and wrap without cloned content',()=>{
  const browser=fixture();
  assert.equal(browser.controls.hidden,false);
  assert.equal(browser.intervals.size,0,'offscreen content must not start autoplay');
  browser.visible();
  assert.deepEqual([...browser.intervals.values()].map(({delay})=>delay),[2000]);
  browser.tick();assert.equal(browser.section.dataset.reviewsIndex,'1');
  assert.equal(browser.viewport.scrollLeft,800);assert.equal(browser.status.getAttribute('aria-live'),'off');
  const autoplayTimer=[...browser.intervals.keys()][0];
  browser.viewport.dispatch('scroll');browser.settle();
  assert.ok(browser.intervals.has(autoplayTimer),'automatic scrolling keeps the two second interval');
  browser.tick();assert.equal(browser.section.dataset.reviewsIndex,'2');
  browser.tick();assert.equal(browser.section.dataset.reviewsIndex,'0');
  assert.equal(browser.viewport.children.length,3,'all cards remain the original accessible content');
  assert.equal(browser.cards.some((card)=>card.getAttribute('aria-hidden')==='true'),false);
});

test('review hover, focus and touch pauses do not override one another',()=>{
  const browser=fixture();browser.visible();
  browser.section.dispatch('pointerenter',{pointerType:'touch'});assert.equal(browser.intervals.size,1);
  browser.section.dispatch('pointerenter',{pointerType:'mouse'});assert.equal(browser.intervals.size,0);
  browser.document.activeElement=browser.next;browser.section.dispatch('focusin');
  browser.section.dispatch('pointerleave');assert.equal(browser.intervals.size,0,'focus retains the pause after hover ends');
  browser.document.activeElement=null;browser.section.dispatch('focusout');assert.equal(browser.intervals.size,1);
  browser.section.dispatch('pointerdown');assert.equal(browser.intervals.size,0);
  browser.window.dispatch('pointerup');assert.equal(browser.intervals.size,1);
});

test('manual pause persists and keyboard/button navigation continues while paused',()=>{
  const browser=fixture();browser.visible();browser.toggle.dispatch('click');
  assert.equal(browser.intervals.size,0);assert.equal(browser.toggle.textContent,'Play');
  assert.equal(browser.toggle.getAttribute('aria-label'),'Play automatic reviews');
  browser.visible(false);browser.visible(true);browser.reduced(true);browser.reduced(false);
  assert.equal(browser.intervals.size,0,'external pauses must not clear the visitor choice');
  browser.previous.dispatch('click');assert.equal(browser.status.textContent,'3 / 3');
  assert.equal(browser.status.getAttribute('aria-live'),'polite');
  let prevented=false;
  browser.viewport.dispatch('keydown',{key:'Home',preventDefault(){prevented=true;}});
  assert.equal(prevented,true);assert.equal(browser.status.textContent,'1 / 3');
  browser.viewport.dispatch('keydown',{key:'ArrowRight',preventDefault(){}});assert.equal(browser.status.textContent,'2 / 3');
  browser.viewport.dispatch('keydown',{key:'End',preventDefault(){}});assert.equal(browser.status.textContent,'3 / 3');
  browser.toggle.dispatch('click');assert.equal(browser.intervals.size,1);
});

test('hidden pages and reduced motion stop reviews; manual motion remains immediate',()=>{
  const browser=fixture();browser.visible();
  browser.document.hidden=true;browser.document.dispatch('visibilitychange');assert.equal(browser.intervals.size,0);
  browser.document.hidden=false;browser.document.dispatch('visibilitychange');assert.equal(browser.intervals.size,1);
  browser.reduced(true);assert.equal(browser.intervals.size,0);assert.equal(browser.toggle.hidden,true);
  browser.next.dispatch('click');assert.equal(browser.viewport.scrolls.at(-1)?.behavior,'instant');
  browser.reduced(false);assert.equal(browser.intervals.size,1);assert.equal(browser.toggle.hidden,false);
  browser.visible(false);assert.equal(browser.intervals.size,0);
});

test('touch scrolling settles on its nearest review before automatic advancement resumes',()=>{
  const browser=fixture();browser.visible();browser.section.dispatch('pointerdown');
  browser.viewport.scrollLeft=1550;browser.viewport.dispatch('scroll');
  assert.equal(browser.intervals.size,0);assert.equal(browser.timeouts.size,1);
  browser.window.dispatch('pointerup');browser.settle();
  assert.equal(browser.status.textContent,'3 / 3');assert.equal(browser.status.getAttribute('aria-live'),'polite');
  assert.equal(browser.intervals.size,1);browser.tick();assert.equal(browser.status.textContent,'1 / 3');
  assert.equal(browser.status.getAttribute('aria-live'),'off');
});

test('review initialization is idempotent and page lifecycle releases timers and observers',()=>{
  const browser=fixture();browser.visible();browser.window.rmlReviewsInit();
  assert.equal(browser.intervals.size,1);assert.equal(browser.observations.length,1);
  browser.next.dispatch('click');browser.viewport.dispatch('scroll');
  browser.window.dispatch('pagehide');assert.equal(browser.intervals.size,0);assert.equal(browser.timeouts.size,0);
  assert.equal(browser.observations[0].disconnected,true);assert.equal(browser.resizes[0].disconnected,true);
  browser.window.dispatch('pageshow');browser.visible();
  assert.equal(browser.intervals.size,1);assert.equal(browser.status.textContent,'2 / 3','back-forward restoration keeps the visible review');
  browser.section.isConnected=false;browser.tick();assert.equal(browser.intervals.size,0);
});

test('single-card and visual editor previews retain their static, non-automatic content',()=>{
  for(const browser of [fixture({count:1}),fixture({editing:true})]){
    browser.visible();assert.equal(browser.controls.hidden,true);assert.equal(browser.intervals.size,0);
    assert.equal(browser.section.dataset.reviewsReady,undefined);
  }
  const browser=fixture({reduced:true});browser.visible();assert.equal(browser.intervals.size,0);
});

test('resizing keeps the chosen review aligned at the new viewport width',()=>{
  const browser=fixture();browser.visible();browser.next.dispatch('click');
  const before=browser.viewport.scrolls.length;
  browser.resize();
  assert.equal(browser.viewport.scrolls.length,before,'the media changing height does not interrupt movement');
  browser.viewport.clientWidth=400;browser.viewport.scrollWidth=1200;browser.resize();
  assert.equal(browser.viewport.scrollLeft,400);assert.equal(browser.status.textContent,'2 / 3');
  assert.equal(browser.viewport.scrolls.at(-1)?.behavior,'instant');assert.equal(browser.intervals.size,1);
});
