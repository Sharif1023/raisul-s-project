'use client';

import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { cn } from '@/lib/utils';

export type Testimonial={
  name:string;
  quote:string;
  designation?:string;
  src:string;
  srcSet?:string;
  alt?:string;
  href?:string;
  fieldPath?:string;
};

export function AnimatedTestimonials({testimonials,label='Testimonials',autoplay=false,className}:{
  testimonials:Testimonial[];
  label?:string;
  autoplay?:boolean;
  className?:string;
}) {
  const [selection,setSelection]=useState(0);
  const [paused,setPaused]=useState(false);
  const [hovered,setHovered]=useState(false);
  const [focused,setFocused]=useState(false);
  const [visible,setVisible]=useState(false);
  const [hidden,setHidden]=useState(false);
  const [announcement,setAnnouncement]=useState('');
  const root=useRef<HTMLDivElement>(null);
  const [reduceMotion,setReduceMotion]=useState(false);
  const [stepped,setStepped]=useState(false);
  useEffect(()=>{
    const preference=matchMedia('(prefers-reduced-motion: reduce)');
    const update=()=>setReduceMotion(preference.matches);
    update();
    preference.addEventListener('change',update);
    return ()=>preference.removeEventListener('change',update);
  },[]);
  const count=testimonials.length;
  const active=selection<count?selection:0;
  const current=testimonials[active];
  const canAutoplay=autoplay&&count>1&&!reduceMotion;

  useEffect(()=>{
    if(!canAutoplay)return;
    function updateVisibility(){setHidden(document.hidden);}
    updateVisibility();
    document.addEventListener('visibilitychange',updateVisibility);
    const observer=typeof IntersectionObserver==='undefined'?undefined:new IntersectionObserver(([entry])=>
      setVisible(entry.isIntersecting),{threshold:.15});
    if(root.current)observer?.observe(root.current);
    if(!observer)setVisible(true);
    return ()=>{
      document.removeEventListener('visibilitychange',updateVisibility);
      observer?.disconnect();
    };
  },[canAutoplay]);

  useEffect(()=>{
    if(!canAutoplay||paused||hovered||focused||!visible||hidden)return;
    const timer=setTimeout(()=>{setStepped(true);setSelection((active+1)%count);},5000);
    return ()=>clearTimeout(timer);
  },[active,canAutoplay,count,focused,hidden,hovered,paused,visible]);

  function select(index:number){
    const next=(index+count)%count;
    if(next===active)return;
    setStepped(true);
    setSelection(next);
    setAnnouncement(`Project ${next+1} of ${count}: ${testimonials[next].name}`);
  }

  if(!current)return null;
  const fields=(key:string)=>current.fieldPath?current.fieldPath+'.'+key:undefined;
  return <div ref={root} className={cn('srv-work-carousel',className)} data-stepped={stepped||undefined}
    role={count>1?'region':undefined} aria-roledescription={count>1?'carousel':undefined} aria-label={count>1?label:undefined}
    onPointerEnter={(event)=>{if(event.pointerType!=='touch')setHovered(true);}} onPointerLeave={()=>setHovered(false)}
    onFocus={()=>setFocused(true)} onBlur={(event)=>{if(!event.currentTarget.contains(event.relatedTarget))setFocused(false);}}
    onKeyDown={(event)=>{
      if(count<2||(event.target as HTMLElement).closest('a,input,select,textarea'))return;
      if(event.key==='ArrowRight'){event.preventDefault();select(active+1);}
      if(event.key==='ArrowLeft'){event.preventDefault();select(active-1);}
    }}>
    <div className="srv-work-stack" data-single-project={count===1||undefined}>
      {testimonials.slice(0,3).map((_,depth)=>{
        const index=(active+depth)%count;
        const item=testimonials[index];
        return <div key={index} className="srv-work-photo" data-depth={depth} data-front={depth===0||undefined}
          aria-hidden={depth!==0||undefined}
          data-editor-fields={depth===0&&item.fieldPath?`${item.fieldPath}.image ${item.fieldPath}.alt`:undefined}>
          <img src={item.src} srcSet={item.srcSet} sizes={item.srcSet?'(max-width: 820px) 88vw, 520px':undefined}
            alt={depth===0?item.alt??item.name:''} loading="lazy" decoding="async" draggable={false}/>
        </div>;
      })}
    </div>
    <div className="srv-work-content">
      <article key={active} className="srv-work-project" data-service-example="" role={count>1?'group':undefined}
        aria-roledescription={count>1?'slide':undefined} aria-label={count>1?`Project ${active+1} of ${count}`:undefined}>
        <h3 data-editor-fields={fields('title')}>{current.name}</h3>
        {current.designation&&<p className="srv-work-designation">{current.designation}</p>}
        {(current.quote||current.fieldPath)&&<p className="srv-work-description" data-editor-fields={fields('body')}>
          {current.fieldPath||!current.quote||!stepped?current.quote:<>
            <span className="sr-only">{current.quote}</span>
            <span aria-hidden="true">{current.quote.split(/(\s+)/).map((word,index)=>
              !word.trim()?word:<span key={index} className="srv-work-word"
                style={{'--word-delay':`${Math.min(index*.009,.25)}s`} as CSSProperties}>{word}</span>)}</span>
          </>}
        </p>}
        {current.href&&<a href={current.href} className="srv-detail-action rml-page-button rml-page-button-soft"
          aria-label={'View work sample: '+current.name} data-editor-fields={fields('href')}>
          View work sample <ArrowRight width={17} height={17} aria-hidden="true"/>
        </a>}
      </article>
      {count>1&&<div className="srv-work-controls">
        <button type="button" className="srv-work-arrow" aria-label="Previous project" onClick={()=>select(active-1)}><ArrowLeft size={20} aria-hidden="true"/></button>
        <button type="button" className="srv-work-arrow" aria-label="Next project" onClick={()=>select(active+1)}><ArrowRight size={20} aria-hidden="true"/></button>
        <div className="srv-work-dots" role="group" aria-label="Choose a project">
          {testimonials.map((item,index)=><button key={index} type="button" aria-label={`Show project ${index+1}: ${item.name}`}
            aria-pressed={active===index} onClick={()=>select(index)}/>)}
        </div>
        {canAutoplay&&<button type="button" className="srv-work-pause" onClick={()=>setPaused((value)=>!value)}>
          {paused?'Resume slideshow':'Pause slideshow'}
        </button>}
      </div>}
      <p className="sr-only" role="status">{announcement}</p>
    </div>
  </div>;
}
