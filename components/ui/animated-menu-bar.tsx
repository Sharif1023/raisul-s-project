'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { BookOpen, BriefcaseBusiness, House, Mail, UserRound } from 'lucide-react';
import { isServiceSlug } from '../../lib/service-model';

const items=[
  {label:'Home',href:'/',icon:House},
  {label:'Services',href:'/#services',icon:BriefcaseBusiness},
  {label:'About',href:'/about',icon:UserRound},
  {label:'Blog',href:'/blog',icon:BookOpen},
  {label:'Contact',href:'/contact',icon:Mail},
] as const;

export function AnimatedMenuBar() {
  const path=usePathname()??'';
  const [hash,setHash]=useState('');
  useEffect(()=>{
    const sync=()=>setHash(location.hash);
    sync();
    const events=['hashchange','popstate','rml:section-navigation'];
    events.forEach((event)=>window.addEventListener(event,sync));
    return ()=>events.forEach((event)=>window.removeEventListener(event,sync));
  },[path]);
  const selected=path==='/' ? (hash==='#services'?1:0) : isServiceSlug(path.slice(1))?1 :
    items.findIndex(({href},index)=>index>1&&(path===href||path.startsWith(href+'/')));
  return <nav className="rml-mobile-nav" aria-label="Mobile navigation">
    {items.map(({label,href,icon:Icon},index)=><a key={href} href={href} aria-current={selected===index?'page':undefined}
      onClick={(event)=>{
        if(event.button===0&&!event.shiftKey&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&path==='/'&&index<2) {
          setHash(index===1?'#services':'');
        }
      }}>
      <Icon size={20} strokeWidth={1.8} aria-hidden="true"/><span>{label}</span>
    </a>)}
  </nav>;
}
