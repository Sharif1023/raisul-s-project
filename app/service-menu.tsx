'use client';
import { useRef, type ReactNode } from 'react';
import { serviceSlugs, type ServiceSlug } from '../lib/service-model';

export function ServiceMenu({label,className,fieldKeys,labels,current}:{
  label:ReactNode;className:string;fieldKeys?:string;labels:Record<ServiceSlug,string>;current?:ServiceSlug;
}) {
  const details=useRef<HTMLDetailsElement>(null);
  const openedByHover=useRef(false);
  return <details ref={details} className="rml-service-nav"
    onPointerEnter={(event)=>{
      if(event.pointerType==='mouse'&&matchMedia('(hover: hover) and (min-width: 951px)').matches&&!event.currentTarget.open) {
        event.currentTarget.open=true;
        openedByHover.current=true;
      }
    }}
    onPointerLeave={(event)=>{
      if(event.pointerType==='mouse'&&!event.currentTarget.contains(document.activeElement)) {
        event.currentTarget.open=false;
        openedByHover.current=false;
      }
    }}
    onBlur={(event)=>{
      if(!event.currentTarget.contains(event.relatedTarget)&&!event.currentTarget.matches(':hover')) {
        event.currentTarget.open=false;
        openedByHover.current=false;
      }
    }}
    onKeyDown={(event)=>{
      if (event.key==='Escape'&&details.current?.open) {
        event.stopPropagation();
        details.current.open=false;
        openedByHover.current=false;
        details.current.querySelector('summary')?.focus();
      }
    }}>
      <summary className={className} data-editor-fields={fieldKeys} onClick={(event)=>{
        if(openedByHover.current&&details.current?.open)event.preventDefault();
        openedByHover.current=false;
      }}>{label}<span className="rml-service-chevron" aria-hidden="true"/></summary>
      <ul aria-label="Service pages">
        {serviceSlugs.map((slug)=><li key={slug}>
          <a href={'/'+slug} aria-current={current===slug?'page':undefined} data-service-link="">{labels[slug]}</a>
        </li>)}
      </ul>
  </details>;
}
