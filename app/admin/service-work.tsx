'use client';
import { useEffect, useRef, useState } from 'react';
import { serviceProjectLimit, type ServicePage } from '../../lib/service-model';
import { ImageInput } from './image-input';

export const newServiceProject=()=>({title:'New project',body:'',image:'',alt:'',href:''});

export function ServiceWorkEditor({service,change}:{service:ServicePage;change:(patch:Partial<ServicePage>)=>void}) {
  const [open,setOpen]=useState<number|null>(0);
  const requestedFocus=useRef<number|null>(null);
  const list=useRef<HTMLDivElement>(null);
  const {examples}=service;
  const examplesHidden=service.sectionOrder.some((section)=>section.id==='examples'&&!section.enabled);
  useEffect(()=>{
    if (requestedFocus.current===null) return;
    const project=list.current?.querySelectorAll('details')[requestedFocus.current];
    project?.querySelector('input')?.focus();
    requestedFocus.current=null;
  },[examples.length]);
  function add() {
    requestedFocus.current=examples.length;
    setOpen(examples.length);
    change({examples:[...examples,newServiceProject()]});
  }
  function move(index:number,delta:number) {
    const projects=[...examples];
    [projects[index],projects[index+delta]]=[projects[index+delta],projects[index]];
    setOpen(index+delta);
    change({examples:projects});
  }
  return <section className="rml-panel rml-stack">
    <div className="rml-head">
      <div><h2>Related work</h2><p className="rml-muted">{examples.length} of {serviceProjectLimit} projects</p></div>
      <button type="button" className="rml-primary" disabled={examples.length>=serviceProjectLimit} onClick={add}>Add project</button>
    </div>
    {examplesHidden&&<div className="rml-head">
      <p className="rml-muted">Related work is hidden on this service page. Enable the section before publishing to show your projects.</p>
      <button type="button" onClick={()=>change({sectionOrder:service.sectionOrder.map((section)=>
        section.id==='examples'?{...section,enabled:true}:section
      )})}>Show Related work</button>
    </div>}
    <label>Section heading<input value={service.headings.examples} maxLength={160}
      onChange={(event)=>change({headings:{...service.headings,examples:event.target.value}})}/></label>
    <div ref={list} className="rml-project-list">
      {examples.map((item,index)=>{
        const edit=(patch:Partial<typeof item>)=>change({examples:examples.map((row,position)=>position===index?{...row,...patch}:row)});
        return <details className="rml-field rml-group" key={index} open={open===index} onToggle={(event)=>{
          if (event.currentTarget.open) setOpen(index);
        }}>
          <summary>{item.title||'Untitled project'}</summary>
          <div className="rml-stack">
            <label>Project title<input value={item.title} maxLength={160} onChange={(event)=>edit({title:event.target.value})}/></label>
            <label>Project description <small>(optional)</small><textarea value={item.body} maxLength={1800} rows={3} onChange={(event)=>edit({body:event.target.value})}/></label>
            <div className="rml-grid">
              <ImageInput label="Project image" value={item.image} onChange={(image)=>edit({image})}/>
              <label>Image alt text<input value={item.alt} maxLength={240} onChange={(event)=>edit({alt:event.target.value})}/></label>
              <label>Project link<input value={item.href} placeholder="https://…" maxLength={1800} onChange={(event)=>edit({href:event.target.value})}/></label>
            </div>
            <div className="rml-actions">
              <button type="button" disabled={index===0} onClick={()=>move(index,-1)}>Move up</button>
              <button type="button" disabled={index===examples.length-1} onClick={()=>move(index,1)}>Move down</button>
              <button type="button" className="rml-danger" onClick={()=>{
                setOpen(null);
                change({examples:examples.filter((_,position)=>position!==index)});
              }}>Remove project</button>
            </div>
          </div>
        </details>;
      })}
    </div>
  </section>;
}
