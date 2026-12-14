'use client';

import { useState } from 'react';
import { mapsLocationUrl,type CustomerLocation } from '../../lib/location';
import { date,useResource } from './api';

export function IpLocationCredit() {
  return <p className="rml-muted"><a href="https://db-ip.com" target="_blank" rel="noopener noreferrer">IP Geolocation by DB-IP</a></p>;
}

function LocationMap({label,latitude,longitude}:{label:string;latitude:number|null;longitude:number|null}) {
  const href=mapsLocationUrl(latitude,longitude);
  return href?<a className="rml-button" href={href} target="_blank" rel="noopener noreferrer"
    referrerPolicy="no-referrer" title="Opening Google Maps sends these coordinates to Google">{label}</a>:null;
}

function LocationDetails({item}:{item:CustomerLocation}) {
  const approximate=item.approximate;
  const gps=item.gps;
  const ipFields=[
    ['Address',item.ip],
    ['Country',approximate?.country??approximate?.countryCode],
    ['Region',approximate?.region],
    ['City',approximate?.city],
    ['Postal code',approximate?.postalCode],
    ['ISP',approximate?.isp],
    ['Organization',approximate?.organization],
    ['Time zone',approximate?.timeZone],
    ['Coordinates',approximate?.latitude!=null&&approximate.longitude!=null?`${approximate.latitude}, ${approximate.longitude}`:null],
    ['Accuracy radius',approximate?.accuracyRadiusKm==null?null:`${approximate.accuracyRadiusKm} km`],
  ];
  return <details className="rml-panel">
    <summary><strong>{item.name}</strong> · {item.source==='enquiry'?'Home enquiry':'Contact form'} · {date(item.collectedAt)}</summary>
    <p className="rml-muted">Submission {item.enquiryId}</p>
    <div className="rml-grid">
      <section className="rml-panel rml-stack">
        <h3>Approximate IP location</h3>
        {item.ip?<dl>
          {ipFields.map(([label,value])=><div key={label}><dt><strong>{label}</strong></dt><dd>{value??'Unavailable'}</dd></div>)}
        </dl>:<p>The customer IP was unavailable.</p>}
        {approximate&&<LocationMap label="Open approximate map" latitude={approximate.latitude} longitude={approximate.longitude}/>}
      </section>
      <section className="rml-panel rml-stack">
        <h3>Precise device location</h3>
        {gps?<><dl>
          <div><dt><strong>Latitude</strong></dt><dd>{gps.latitude}</dd></div>
          <div><dt><strong>Longitude</strong></dt><dd>{gps.longitude}</dd></div>
          <div><dt><strong>Accuracy</strong></dt><dd>{gps.accuracy} m</dd></div>
          <div><dt><strong>Captured</strong></dt><dd>{date(gps.timestamp)}</dd></div>
        </dl>
        <LocationMap label="Open precise map" latitude={gps.latitude} longitude={gps.longitude}/></>:<p>No precise location was shared.</p>}
      </section>
    </div>
  </details>;
}

export function CustomerLocations() {
  const [search,setSearch]=useState('');
  const [query,setQuery]=useState('');
  const [kind,setKind]=useState('all');
  const [page,setPage]=useState(1);
  const {value,error,pending,refresh}=useResource<{items:CustomerLocation[];more:boolean;cityDatabase:boolean;networkDatabase:boolean}>(
    '/security/locations?'+new URLSearchParams({page:String(page),kind,q:query}),
  );
  return <section className="rml-panel rml-stack">
    <div className="rml-head"><h2>Customer locations</h2><button type="button" onClick={refresh}>Refresh locations</button></div>
    <p className="rml-muted">New submissions use approximate IP location. Device location is shown for older submissions that shared it. Opening a map sends its coordinates to Google.</p>
    {value&&!value.cityDatabase&&<p className="rml-muted">Country lookup is included. Configure a local GeoIP city database to look up available city and region details.</p>}
    <IpLocationCredit/>
    <form className="rml-actions" onSubmit={(event)=>{event.preventDefault();setQuery(search.trim());setPage(1);}}>
      <label>Search locations<input type="search" maxLength={100} value={search} onChange={(event)=>setSearch(event.target.value)}
        placeholder="Name, submission ID, IP, city or country"/></label>
      <label>Location type<select value={kind} onChange={(event)=>{setKind(event.target.value);setPage(1);}}>
        <option value="all">All locations</option><option value="ip">IP recorded</option><option value="gps">Device location shared</option>
      </select></label>
      <button type="submit">Search locations</button>
    </form>
    {error&&<p role="alert" className="rml-error">{error}</p>}
    {pending?<p role="status">Loading customer locations…</p>:value?.items.length?
      <div className="rml-stack">{value.items.map((item)=><LocationDetails key={item.enquiryId} item={item}/>)}</div>:
      !error&&<p className="rml-muted">No submitted locations match these filters.</p>}
    {(page>1||value?.more)&&<div className="rml-actions">
      <button type="button" disabled={pending||page===1} onClick={()=>setPage(page-1)}>Previous page</button>
      <span>Page {page}</span>
      <button type="button" disabled={pending||!value?.more} onClick={()=>setPage(page+1)}>Next page</button>
    </div>}
  </section>;
}
