'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Site } from '../../../lib/site';
import { caseStudiesKey } from '../../../lib/case-studies';
import { SiteView } from '../../site-view';
import { ServiceView } from '../../service-view';
import { ContactView } from '../../contact/contact-view';
import { AboutView } from '../../about/about-view';
import { BlogView } from '../../blog/blog-view';
import { CaseStudiesView } from '../../case-studies/case-studies-view';
import type { ContentPage } from '../content-selection';
import './visual-canvas.css';

export type CanvasSelection = { area: string; keys: string[] };
export type CanvasState = {
  type:'rml:render';
  page:ContentPage;
  site: Site;
  selection: CanvasSelection;
  jump: number;
};

export function VisualCanvas({initialSite,base}:{initialSite:Site;base:string}) {
  const [state,setState]=useState<CanvasState>({
    type:'rml:render', page:'home',site:initialSite,selection:{area:'home:home',keys:[]},jump:0,
  });
  const previous=useRef({page:state.page,jump:state.jump});
  useEffect(()=>{
    function receive(event: MessageEvent<CanvasState>) {
      if (event.origin===location.origin && event.source===window.parent && event.data?.type==='rml:render') setState(event.data);
    }
    function select(event: MouseEvent) {
      const target=event.target;
      if (!(target instanceof Element)) return;
      const menuToggle=target.closest('#menuToggle');
      const mobileMenu=document.getElementById('mobileMenu');
      if (menuToggle && mobileMenu) {
        const open=mobileMenu.classList.toggle('open');
        mobileMenu.toggleAttribute('inert',!open);
        menuToggle.classList.toggle('active',open);
        menuToggle.setAttribute('aria-expanded',String(open));
        return;
      }
      const dot=target.closest('[data-cap-dot]');
      if (dot) {
        const slides=document.querySelectorAll('[data-cap-slide]');
        slides[Number(dot.getAttribute('data-cap-dot'))]?.scrollIntoView({block:'nearest',inline:'center'});
        return;
      }
      if (target.closest('a,button,input,select,textarea,label')) event.preventDefault();
      const area=target.closest('[data-editor-area]')?.getAttribute('data-editor-area');
      if (!area) return;
      const keys=target.closest('[data-editor-fields]')?.getAttribute('data-editor-fields')?.split(' ')??[];
      window.parent.postMessage({type:'rml:select',selection:{area,keys}},location.origin);
    }
    const preventSubmit=(event: Event)=>event.preventDefault();
    window.addEventListener('message',receive);
    document.addEventListener('click',select,true);
    document.addEventListener('submit',preventSubmit,true);
    window.parent.postMessage({type:'rml:ready'},location.origin);
    return ()=>{
      window.removeEventListener('message',receive);
      document.removeEventListener('click',select,true);
      document.removeEventListener('submit',preventSubmit,true);
    };
  },[]);
  useLayoutEffect(()=>{
    document.documentElement.dataset.mode=state.site.appearance.mode;
    document.documentElement.dataset.theme=state.site.appearance.theme;
    document.querySelectorAll('[data-editor-current]').forEach((element)=>element.removeAttribute('data-editor-current'));
    const area=[...document.querySelectorAll('[data-editor-area]')].find((element)=>element.getAttribute('data-editor-area')===state.selection.area);
    const matches=state.selection.keys.length
      ? [...document.querySelectorAll('[data-editor-fields]')].filter((element)=>
        element.getAttribute('data-editor-fields')?.split(' ').some((key)=>state.selection.keys.includes(key)))
      : [];
    for (const element of matches.length?matches:area?[area]:[]) element.setAttribute('data-editor-current','');
    if (previous.current.page!==state.page) window.scrollTo(0,0);
    else if (previous.current.jump!==state.jump) area?.scrollIntoView({block:'start'});
    previous.current={page:state.page,jump:state.jump};
  },[state]);
  return <div className="rml-canvas-page">
    {state.page==='home'?<SiteView site={state.site} preview editing/>:state.page===caseStudiesKey?<CaseStudiesView site={state.site} preview editing/>:
      state.page==='blog'?<BlogView site={state.site} preview editing/>:state.page==='about'?<AboutView site={state.site} preview editing/>:state.page==='contact'?
      <ContactView site={state.site} preview editing/>:<ServiceView key={state.page} site={state.site} slug={state.page} base={base} preview editing/>}
  </div>;
}
