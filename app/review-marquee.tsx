'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pause, Play } from 'lucide-react';

export function ReviewMarquee({children,pausedCards}:{children:ReactNode;pausedCards:ReactNode}) {
  const gallery=useRef<HTMLDivElement>(null);
  const [paused,setPaused]=useState(false);
  useEffect(()=>{
    const element=gallery.current;
    if(!element||!('IntersectionObserver' in window))return;
    const observer=new IntersectionObserver(([entry])=>element.toggleAttribute('data-offscreen',!entry.isIntersecting));
    observer.observe(element);
    return ()=>observer.disconnect();
  },[]);
  return <div ref={gallery} className="rml-review-marquee" data-paused={paused||undefined}>
    <button className="rml-review-motion-button" type="button" onClick={()=>setPaused(!paused)}>
      {paused?<Play size={15} aria-hidden="true"/>:<Pause size={15} aria-hidden="true"/>}
      {paused?'Resume motion':'Pause motion'}
    </button>
    <div className="rml-review-viewport" onMouseDown={(event)=>{
      if(event.target instanceof Element&&event.target.closest('[data-review-copy]'))event.preventDefault();
    }} onClick={(event)=>{
      if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const copy=event.target.closest<HTMLAnchorElement>('[data-review-copy]');
      if(!copy)return;
      const original=gallery.current?.querySelector<HTMLAnchorElement>(`[data-review-id="${CSS.escape(copy.dataset.reviewCopy??'')}"] .rml-gallery-thumbnail`);
      if(original){event.preventDefault();original.click();}
    }}>
      {children}
    </div>
    <div className="rml-review-paused-grid">{pausedCards}</div>
  </div>;
}
