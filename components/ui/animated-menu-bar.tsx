'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { BookOpen, BriefcaseBusiness, ClipboardList, House, Mail, UserRound } from 'lucide-react';
import { caseStudiesPath } from '../../lib/case-studies';
import { isServiceSlug } from '../../lib/service-model';

type MenuItem={label:string;ariaLabel?:string;href:string;icon:typeof House};
const items:MenuItem[]=[
  {label:'Home',href:'/',icon:House},
  {label:'Services',href:'/#services',icon:BriefcaseBusiness},
  {label:'About',href:'/about',icon:UserRound},
  {label:'Blog',href:'/blog',icon:BookOpen},
  {label:'Contact',href:'/contact',icon:Mail},
];

export function AnimatedMenuBar({caseStudiesLabel}:{caseStudiesLabel:string}) {
  const path=usePathname()??'';
  const [hash,setHash]=useState('');
  useEffect(()=>{
    const sync=()=>setHash(location.hash);
    sync();
    const events=['hashchange','popstate','rml:section-navigation'];
    events.forEach((event)=>window.addEventListener(event,sync));
    return ()=>events.forEach((event)=>window.removeEventListener(event,sync));
  },[path]);
  const links=[...items];
  if(caseStudiesLabel.trim()) links.splice(3,0,{label:caseStudiesLabel,ariaLabel:caseStudiesLabel==='Work'?'Work, case studies':undefined,
    href:caseStudiesPath,icon:ClipboardList});
  const selected=path==='/' ? (hash==='#services'?1:0) : isServiceSlug(path.slice(1))?1 :
    links.findIndex(({href},index)=>index>1&&(path===href||path.startsWith(href+'/')));
  return <nav className="rml-mobile-nav" aria-label="Mobile navigation">
    {links.map(({label,ariaLabel,href,icon:Icon},index)=><a key={href} href={href} aria-label={ariaLabel} aria-current={selected===index?'page':undefined}
      onClick={(event)=>{
        if(event.button===0&&!event.shiftKey&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&path==='/'&&index<2) {
          setHash(index===1?'#services':'');
        }
      }}>
      <Icon size={20} strokeWidth={1.8} aria-hidden="true"/><span>{label}</span>
    </a>)}
  </nav>;
}
