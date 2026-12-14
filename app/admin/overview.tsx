'use client';
import { can } from '../../lib/permissions';
import type { User } from '../../lib/site';
import { date,useResource } from './api';
import { AdminIcon } from './icons';

type Count={count:string|number};
type Activity={
  totals:(Count&{event:string})[];
  daily:(Count&{day:string})[];
  leads:(Count&{status:string})[];
};
type Recent={id:string;name:string;service:string;status:string;created_at:string;slot_at:string|null};
const number=(value:Count|undefined)=>Number(value?.count??0);

function RecentEnquiries({open}:{open:()=>void}) {
  const {value,error,pending}=useResource<{items:Recent[]}>('/enquiries?page=1');
  return <section className="rml-panel rml-overview-panel">
    <div className="rml-head"><h2>Recent enquiries</h2><button type="button" className="rml-quiet" onClick={open}>Open inbox</button></div>
    {error&&<p className="rml-error" role="alert">{error}</p>}
    {pending&&!value&&<p className="rml-muted">Loading enquiries…</p>}
    {value?.items.length===0&&<p className="rml-muted">New form submissions will appear here.</p>}
    {!!value?.items.length&&<div className="rml-table-wrap"><table className="rml-recent-table">
      <thead><tr><th>Contact</th><th>Service</th><th>Status</th></tr></thead>
      <tbody>{value.items.slice(0,5).map((lead)=><tr key={lead.id}>
        <td><strong>{lead.name}</strong><small>{date(lead.created_at)}</small></td>
        <td>{lead.service}{lead.slot_at&&<small>Call booked</small>}</td>
        <td><span className="rml-status-pill" data-state={lead.status==='new'?'live':'draft'}>{lead.status}</span></td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}

export function Overview({user,publishedAt,changed,dirty,openContent,openEnquiries,openAnalytics}:{
  user:User;publishedAt?:string|null;changed?:boolean;dirty:boolean;
  openContent:()=>void;openEnquiries:()=>void;openAnalytics:()=>void;
}) {
  const {value,error,pending,refresh}=useResource<Activity>('/analytics?days=7');
  const pageViews=number(value?.totals.find((event)=>event.event==='page_view'));
  const contactClicks=number(value?.totals.find((event)=>event.event==='contact_click'))+
    number(value?.totals.find((event)=>event.event==='whatsapp_click'));
  const received=value?.leads.reduce((sum,lead)=>sum+number(lead),0)??0;
  const daily=Array.from({length:7},(_,index)=>{
    const day=new Date();
    day.setUTCDate(day.getUTCDate()-6+index);
    const key=day.toISOString().slice(0,10);
    return {key,label:day.toLocaleDateString('en-GB',{weekday:'short',timeZone:'UTC'}),
      count:number(value?.daily.find((item)=>item.day===key))};
  });
  const maximum=Math.max(1,...daily.map((day)=>day.count));
  return <div className="rml-stack rml-overview">
    {can(user,'content','seo','appearance','publish')&&<section className="rml-overview-highlight">
      <div>
        <h2>Website status</h2>
        <p>{publishedAt?'Last published '+date(publishedAt):publishedAt===null?'The website is serving its initial content.':'Loading publication status…'}</p>
        {(dirty||changed)&&<span className="rml-status-pill" data-state="draft">{dirty?'Unsaved edits':'Draft awaiting publication'}</span>}
      </div>
      <button type="button" className="rml-primary" onClick={openContent}><AdminIcon name="content"/>Edit website</button>
    </section>}
    <div className="rml-head rml-overview-period"><h2>Last 7 days</h2><button type="button" className="rml-quiet" disabled={pending} onClick={refresh}>Refresh</button></div>
    {error&&<p className="rml-error" role="alert">{error}</p>}
    {pending&&!value&&<p className="rml-muted" role="status">Loading site activity…</p>}
    {value&&<div className="rml-metric-grid">
      {([
        ['analytics','Page views',pageViews],
        ['tracking','Contact clicks',contactClicks],
        ['leads','Enquiries received',received],
      ] as const).map(([icon,label,count])=><div className="rml-panel rml-metric" key={label}>
        <span className="rml-metric-icon"><AdminIcon name={icon}/></span><span>{label}</span><strong>{count.toLocaleString()}</strong>
      </div>)}
    </div>}
    <div className="rml-overview-grid">
      <section className="rml-panel rml-overview-panel">
        <div className="rml-head"><h2>Daily page views</h2><button type="button" className="rml-quiet" onClick={openAnalytics}>Full analytics</button></div>
        {value&&<><div className="rml-traffic-graph" role="img" aria-label={daily.map((day)=>day.key+' '+day.count).join(', ')}>
          {daily.map((day)=><div key={day.key} title={day.key+' · '+day.count}>
            <span className="rml-traffic-bar" style={{height:Math.max(3,day.count/maximum*100)+'%'}}/><span>{day.label}</span>
          </div>)}
        </div><p className="rml-muted">First-party page views. Dates are UTC.</p></>}
      </section>
      {can(user,'enquiries')&&<RecentEnquiries open={openEnquiries}/>}
    </div>
  </div>;
}
