'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Pause, Play } from 'lucide-react';

export function PerspectiveCarousel({cards,labels,editing=false}:{cards:ReactNode[];labels:string[];editing?:boolean}){
  const root=useRef<HTMLDivElement>(null);
  const pointer=useRef<{id:number;x:number;y:number}|null>(null);
  const [active,setActive]=useState(0);
  const [hover,setHover]=useState(false);
  const [focus,setFocus]=useState(false);
  const [paused,setPaused]=useState(false);
  const [ready,setReady]=useState(false);
  const [visible,setVisible]=useState(false);
  const count=cards.length;
  const current=active<count?active:0;

  useEffect(()=>{
    const preference=matchMedia('(prefers-reduced-motion: reduce)');
    const refresh=()=>setReady(!document.hidden&&!preference.matches);
    refresh();
    const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting)):null;
    if(root.current)observer?.observe(root.current);
    if(!observer)setVisible(true);
    preference.addEventListener('change',refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      observer?.disconnect();
      preference.removeEventListener('change',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[]);
  useEffect(()=>{
    if(count<2||editing||paused||hover||focus||!ready||!visible)return;
    const timer=setTimeout(()=>setActive((current+1)%count),4500);
    return ()=>clearTimeout(timer);
  },[count,current,editing,focus,hover,paused,ready,visible]);

  const select=(value:number)=>setActive((value+count)%count);
  return <div className="rml-about-perspective" ref={root} role="region" aria-label="Strategy and measurement cards"
    aria-roledescription={count>1?'carousel':undefined}
    onPointerEnter={(event)=>{if(event.pointerType!=='touch')setHover(true);}} onPointerLeave={()=>setHover(false)}
    onFocus={()=>setFocus(true)} onBlur={(event)=>{if(!event.currentTarget.contains(event.relatedTarget))setFocus(false);}}
    onKeyDown={(event)=>{
      if(count<2)return;
      if(event.key==='ArrowLeft'){event.preventDefault();select(current-1);}
      if(event.key==='ArrowRight'){event.preventDefault();select(current+1);}
    }}>
    <div className="rml-about-perspective-stage" data-card-count={count}
      onPointerDown={(event)=>{
        if(count<2||editing||event.button!==0)return;
        pointer.current={id:event.pointerId,x:event.clientX,y:event.clientY};
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerCancel={()=>{pointer.current=null;}}
      onPointerUp={(event)=>{
        const start=pointer.current;pointer.current=null;
        if(!start||start.id!==event.pointerId)return;
        const dx=event.clientX-start.x;
        if(Math.abs(dx)>29&&Math.abs(dx)>Math.abs(event.clientY-start.y))select(current+(dx<0?1:-1));
      }}>
      {cards.map((card,index)=>{
        const forward=(index-current+count)%count;
        const position=forward===0?'center':forward===1?'right':forward===count-1?'left':'away';
        return <div key={index} className="rml-about-perspective-card" data-position={position}
          aria-hidden={position==='away'||undefined} inert={position==='away'||undefined}>{card}</div>;
      })}
    </div>
    {count>1&&<div className="rml-about-carousel-controls">
      <button type="button" className="rml-page-button" aria-label="Previous strategy" onClick={()=>select(current-1)}><ArrowLeft size={19} aria-hidden="true"/></button>
      <div role="group" aria-label="Choose a strategy">{labels.map((label,index)=><button key={index} type="button" className="rml-about-carousel-dot"
        aria-label={label} aria-pressed={index===current} onClick={()=>select(index)}/>)}</div>
      <button type="button" className="rml-page-button" aria-label="Next strategy" onClick={()=>select(current+1)}><ArrowRight size={19} aria-hidden="true"/></button>
      {!editing&&ready&&<button type="button" className="rml-page-button" aria-label={paused?'Resume strategy carousel':'Pause strategy carousel'}
        onClick={()=>setPaused(!paused)}>{paused?<Play size={16} aria-hidden="true"/>:<Pause size={16} aria-hidden="true"/>}</button>}
    </div>}
  </div>;
}
