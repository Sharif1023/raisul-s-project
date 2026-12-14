'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, date, useResource } from './api';
import { CustomerLocations } from './customer-locations';

const severities=['critical','high','medium','low'] as const;
type Severity=typeof severities[number];
type AlertStatus='open'|'acknowledged'|'resolved';
type Summary={unread:number;counts:Record<Severity,number>;open:number};
type Page<T>={items:T[];more:boolean};
type Alert={id:number|string;kind:string;severity:Severity;status:AlertStatus;title:string;ip:string|null;route:string|null;
  actor_id:number|null;target_id:number|null;occurrences:number;created_at:string;last_seen_at:string;acknowledged_at:string|null;resolved_at:string|null};
type LoginActivity={id:number|string;user_id:number|null;name:string|null;ip:string|null;browser:string|null;device:string|null;
  country:string|null;region:string|null;city:string|null;outcome:string;created_at:string};
type IpActivity={ip:string;blocked:boolean;expires_at:string|null;reason:string|null;signals:number;last_seen_at:string|null};
type AuditActivity={id:number|string;name:string|null;action:string;subject:string;created_at:string};
type Operations={
  checks:{name:string;state:string;summary:string;checked_at:string;latency_ms:number|null}[];backupMaxHours:number;
  criticalEmail:{configured:boolean;waiting:number;failed:number;delivered:number};enquiryEmail:{enabled:boolean;configured:boolean;waiting:number;failed:number};
};

const display=(value:string)=>value.replaceAll('_',' ').replaceAll('-',' ');
function Pagination({page,more,change}:{page:number;more:boolean;change:(page:number)=>void}) {
  if(page===1&&!more)return null;
  return <div className="rml-actions rml-pagination">
    <button type="button" disabled={page===1} onClick={()=>change(page-1)}>Previous</button>
    <span>Page {page}</span>
    <button type="button" disabled={!more} onClick={()=>change(page+1)}>Next</button>
  </div>;
}

// Refresh active administration tabs without continuously polling in a hidden tab.
function useLiveRefresh(refresh:()=>void,enabled=true,delay=5000) {
  useEffect(()=>{
    if(!enabled)return;
    const check=()=>{if(!document.hidden)refresh();};
    const timer=window.setInterval(check,delay);
    document.addEventListener('visibilitychange',check);
    return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',check);};
  },[refresh,enabled,delay]);
}
export function useSecuritySummary(enabled:boolean) {
  const [summary,setSummary]=useState<Summary>();
  const [revision,setRevision]=useState(0);
  const [pending,setPending]=useState(false);
  const refresh=useCallback(()=>setRevision((value)=>value+1),[]);
  useLiveRefresh(refresh,enabled&&!pending);
  useEffect(()=>{
    if(!enabled)return;
    let active=true;
    setPending(true);
    void api<Summary>('/security/summary').then((value)=>{if(active)setSummary(value);})
      .catch(()=>{if(active)setSummary(undefined);})
      .finally(()=>{if(active)setPending(false);});
    return ()=>{active=false;};
  },[enabled,revision]);
  return {summary:enabled?summary:undefined,refresh};
}

function Alerts({refreshSummary}:{refreshSummary:()=>void}) {
  const [search,setSearch]=useState('');
  const [q,setQuery]=useState('');
  const [severity,setSeverity]=useState('');
  const [status,setStatus]=useState('');
  const [page,setPage]=useState(1);
  const [busy,setBusy]=useState<number|string>();
  const [notice,setNotice]=useState('');
  const [actionError,setActionError]=useState('');
  const filters=new URLSearchParams();
  if(q)filters.set('q',q);
  if(severity)filters.set('severity',severity);
  if(status)filters.set('status',status);
  const {value,pending,error,refresh}=useResource<Page<Alert>>('/security/events?'+filters+'&page='+page);
  useLiveRefresh(refresh,!pending);
  async function update(id:number|string,state:'acknowledged'|'resolved') {
    setBusy(id);setNotice('');setActionError('');
    try {
      await api('/security/events/'+id,'PATCH',{status:state});
      setNotice(state==='resolved'?'Alert resolved.':'Alert acknowledged.');
      refresh();refreshSummary();
    }catch(error){setActionError((error as Error).message);}
    finally{setBusy(undefined);}
  }
  return <section className="rml-panel rml-stack" aria-labelledby="rml-security-timeline">
    <div className="rml-head"><h2 id="rml-security-timeline">Security event timeline</h2>
      <div className="rml-actions">
        <button type="button" onClick={()=>{refresh();refreshSummary();}}>Refresh alerts</button>
        <a className="rml-button" href={'/api/admin/security/events.csv?'+filters}>Export CSV</a>
      </div>
    </div>
    <form className="rml-security-filters" onSubmit={(event)=>{event.preventDefault();setQuery(search.trim());setPage(1);}}>
      <label>Search alerts<input type="search" value={search} maxLength={120} onChange={(event)=>setSearch(event.target.value)} placeholder="Event, IP or route"/></label>
      <label>Severity<select value={severity} onChange={(event)=>{setSeverity(event.target.value);setPage(1);}}>
        <option value="">All severities</option>{severities.map((level)=><option value={level} key={level}>{level[0].toUpperCase()+level.slice(1)}</option>)}
      </select></label>
      <label>Status<select value={status} onChange={(event)=>{setStatus(event.target.value);setPage(1);}}>
        <option value="">All statuses</option><option value="open">Unread</option><option value="acknowledged">Acknowledged</option><option value="resolved">Resolved</option>
      </select></label>
      <button type="submit">Search</button>
    </form>
    {(error||actionError)&&<p role="alert" className="rml-error">{error||actionError}</p>}
    {notice&&<p role="status" className="rml-note">{notice}</p>}
    {!value?.items?.length&&!error&&<p className="rml-muted">{pending?'Loading security events…':'No security events match these filters.'}</p>}
    {!!value?.items?.length&&<ol className="rml-security-timeline">
      {value.items.map((alert)=><li key={alert.id}>
        <div className="rml-security-event">
          <div className="rml-security-event-copy">
            <div className="rml-security-metadata"><span className="rml-security-severity" data-level={alert.severity}>{alert.severity}</span>
              <span>{alert.status==='open'?'Unread':display(alert.status)}</span><time dateTime={alert.last_seen_at}>{date(alert.last_seen_at)}</time>
            </div>
            <h3>{alert.title}</h3>
            <p className="rml-muted">
              {alert.ip&&<span>IP {alert.ip} · </span>}
              {alert.route&&<span>{alert.route} · </span>}
              <span>{alert.occurrences} {Number(alert.occurrences)===1?'occurrence':'occurrences'}</span>
            </p>
            {(alert.actor_id||alert.target_id)&&<small>{alert.actor_id?'Acting account #'+alert.actor_id:''}{alert.actor_id&&alert.target_id?' · ':''}{alert.target_id?'Affected account #'+alert.target_id:''}</small>}
          </div>
          {alert.status!=='resolved'&&<div className="rml-actions">
            {alert.status==='open'&&<button type="button" disabled={busy!==undefined} onClick={()=>void update(alert.id,'acknowledged')}>Acknowledge</button>}
            <button type="button" disabled={busy!==undefined} onClick={()=>void update(alert.id,'resolved')}>Resolve</button>
          </div>}
        </div>
      </li>)}
    </ol>}
    <Pagination page={page} more={!!value?.more} change={setPage}/>
  </section>;
}

function LoginHistory() {
  const [q,setQuery]=useState('');
  const [outcome,setOutcome]=useState('');
  const [page,setPage]=useState(1);
  const params=new URLSearchParams({page:String(page)});
  if(q)params.set('q',q);
  if(outcome)params.set('outcome',outcome);
  const {value,pending,error,refresh}=useResource<Page<LoginActivity>>('/security/logins?'+params);
  useLiveRefresh(refresh,!pending,10000);
  return <section className="rml-panel rml-stack">
    <div className="rml-head"><h2>Admin sign-in history</h2><button type="button" onClick={refresh}>Refresh history</button></div>
    <div className="rml-grid">
      <label>Search sign-ins<input value={q} maxLength={100} type="search" onChange={(e)=>{setQuery(e.target.value);setPage(1);}} placeholder="Account, IP or browser"/></label>
      <label>Outcome<select value={outcome} onChange={(e)=>{setOutcome(e.target.value);setPage(1);}}>
        <option value="">All attempts</option><option value="success">Successful</option><option value="password_failed">Password failed</option>
        <option value="mfa_failed">2FA failed</option><option value="mfa_required">2FA requested</option><option value="locked">Locked out</option>
      </select></label>
    </div>
    {error&&<p role="alert" className="rml-error">{error}</p>}
    {value?.items.length?<div className="rml-table-wrap"><table>
      <thead><tr><th scope="col">When</th><th scope="col">Account</th><th scope="col">Outcome</th><th scope="col">IP and approximate location</th><th scope="col">Device and browser</th></tr></thead>
      <tbody>{value.items.map((item)=><tr key={item.id}>
        <td>{date(item.created_at)}</td><td>{item.name||'—'}</td><td className="rml-security-status">{display(item.outcome)}</td>
        <td>{item.ip||'—'}<small>{[item.city,item.region,item.country].filter(Boolean).join(', ')||'Location unavailable'}</small></td>
        <td>{item.device||'Unknown device'}<small>{item.browser||'Unknown browser'}</small></td>
      </tr>)}</tbody>
    </table></div>:!error&&<p className="rml-muted">{pending?'Loading sign-ins…':'No sign-ins match these filters.'}</p>}
    <Pagination page={page} more={!!value?.more} change={setPage}/>
  </section>;
}

function NetworkControls({refreshSummary}:{refreshSummary:()=>void}) {
  const [status,setStatus]=useState<'suspicious'|'blocked'>('suspicious');
  const [page,setPage]=useState(1);
  const [q,setQuery]=useState('');
  const [ip,setIp]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [actionError,setActionError]=useState('');
  const params=new URLSearchParams({status,page:String(page)});
  if(q)params.set('q',q);
  const {value,pending,error,refresh}=useResource<Page<IpActivity>>('/security/ips?'+params);
  useLiveRefresh(refresh,!pending,10000);
  async function block(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;
    const data=new FormData(form);
    setBusy(true);setNotice('');setActionError('');
    try {
      await api('/security/ips','POST',{ip:ip.trim(),reason:String(data.get('reason')||'').trim(),hours:Number(data.get('hours'))});
      setIp('');form.reset();setStatus('blocked');setPage(1);setNotice('IP address blocked.');refresh();refreshSummary();
    }catch(error){setActionError((error as Error).message);}
    finally{setBusy(false);}
  }
  async function unblock(address:string) {
    setBusy(true);setNotice('');setActionError('');
    try {
      await api('/security/ips','DELETE',{ip:address});setNotice('IP address unblocked.');refresh();refreshSummary();
    }catch(error){setActionError((error as Error).message);}
    finally{setBusy(false);}
  }
  return <div className="rml-stack">
    <section className="rml-panel rml-stack"><h2>Block an IP address</h2>
      <form className="rml-security-filters" onSubmit={block}>
        <label>IP address<input value={ip} onChange={(e)=>setIp(e.target.value)} placeholder="IPv4 or IPv6 address" maxLength={45} required/></label>
        <label>Duration<select name="hours" defaultValue="24"><option value="1">1 hour</option><option value="24">24 hours</option><option value="168">7 days</option></select></label>
        <label>Reason<input name="reason" maxLength={160} placeholder="Optional internal note"/></label>
        <button type="submit" disabled={busy}>Block IP</button>
      </form>
      {notice&&<p role="status" className="rml-note">{notice}</p>}
      {actionError&&<p role="alert" className="rml-error">{actionError}</p>}
    </section>
    <section className="rml-panel rml-stack">
      <div className="rml-head"><h2>IP activity</h2><button type="button" onClick={refresh}>Refresh IPs</button></div>
      <div className="rml-grid">
        <label>List<select value={status} onChange={(e)=>{setStatus(e.target.value as typeof status);setPage(1);}}><option value="suspicious">Suspicious IPs</option><option value="blocked">Blocked IPs</option></select></label>
        <label>Search addresses<input type="search" maxLength={45} value={q} onChange={(e)=>{setQuery(e.target.value);setPage(1);}}/></label>
      </div>
      {error&&<p role="alert" className="rml-error">{error}</p>}
      {value?.items.length?<div className="rml-table-wrap"><table>
        <thead><tr><th scope="col">IP</th><th scope="col">Activity</th><th scope="col">Last seen / expiry</th><th scope="col">Action</th></tr></thead>
        <tbody>{value.items.map((entry)=><tr key={entry.ip}>
          <th scope="row">{entry.ip}</th>
          <td>{entry.blocked?'Blocked':entry.signals+' signals'}{entry.reason&&<small>{entry.reason}</small>}</td>
          <td>{date(entry.blocked?entry.expires_at:entry.last_seen_at)}</td>
          <td>{entry.blocked?<button type="button" disabled={busy} onClick={()=>void unblock(entry.ip)}>Unblock</button>
            :<button type="button" disabled={busy} onClick={()=>setIp(entry.ip)}>Use this IP</button>}</td>
        </tr>)}</tbody>
      </table></div>:!error&&<p className="rml-muted">{pending?'Loading IP activity…':'No addresses match these filters.'}</p>}
      <Pagination page={page} more={!!value?.more} change={setPage}/>
    </section>
  </div>;
}

function AuditTrail() {
  const [page,setPage]=useState(1);
  const [q,setQuery]=useState('');
  const {value,pending,error,refresh}=useResource<Page<AuditActivity>>('/security/audit?'+new URLSearchParams({page:String(page),q}));
  return <section className="rml-panel rml-stack">
    <div className="rml-head"><h2>Admin audit trail</h2><button type="button" onClick={refresh}>Refresh audit trail</button></div>
    <label>Search audit actions<input type="search" value={q} maxLength={100} onChange={(e)=>{setQuery(e.target.value);setPage(1);}}/></label>
    {error&&<p className="rml-error" role="alert">{error}</p>}
    {value?.items.length?<div className="rml-table-wrap"><table>
      <thead><tr><th scope="col">When</th><th scope="col">Account</th><th scope="col">Action</th><th scope="col">Reference</th></tr></thead>
      <tbody>{value.items.map((row)=><tr key={row.id}><td>{date(row.created_at)}</td><td>{row.name||'System'}</td>
        <td className="rml-security-status">{display(row.action)}</td><td>{row.subject}</td></tr>)}</tbody>
    </table></div>:!error&&<p className="rml-muted">{pending?'Loading audit actions…':'No audit actions match this search.'}</p>}
    <Pagination page={page} more={!!value?.more} change={setPage}/>
  </section>;
}

const checkNames={api:'API',database:'Database',backup:'Backups',smtp:'SMTP'} as const;
function SystemChecks() {
  const {value,error,pending,refresh}=useResource<Operations>('/security/operations');
  useLiveRefresh(refresh,!pending,15000);
  return <div className="rml-stack">
    <section className="rml-panel rml-stack"><div className="rml-head"><h2>System health</h2><button type="button" onClick={refresh}>Refresh health</button></div>
      {error&&<p role="alert" className="rml-error">{error}</p>}
      {!value&&!error&&pending&&<p role="status">Loading monitor status…</p>}
      {value&&<div className="rml-grid">
        {Object.entries(checkNames).map(([name,label])=>{
          const check=value.checks.find((entry)=>entry.name===name);
          return <div key={name} className="rml-field rml-stack">
            <div className="rml-head"><strong>{label}</strong><span className="rml-security-status">{check?display(check.state):'Awaiting first check'}</span></div>
            {check&&<><p>{check.summary}</p><small>{date(check.checked_at)}{check.latency_ms!==null?' · '+check.latency_ms+' ms':''}</small></>}
          </div>;
        })}
      </div>}
    </section>
    {value&&<section className="rml-panel rml-stack"><h2>Email delivery</h2><div className="rml-grid">
      <div className="rml-field rml-stack"><strong>Critical alert email</strong>
        <p>{value.criticalEmail.configured?'Configured':'Set the alert recipient and SMTP relay on the server.'}</p>
        <p>{value.criticalEmail.waiting} waiting · {value.criticalEmail.failed} failed · {value.criticalEmail.delivered} accepted by relay</p>
      </div>
      <div className="rml-field rml-stack"><strong>Enquiry notifications</strong>
        <p>{value.enquiryEmail.enabled?(value.enquiryEmail.configured?'Enabled':'Enabled · email setup needed'):'Disabled'}</p>
        <p>{value.enquiryEmail.waiting} waiting · {value.enquiryEmail.failed} failed</p>
      </div>
    </div></section>}
  </div>;
}

const tabs={alerts:'Alerts',logins:'Sign-ins',network:'IP management',locations:'Customer locations',audit:'Audit trail',system:'System health'} as const;
export function SecurityCenter({summary,refreshSummary}:{summary?:Summary;refreshSummary:()=>void}) {
  const [tab,setTab]=useState<keyof typeof tabs>('alerts');
  return <div className="rml-stack rml-security-center">
    <section className="rml-panel rml-stack" aria-label="Security alert summary">
      <div className="rml-head"><h2>Security overview</h2><span role="status" aria-live="polite" className="rml-security-unread">
        {summary?summary.unread+' unread '+(summary.unread===1?'alert':'alerts'):'Alert counts unavailable'}
      </span></div>
      <div className="rml-security-counters">
        {severities.map((severity)=><div key={severity} className="rml-security-counter" data-level={severity}>
          <span>{severity}</span><strong>{summary?.counts[severity]??'—'}</strong>
        </div>)}
      </div>
    </section>
    <nav className="rml-tabs" aria-label="Security Center sections">
      {Object.entries(tabs).map(([key,label])=><button key={key} type="button" aria-pressed={tab===key} onClick={()=>setTab(key as keyof typeof tabs)}>{label}</button>)}
    </nav>
    {tab==='alerts'&&<Alerts refreshSummary={refreshSummary}/>}
    {tab==='logins'&&<LoginHistory/>}
    {tab==='network'&&<NetworkControls refreshSummary={refreshSummary}/>}
    {tab==='locations'&&<CustomerLocations/>}
    {tab==='audit'&&<AuditTrail/>}
    {tab==='system'&&<SystemChecks/>}
  </div>;
}
