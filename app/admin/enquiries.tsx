'use client';

import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Mail, X } from 'lucide-react';
import { bookingTimeZone, formatBookingDateTime, validBookingTimeZone, type BookingAnswer } from '../../lib/contact';
import type { ContactConfirmationStatus } from '../../lib/contact-confirmation';
import { can } from '../../lib/permissions';
import { leadStates, type User } from '../../lib/site';
import { api,date,useResource } from './api';
import { IpLocationCredit } from './customer-locations';

type Status=typeof leadStates[number];
type Lead={
  id:string;name:string;email:string;website:string;subject?:string;goal:string;service:string;status:Status;created_at:string;
  phone:string|null;channels:string[]|null;slot_at:string|null;visitor_timezone:string|null;answers:BookingAnswer[];
  approximateLocation?:string|null;emailConfirmation:ContactConfirmationStatus|null;emailVerifiedAt:string|null;
};
type Enquiries={items:Lead[];total:number;more:boolean;counts:{status:Status;count:number}[]};
const statusLabels:Record<Status,string>={
  new:'New',read:'Read',pending:'Pending',resolved:'Resolved',contacted:'Contacted',qualified:'Qualified',closed:'Closed',spam:'Spam',
};
const summaryStates=['new','read','pending','resolved'] as const;
const confirmationLabels:Record<ContactConfirmationStatus,string>={
  queued:'Confirmation queued',pending:'Awaiting email confirmation',verified:'Email verified',unavailable:'Confirmation unavailable',
  'rate-limited':'Confirmation rate limited',failed:'Confirmation delivery failed',expired:'Confirmation link expired',
};
const bookingZone=(lead:Lead)=>lead.visitor_timezone&&validBookingTimeZone(lead.visitor_timezone)?lead.visitor_timezone:bookingTimeZone;

function Badge({status}:{status:Status}) {
  return <span className="rml-enquiry-badge" data-enquiry-status={status}>{statusLabels[status]}</span>;
}

export function Leads({user}:{user:User}) {
  const [search,setSearch]=useState('');
  const [query,setQuery]=useState('');
  const [status,setStatus]=useState('');
  const [from,setFrom]=useState('');
  const [to,setTo]=useState('');
  const [page,setPage]=useState(1);
  const [current,setCurrent]=useState<Lead|null>(null);
  const [notice,setNotice]=useState('');
  const [failure,setFailure]=useState('');
  const [busy,setBusy]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const filter=new URLSearchParams({q:query,...(status?{status}:{}),...(from?{from}:{}),...(to?{to}:{})}).toString();
  const {value,error,pending,refresh}=useResource<Enquiries>('/enquiries?page='+page+'&'+filter);

  useEffect(()=>{
    const timer=window.setTimeout(()=>{setQuery(search.trim());setPage(1);},250);
    return ()=>window.clearTimeout(timer);
  },[search]);
  useEffect(()=>{
    if(current&&!dialog.current?.open)dialog.current?.showModal();
  },[current]);

  function open(lead:Lead) { setFailure('');setNotice('');setCurrent(lead); }
  async function act(method:'PATCH'|'POST'|'DELETE',next?:Status) {
    if(!current||busy)return;
    setBusy(true);setFailure('');setNotice('');
    try {
      await api('/enquiries/'+current.id+(method==='POST'?'/release-slot':''),method,next?{status:next}:undefined);
      if(method==='DELETE') {
        dialog.current?.close();
        if(page>1&&value?.items.length===1)setPage(page-1);
      } else {
        setCurrent({...current,...(method==='PATCH'&&next?{status:next}:{slot_at:null})});
      }
      refresh();
      setNotice(method==='DELETE'?'Enquiry deleted.':method==='POST'?'Consultation time released.':'Status updated.');
    } catch(error) { setFailure((error as Error).message); }
    finally { setBusy(false); }
  }
  const counts=new Map(value?.counts.map(({status,count})=>[status,Number(count)]));
  const all=[...counts.values()].reduce((total,count)=>total+count,0);

  return <div className="rml-stack rml-enquiries">
    <div className="rml-head">
      <p className="rml-muted">Review website enquiries, consultation bookings and follow-ups.</p>
      {can(user,'enquiryExport')&&<a className="rml-button" href={'/api/admin/leads.csv?'+filter}>Export CSV</a>}
    </div>
    <div className="rml-enquiry-summary" aria-label="Enquiry totals">
      <button type="button" aria-pressed={!status} onClick={()=>{setStatus('');setPage(1);}}><span>Total enquiries</span><strong>{value?all.toLocaleString():'—'}</strong></button>
      {summaryStates.map((item)=><button type="button" key={item} aria-pressed={item===status} onClick={()=>{setStatus(item===status?'':item);setPage(1);}}>
        <span>{statusLabels[item]}</span><strong>{value?(counts.get(item)??0).toLocaleString():'—'}</strong>
      </button>)}
    </div>
    <section className="rml-panel rml-stack" aria-label="Enquiry inbox">
      <div className="rml-enquiry-filters">
        <label>Search<input type="search" maxLength={120} placeholder="Name, email or message" value={search} onChange={(event)=>setSearch(event.target.value)}/></label>
        <label>Status<select value={status} onChange={(event)=>{setStatus(event.target.value);setPage(1);}}>
          <option value="">All statuses</option>{leadStates.map((item)=><option value={item} key={item}>{statusLabels[item]}</option>)}
        </select></label>
        <label>From (UTC)<input type="date" value={from} max={to||undefined} onChange={(event)=>{setFrom(event.target.value);setPage(1);}}/></label>
        <label>Through (UTC)<input type="date" value={to} min={from||undefined} onChange={(event)=>{setTo(event.target.value);setPage(1);}}/></label>
        {(search||status||from||to)&&<button type="button" onClick={()=>{setSearch('');setQuery('');setStatus('');setFrom('');setTo('');setPage(1);}}>Clear filters</button>}
      </div>
      {notice&&!current&&<p className="rml-note" role="status">{notice}</p>}
      {error&&<p className="rml-error" role="alert">{error} <button type="button" onClick={refresh}>Retry</button></p>}
      {pending&&<p className="rml-muted" role="status">Loading enquiries…</p>}
      {!pending&&!error&&value?.items.length===0&&<p className="rml-enquiry-empty">{value.total?'This page is empty.':search||status||from||to?'No enquiries match these filters.':'New website enquiries will appear here.'}</p>}
      {!!value?.items.length&&<>
        <div className="rml-table-wrap rml-enquiry-table"><table>
          <thead><tr><th scope="col">Customer</th><th scope="col">Enquiry</th><th scope="col">Received</th><th scope="col">Status</th><th scope="col"><span className="rml-enquiry-sr">Actions</span></th></tr></thead>
          <tbody>{value.items.map((lead)=><tr key={lead.id}>
            <td><strong>{lead.name}</strong><br/><a href={'mailto:'+lead.email}>{lead.email}</a></td>
            <td><strong>{lead.subject||lead.service}</strong>{lead.slot_at&&<small><CalendarDays size={15} aria-hidden="true"/> Consultation booked</small>}</td>
            <td><time dateTime={lead.created_at}>{date(lead.created_at)}</time></td>
            <td><Badge status={lead.status}/></td>
            <td><button type="button" onClick={()=>open(lead)} aria-label={'View enquiry from '+lead.name}>View details</button></td>
          </tr>)}</tbody>
        </table></div>
        <div className="rml-enquiry-cards">{value.items.map((lead)=><article className="rml-field" key={lead.id}>
          <div className="rml-head"><strong>{lead.name}</strong><Badge status={lead.status}/></div>
          <a href={'mailto:'+lead.email}>{lead.email}</a><p>{lead.subject||lead.service}</p>
          {lead.slot_at&&<p><CalendarDays size={15} aria-hidden="true"/> Consultation booked</p>}
          <div className="rml-head"><time dateTime={lead.created_at}>{date(lead.created_at)}</time>
            <button type="button" onClick={()=>open(lead)} aria-label={'View enquiry from '+lead.name}>View details</button></div>
        </article>)}</div>
      </>}
      {value&&(page>1||value.more)&&<nav className="rml-actions rml-pagination" aria-label="Enquiry pages">
        <button type="button" disabled={pending||page===1} onClick={()=>setPage(page-1)}>Previous</button>
        <span>Page {page} of {Math.max(1,Math.ceil(value.total/30))} · {value.total.toLocaleString()} matches</span>
        <button type="button" disabled={pending||!value.more} onClick={()=>setPage(page+1)}>Next</button>
      </nav>}
    </section>
    <dialog ref={dialog} className="rml-enquiry-drawer" aria-labelledby="rml-enquiry-title" onClose={()=>setCurrent(null)}>
      {current&&<div className="rml-stack">
        <header className="rml-head"><div><h2 id="rml-enquiry-title">{current.name}</h2><Badge status={current.status}/></div>
          <button type="button" autoFocus aria-label="Close enquiry details" onClick={()=>dialog.current?.close()}><X size={19}/></button></header>
        <a className="rml-enquiry-contact" href={'mailto:'+current.email}><Mail size={17} aria-hidden="true"/> {current.email}</a>
        {current.phone&&<a href={'tel:'+current.phone.replace(/[^+\d]/g,'')}>{current.phone}</a>}
        {current.website&&<a href={current.website} target="_blank" rel="noreferrer">Open customer website</a>}
        <p className="rml-muted">Received {date(current.created_at)}{current.emailConfirmation&&' · '+confirmationLabels[current.emailConfirmation]}</p>
        {current.emailVerifiedAt&&<p className="rml-muted">Verified {date(current.emailVerifiedAt)}</p>}
        <section><h3>{current.subject||current.service}</h3>{current.goal&&<p className="rml-enquiry-message">{current.goal}</p>}</section>
        {(current.slot_at||!!current.answers.length)&&<section className="rml-field">
          <h3>Consultation</h3>
          {current.slot_at?<p>{formatBookingDateTime(current.slot_at,bookingZone(current))} · {bookingZone(current)} · 30 minutes</p>:<p>No time reserved</p>}
          <p>Reference {current.id.toUpperCase()}</p>
          {!!current.channels?.length&&<p>Platforms {current.channels.join(', ')}</p>}
          {!!current.answers.length&&<dl>{current.answers.map(({id,label,value})=><div key={id}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
        </section>}
        {current.approximateLocation&&<><p className="rml-muted">Approximate IP location {current.approximateLocation}</p><IpLocationCredit/></>}
        {can(user,'enquiryStatus')&&<label>Status<select disabled={busy} value={current.status} onChange={(event)=>void act('PATCH',event.target.value as Status)}>
          {leadStates.map((item)=><option value={item} key={item}>{statusLabels[item]}</option>)}</select></label>}
        {notice&&<p className="rml-note" role="status">{notice}</p>}
        {failure&&<p className="rml-error" role="alert">{failure}</p>}
        <div className="rml-actions">
          {current.slot_at&&can(user,'enquiryStatus')&&<button type="button" disabled={busy} onClick={()=>{if(confirm('Release this consultation time?'))void act('POST');}}>Release time</button>}
          {can(user,'enquiryDelete')&&<button type="button" disabled={busy} className="rml-danger" onClick={()=>{if(confirm('Permanently delete this enquiry?'))void act('DELETE');}}>Delete enquiry</button>}
        </div>
      </div>}
    </dialog>
  </div>;
}
