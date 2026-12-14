import { Children,Fragment,cloneElement,isValidElement,type ReactElement,type ReactNode } from 'react';
import { orderedPageSections,type PageSection } from '../lib/page-sections';

export function PageSections<Id extends string>({ids,value,title,titleId,heroId,children,afterSection}:{
  ids:readonly Id[];value?:readonly PageSection[];title:string;titleId?:string;heroId:Id;children:ReactNode;
  afterSection?:Partial<Record<Id,ReactNode>>;
}) {
  const ordered=orderedPageSections(ids,value);
  const nodes=new Map<string,ReactNode>();
  for(const child of Children.toArray(children)){
    if(isValidElement<{ 'data-page-section'?:string }>(child)&&child.props['data-page-section'])nodes.set(child.props['data-page-section'],child);
  }
  return <>
    {!ordered.find((item)=>item.id===heroId)?.enabled&&<h1 id={titleId} className="sr-only">{title}</h1>}
    {ordered.filter((item)=>item.enabled&&nodes.has(item.id)).map(({id},index)=><Fragment key={id}>
      {cloneElement(nodes.get(id) as ReactElement<Record<string,unknown>>,{'data-page-position':String(index)})}{afterSection?.[id]}
    </Fragment>)}
  </>;
}
