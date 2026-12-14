'use client';
import { orderedPageSections,type PageSection } from '../../lib/page-sections';

export function PageSectionEditor<Id extends string>({ids,labels,value,onChange}:{
  ids:readonly Id[];labels:Record<Id,string>;value?:readonly PageSection<Id>[];onChange:(value:PageSection<Id>[])=>void;
}) {
  const items=orderedPageSections(ids,value);
  function move(index:number,direction:number){
    const next=[...items];
    [next[index],next[index+direction]]=[next[index+direction],next[index]];
    onChange(next);
  }
  return <section className="rml-panel rml-stack">
    <h2>Section order and visibility</h2>
    <p className="rml-muted">Choose which sections appear and move them into your preferred order. Hidden sections keep their content.</p>
    <ol className="rml-stack">{items.map((item,index)=><li key={item.id} className="rml-head">
      <label className="rml-inline"><input type="checkbox" checked={item.enabled}
        onChange={(event)=>onChange(items.map((entry)=>entry.id===item.id?{...entry,enabled:event.target.checked}:entry))}/>{labels[item.id]}</label>
      <div className="rml-actions">
        <button type="button" disabled={index===0} aria-label={'Move '+labels[item.id]+' up'} onClick={()=>move(index,-1)}>Move up</button>
        <button type="button" disabled={index===items.length-1} aria-label={'Move '+labels[item.id]+' down'} onClick={()=>move(index,1)}>Move down</button>
      </div>
    </li>)}</ol>
  </section>;
}
