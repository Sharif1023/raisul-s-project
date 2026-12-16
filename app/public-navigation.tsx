'use client';

import { useLayoutEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Script from 'next/script';
import { ArrowLeft } from 'lucide-react';
import { caseStudiesPath } from '../lib/case-studies';
import { isServiceSlug } from '../lib/service-model';

const historyKey='rmlPreviousPage';
const routeTransition={transitionTypes:['rml-navigation']};
type RuntimeWindow=Window & {
  navigation?:{currentEntry?:{index:number};entries():{index:number;url?:string}[]};
  rmlMountHome?:(force?:boolean)=>void;
  rmlMountDetail?:(force?:boolean)=>void;
  rmlDisposeInteractions?:()=>void;
  rmlBindTheme?:()=>void;
  rmlMountScrollReveal?:(route:string)=>void;
};

function publicPath(path:string){
  return path==='/'||path==='/about'||path==='/contact'||path===caseStudiesPath||path==='/blog'||/^\/blog\/[a-z\d-]+$/.test(path)||isServiceSlug(path.slice(1));
}
function urlWithinSite(raw:string|undefined){
  if(!raw)return;
  try {
    const url=new URL(raw,location.href);
    if(url.origin===location.origin)return url;
  }catch{ /* Ignore malformed historical entries. */ }
}
const pathOf=(url:URL)=>url.pathname+url.search+url.hash;
const current=()=>location.pathname+location.search+location.hash;

function safePrevious() {
  const browser=(window as RuntimeWindow).navigation;
  const index=browser?.currentEntry?.index;
  if(index!==undefined&&index>0){
    const previous=browser?.entries().find((entry)=>entry.index===index-1);
    const url=urlWithinSite(previous?.url);
    if(url)return publicPath(url.pathname);
  }
  const known=urlWithinSite(history.state?.[historyKey]);
  if(known&&publicPath(known.pathname)&&history.length>1)return true;
  const initial=performance.getEntriesByType('navigation')[0]?.name;
  const first=urlWithinSite(initial);
  const referrer=urlWithinSite(document.referrer);
  return Boolean(history.length>1&&first?.pathname===location.pathname&&first?.search===location.search&&referrer&&publicPath(referrer.pathname));
}

export function PublicBack({fallback}:{fallback:string}){
  return <nav className="rml-back-bar" aria-label="Back navigation">
    <a className="rml-back" role="button" data-native-link="" href={fallback}
      onClick={(event)=>{
        if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
        const goBack=new CustomEvent('rml:back',{cancelable:true,detail:fallback});
        if(!window.dispatchEvent(goBack))event.preventDefault();
      }}
      onKeyDown={(event)=>{if(event.key===' '){event.preventDefault();event.currentTarget.click();}}}>
      <ArrowLeft size={16} aria-hidden="true"/>Back
    </a>
  </nav>;
}

export function PublicNavigationController(){
  const pathname=usePathname()??'';
  const query=useSearchParams()?.toString()??'';
  const router=useRouter();
  const pending=useRef<{from:string;to:string}>(undefined);
  const previousRoute=useRef('');
  const historyNavigation=useRef(false);
  useLayoutEffect(()=>{
    const root=document.querySelector('[data-rml-public]');
    const browser=window as RuntimeWindow;
    const route=pathname+'?'+query;
    if(browser.rmlMountScrollReveal)browser.rmlMountScrollReveal(route);
    else if(typeof IntersectionObserver==='function'&&typeof Element.prototype.animate==='function'&&
      CSS.supports('translate','0 40px')&&!document.getElementById('rml-scroll-reveal-fallback')){
      // Next.js can insert the layout's head as inert markup on a streamed error page.
      const script=document.createElement('script');
      script.id='rml-scroll-reveal-fallback';
      script.src='/scroll-reveal.js';
      script.async=true;
      document.head.appendChild(script);
    }
    if(!root){
      previousRoute.current='';
      pending.current=undefined;
      historyNavigation.current=false;
      browser.rmlDisposeInteractions?.();
      return;
    }
    const from=pending.current;
    const destination=urlWithinSite(from?.to);
    if(from&&destination?.pathname===location.pathname&&destination.search===location.search){
      history.replaceState({...history.state,[historyKey]:from.from},'');
      pending.current=undefined;
    }
    if(previousRoute.current&&previousRoute.current!==route){
      const nativeTransition=typeof document.startViewTransition==='function'&&CSS.supports('selector(::view-transition-new(.rml-navigation))');
      root.toggleAttribute('data-rml-enter',historyNavigation.current||!nativeTransition);
      historyNavigation.current=false;
    }
    previousRoute.current=route;
    browser.rmlBindTheme?.();

    const onPop=()=>{
      pending.current=undefined;
      historyNavigation.current=location.pathname!==pathname||new URLSearchParams(location.search).toString()!==query;
    };
    const linkDestination=(target:EventTarget|null)=>{
      const anchor=target instanceof Element?target.closest('a[href]'):null;
      if(!(anchor instanceof HTMLAnchorElement)||!root.contains(anchor)||anchor.hasAttribute('download')||
        (anchor.target&&anchor.target!=='_self')||anchor.matches('.srv-skip,.skip-link,[data-native-link]'))return;
      const next=urlWithinSite(anchor.getAttribute('href')??undefined);
      if(next&&publicPath(next.pathname))return next;
    };
    const prefetched=new Set<string>();
    const prefetch=(event:Event)=>{
      if(event instanceof PointerEvent&&event.pointerType==='touch')return;
      const connection=(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection;
      if(connection?.saveData||['slow-2g','2g'].includes(connection?.effectiveType??''))return;
      const next=linkDestination(event.target);
      if(!next||(next.pathname===location.pathname&&next.search===location.search))return;
      const target=next.pathname+next.search;
      if(prefetched.has(target))return;
      prefetched.add(target);
      router.prefetch(target,{kind:'full',onInvalidate:()=>prefetched.delete(target)});
    };
    const click=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      const next=linkDestination(event.target);
      if(!next||pathOf(next)===current())return;
      if(next.pathname===location.pathname&&next.search===location.search&&next.hash){
        const section=document.getElementById(decodeURIComponentSafe(next.hash.slice(1)));
        if(!section)return;
        event.preventDefault();
        history.pushState({...history.state,[historyKey]:current()},'',pathOf(next));
        window.dispatchEvent(new Event('rml:section-navigation'));
        section.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
        if(event.detail===0){if(!section.hasAttribute('tabindex'))section.tabIndex=-1;section.focus({preventScroll:true});}
        return;
      }
      event.preventDefault();
      historyNavigation.current=false;
      pending.current={from:current(),to:pathOf(next)};
      router.push(pathOf(next),routeTransition);
    };
    const back=(event:Event)=>{
      const fallback=(event as CustomEvent<string>).detail;
      if(safePrevious()){event.preventDefault();router.back();}
      else if(urlWithinSite(fallback)){event.preventDefault();router.replace(fallback,routeTransition);}
    };
    window.addEventListener('rml:back',back);
    window.addEventListener('popstate',onPop);
    document.addEventListener('click',click,true);
    root.addEventListener('pointerover',prefetch);
    root.addEventListener('focusin',prefetch);
    return ()=>{
      window.removeEventListener('rml:back',back);
      document.removeEventListener('click',click,true);
      window.removeEventListener('popstate',onPop);
      root.removeEventListener('pointerover',prefetch);
      root.removeEventListener('focusin',prefetch);
    };
  },[pathname,query,router]);
  return null;
}

export function PublicPageRuntime({detail,routeKey}:{detail:boolean;routeKey:string}){
  return <>
    <Script src="/appearance.js" strategy="afterInteractive" onReady={()=>(window as RuntimeWindow).rmlBindTheme?.()}/>
    <Script key={routeKey} src={detail?"/service-interactions.js":"/interactions.js"} strategy="afterInteractive"
      onReady={()=>{
        const browser=window as RuntimeWindow;
        (detail?browser.rmlMountDetail:browser.rmlMountHome)?.(true);
      }}/>
  </>;
}

function decodeURIComponentSafe(value:string){
  try{return decodeURIComponent(value);}catch{return value;}
}
