import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { fonts, initialSite, palettes } from '../lib/site';

type Listener = (event: any, ...args: any[]) => void;

// Run the shipped browser scripts against controlled DOM events and timers.
class Element {
  attrs = new Map<string,string>();
  dataset: Record<string,string> = {};
  children: Element[] = [];
  parent: Element | null = null;
  selectors = new Map<string,Element[]>();
  listeners = new Map<string,Listener[]>();
  dispatched: any[] = [];
  classes = new Set<string>();
  classList = {
    add: (...names:string[]) => names.forEach((name)=>this.classes.add(name)),
    remove: (...names:string[]) => names.forEach((name)=>this.classes.delete(name)),
    contains: (name:string) => this.classes.has(name),
    toggle: (name:string, force?:boolean) => {
      const enabled=force??!this.classes.has(name);
      if(enabled)this.classes.add(name);else this.classes.delete(name);
      return enabled;
    },
  };
  styles = new Map<string,string>();
  style: Record<string,any> = {
    setProperty: (key:string,value:string)=>this.styles.set(key,value),
    removeProperty: (key:string)=>this.styles.delete(key),
  };
  textContent = '';
  hidden = false;
  tabIndex = -1;
  offsetWidth = 240;
  offsetLeft = 0;
  clientWidth = 800;
  scrollHeight = 128;
  fragment = false;
  name = '';
  value = '';
  required = false;
  maxLength = 80;
  validity = {typeMismatch:false};
  validationMessage = '';
  options: {value:string}[] = [];
  elements = {namedItem: (_name:string):Element|undefined=>undefined};
  onFocus = (_element:Element) => {};

  get id() { return this.getAttribute('id')||''; }
  set id(value:string) { this.setAttribute('id',value); }
  get action() { return this.getAttribute('action')||''; }
  setAttribute(key:string,value:string) { this.attrs.set(key,String(value)); }
  getAttribute(key:string) { return this.attrs.get(key)??null; }
  removeAttribute(key:string) { this.attrs.delete(key); }
  hasAttribute(key:string) { return this.attrs.has(key); }
  toggleAttribute(key:string,enabled:boolean) {
    if(enabled)this.setAttribute(key,'');else this.removeAttribute(key);
  }
  addEventListener(type:string,listener:Listener) {
    this.listeners.set(type,[...this.listeners.get(type)||[],listener]);
  }
  removeEventListener(type:string,listener:Listener) {
    this.listeners.set(type,(this.listeners.get(type)||[]).filter((item)=>item!==listener));
  }
  dispatchEvent(event:any) {
    event.target??=this;
    this.dispatched.push(event);
    for(const listener of this.listeners.get(event.type)||[])listener(event);
    return true;
  }
  querySelector(selector:string) { return this.querySelectorAll(selector)[0]??null; }
  querySelectorAll(selector:string):Element[] { return this.selectors.get(selector)||[]; }
  closest(selector:string):Element|null {
    if(selector==='section')return this.parent?.closest(selector)??null;
    return null;
  }
  contains(element:Element|null):boolean {
    return this===element||this.children.some((child)=>child.contains(element));
  }
  append(...items:Element[]) {
    for(const item of items){
      if(item.fragment)this.append(...item.children);
      else { item.parent=this;this.children.push(item); }
    }
  }
  prepend(item:Element) {
    const children=item.fragment?item.children:[item];
    children.forEach((child)=>child.parent=this);
    this.children.unshift(...children);
  }
  cloneNode(deep:boolean) {
    const copy=new Element();copy.attrs=new Map(this.attrs);copy.dataset={...this.dataset};
    if(deep)copy.append(...this.children.map((child)=>child.cloneNode(true)));
    return copy;
  }
  focus() { this.onFocus(this); }
  scrollIntoView() {}
  setCustomValidity(message:string) { this.validationMessage=message; }
}

function interactions({form=false}={}) {
  const document=new Element() as Element & {
    documentElement:Element; readyState:string; hidden:boolean; activeElement:Element|null;
    getElementById:(id:string)=>Element|null; createElement:()=>Element; createDocumentFragment:()=>Element;
  };
  const ids=new Map<string,Element>();
  document.documentElement=new Element();document.readyState='complete';document.hidden=false;document.activeElement=null;
  document.getElementById=(id)=>ids.get(id)??null;
  document.createElement=()=>new Element();
  document.createDocumentFragment=()=>Object.assign(new Element(),{fragment:true});
  const carousel=new Element(),section=new Element(),track=new Element(),timing=new Element();
  const slides=Array.from({length:3},()=>new Element());
  const projectLink=new Element();slides[0].append(projectLink);
  track.append(...slides);carousel.append(track);section.append(carousel);
  section.closest=(selector)=>selector==='section'?section:null;
  section.selectors.set('.cap-timing',[timing]);
  carousel.selectors.set('[data-cap-track]',[track]);
  track.selectors.set('[data-cap-slide]',slides);
  document.selectors.set('[data-cap-carousel]',form?[]:[carousel]);
  const observers:{target:Element;notify:(visible:boolean)=>void}[]=[];
  class Observer {
    constructor(private callback:Listener,private options?:{rootMargin?:string}) {}
    observe(target:Element) {
      const notify=(visible:boolean)=>this.callback([{target,isIntersecting:visible,intersectionRatio:visible?1:0}],this);
      if(this.options?.rootMargin==='600px 0px')notify(true);
      else if(target===carousel){observers.push({target,notify});notify(true);}
    }
    disconnect() {}
  }
  const intervals=new Map<number,{callback:()=>void;delay:number}>();
  const timeouts=new Map<number,()=>void>();let timerId=0;
  const motionListeners:Listener[]=[];
  const reducedMotion={matches:false,addEventListener:(_type:string,callback:Listener)=>motionListeners.push(callback)};
  const window={
    scrollY:0,innerHeight:800,innerWidth:1200,IntersectionObserver:Observer,
    matchMedia:(query:string)=>query==='(prefers-reduced-motion: reduce)'?reducedMotion:{matches:false,addEventListener(){}},
    addEventListener(){},
    setInterval:(callback:()=>void,delay:number)=>{const id=++timerId;intervals.set(id,{callback,delay});return id;},
    clearInterval:(id:number)=>intervals.delete(id),
    setTimeout:(callback:()=>void)=>{const id=++timerId;timeouts.set(id,callback);return id;},
    clearTimeout:(id:number)=>timeouts.delete(id),
  };
  const enquiry=new Element();
  const controls=new Map<string,Element>();
  if(form){
    ids.set('consultationForm',enquiry);enquiry.setAttribute('action','mailto:owner@example.com');enquiry.dataset.online='true';
    for(const id of ['formSummary','formFeedback','formStatus','emailDraftLink','copyEnquiry','enquiryPreview','enquiryText','goalCount'])ids.set(id,new Element());
    for(const [name,value] of Object.entries({name:'Test Visitor',email:'visitor@example.com',website:'example.com',service:'Google Ads',goal:''})){
      const control=new Element();control.name=name;control.value=value;control.required=['name','email','service'].includes(name);
      control.maxLength=name==='goal'?300:120;control.onFocus=(element)=>{document.activeElement=element;};
      controls.set(name,control);ids.set('contact-'+name+'-error',new Element());
    }
    controls.get('service')!.options=[{value:'Google Ads'}];
    enquiry.elements.namedItem=(name)=>controls.get(name);
  }
  const context={
    document,window,navigator:{},IntersectionObserver:Observer,matchMedia:window.matchMedia,
    requestAnimationFrame:(callback:()=>void)=>{callback();return 1;},cancelAnimationFrame(){},
    queueMicrotask:(callback:()=>void)=>callback(),location:{},console,URL,
    CustomEvent:class {constructor(public type:string,public options:{detail:unknown}){} get detail(){return this.options.detail;}},
    performance:{now:()=>1000},
  };
  runInNewContext(readFileSync(new URL('../public/interactions.js',import.meta.url),'utf8'),context);
  return {
    document,carousel,section,slides,projectLink,intervals,timing,controls,enquiry,ids,
    tick(){for(const {callback} of [...intervals.values()])callback();for(const [id,callback]of [...timeouts]){timeouts.delete(id);callback();}},
    visible(value:boolean){observers.forEach(({notify})=>notify(value));},
    motion(value:boolean){reducedMotion.matches=value;motionListeners.forEach((callback)=>callback({matches:value}));},
  };
}

test('carousel waits three seconds and pauses for hover and keyboard interaction',()=>{
  const browser=interactions();
  assert.deepEqual([...browser.intervals.values()].map(({delay})=>delay),[3000]);
  assert.equal(browser.timing.textContent,'CHANGES EVERY 3 SECONDS');
  browser.carousel.dispatchEvent({type:'pointerenter',pointerType:'mouse'});
  assert.equal(browser.intervals.size,0);
  browser.tick();assert.equal(browser.slides[0].getAttribute('aria-hidden'),'false');
  browser.document.activeElement=browser.projectLink;
  browser.section.dispatchEvent({type:'focusin'});
  browser.carousel.dispatchEvent({type:'pointerleave'});
  assert.equal(browser.intervals.size,0,'leaving hover must not resume while a project link is focused');
  browser.tick();assert.equal(browser.slides[0].hasAttribute('inert'),false);
  browser.document.activeElement=null;browser.section.dispatchEvent({type:'focusout'});
  assert.equal(browser.intervals.size,1);browser.tick();
  assert.equal(browser.slides[1].getAttribute('aria-hidden'),'false');
});

test('carousel keeps visibility/reduced-motion safeguards and manual navigation',()=>{
  const browser=interactions();
  browser.visible(false);assert.equal(browser.intervals.size,0);
  browser.visible(true);assert.equal(browser.intervals.size,1);
  browser.document.hidden=true;browser.document.dispatchEvent({type:'visibilitychange'});
  assert.equal(browser.intervals.size,0);
  browser.document.hidden=false;browser.document.dispatchEvent({type:'visibilitychange'});
  assert.equal(browser.intervals.size,1);
  browser.motion(true);assert.equal(browser.intervals.size,0);
  assert.equal(browser.timing.textContent,'USE THE PROJECT BUTTONS');
  browser.document.activeElement=browser.carousel;
  browser.carousel.dispatchEvent({type:'keydown',key:'ArrowRight',preventDefault(){}});
  assert.equal(browser.slides[1].getAttribute('aria-hidden'),'false','keyboard navigation remains available while autoplay is paused');
  browser.motion(false);assert.equal(browser.intervals.size,0,'focus still prevents autoplay after motion preferences change');
});

test('homepage validates trimmed names before sending an online enquiry',()=>{
  const browser=interactions({form:true}),name=browser.controls.get('name')!;
  name.value=' A ';browser.enquiry.dispatchEvent({type:'submit',preventDefault(){}});
  assert.equal(name.validationMessage,'Please use at least 2 characters for your name.');
  assert.equal(browser.document.activeElement,name);
  assert.equal(browser.enquiry.dispatched.some((event)=>event.type==='rml:enquiry'),false);
  name.value=' Ab ';browser.enquiry.dispatchEvent({type:'submit',preventDefault(){}});
  const sent=browser.enquiry.dispatched.find((event)=>event.type==='rml:enquiry');
  assert.ok(sent);assert.equal(sent.detail.name,'Ab');
  assert.equal(name.validationMessage,'');
});

test('theme defaults use registered local heading fonts in both server data and browser rendering',()=>{
  const registered=new Set([...readFileSync(new URL('../app/fonts.css',import.meta.url),'utf8').matchAll(/font-family:"([^"]+)"/g)].map((match)=>match[1]));
  const script=readFileSync(new URL('../public/appearance.js',import.meta.url),'utf8');
  for(const [theme,palette] of Object.entries(palettes)){
    const root=new Element();
    const preferences={...initialSite.appearance,theme,switcher:false,bodyFont:fonts['dm-sans'],headingFont:''};
    const document={documentElement:root,readyState:'complete',getElementById:(id:string)=>id==='rml-appearance'?{textContent:JSON.stringify(preferences)}:null,querySelector:()=>null,querySelectorAll:()=>[]};
    runInNewContext(script,{document,window:{},localStorage:{getItem:()=>null}});
    const expected=palette.style['--heading-font']||fonts.manrope;
    assert.equal(root.styles.get('--heading-font'),expected,theme);
    const family=expected.split(',')[0].replaceAll('"','');
    assert.ok(registered.has(family)||family==='Georgia',`${theme} must resolve to a shipped font or Georgia`);
  }
});
