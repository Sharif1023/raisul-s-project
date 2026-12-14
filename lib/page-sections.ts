import { z } from 'zod';

export type PageSection<Id extends string=string>={id:Id;enabled:boolean};

export function initialPageSections<Id extends string>(ids:readonly Id[]):PageSection<Id>[] {
  return ids.map((id)=>({id,enabled:true}));
}

export function pageSectionsSchema<const Ids extends readonly [string,...string[]]>(ids:Ids) {
  return z.array(z.object({id:z.enum(ids),enabled:z.boolean()})).length(ids.length).superRefine((items,context)=>{
    if(new Set(items.map((item)=>item.id)).size!==ids.length)context.addIssue({code:'custom',message:'Include every section exactly once.'});
  }).default(()=>initialPageSections(ids));
}

// Older saved pages have no configuration; new sections are appended without losing saved order.
export function orderedPageSections<Id extends string>(ids:readonly Id[],configuration?:readonly PageSection[]|null):PageSection<Id>[] {
  const result:PageSection<Id>[]=[];
  const seen=new Set<string>();
  for(const item of Array.isArray(configuration)?configuration:[]){
    if(!item||!ids.includes(item.id as Id)||seen.has(item.id))continue;
    seen.add(item.id);result.push({id:item.id as Id,enabled:item.enabled!==false});
  }
  return [...result,...initialPageSections(ids.filter((id)=>!seen.has(id)))];
}
