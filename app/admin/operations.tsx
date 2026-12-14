'use client';
import { useRef, useState, type FormEvent } from 'react';
import { leadStates, roles, type Role, type User } from '../../lib/site';
import { can, effectivePermissions, permissionLabels, permissions, type Permission } from '../../lib/permissions';
import { api,date,useResource } from './api';
import { imageAccept, uploadImage } from './image-input';
import { IpLocationCredit } from './customer-locations';
import { VerificationCodeField } from './security-account';

type Activity = { id:number; name:string|null; action:string; subject:string; created_at:string };
type Media = { id:string; name:string; width:number | null; height:number | null; archived:number; size_bytes:number | null; url:string; mime_type:string|null };
type Team = User & {active:number;created_at:string;customPermissions:boolean};
type Count = {count:number|string};
export function MediaLibrary() {
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(1);
  const {value,error,refresh}=useResource<{items:Media[];more:boolean}>('/media?page='+page+'&q='+encodeURIComponent(query));
  const [notice,setNotice]=useState('');
  const [actionError,setActionError]=useState('');
  const [pending,setPending]=useState(false);
  const [source,setSource]=useState<'file'|'url'>('file');
  async function add(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;
    const data=new FormData(form);
    setPending(true);setNotice('');setActionError('');
    try {
      if(source==='file'){
        const file=data.get('file');
        if (!(file instanceof File)||!file.size) throw new Error('Choose an image file.');
        await uploadImage(file);
      } else {
        await api('/media/links','POST',{name:data.get('name'),url:String(data.get('url')).trim()});
      }
      setNotice('Image added to the media library.');form.reset();setQuery('');setPage(1);refresh();
    } catch(e) {setActionError((e as Error).message);} finally {setPending(false);}
  }
  async function archive(item:Media) {
    setNotice('');setActionError('');
    try {await api('/media/'+item.id,'PATCH',{archived:!item.archived});refresh();}
    catch(e){setActionError((e as Error).message);}
  }
  return <div className="rml-stack">
    <section className="rml-panel">
      <h2>Add an image</h2>
      <div className="rml-tabs" aria-label="Image source">
        <button type="button" aria-pressed={source==='file'} disabled={pending} onClick={()=>setSource('file')}>Upload from device</button>
        <button type="button" aria-pressed={source==='url'} disabled={pending} onClick={()=>setSource('url')}>Use image URL</button>
      </div>
      <form key={source} onSubmit={add} className="rml-stack rml-media-add">
        {source==='file' ? <label>Image file<input name="file" type="file" required accept={imageAccept}/></label>
          : <div className="rml-grid"><label>Image name<input name="name" required maxLength={160}/></label><label>Image URL<input name="url" required maxLength={1800} placeholder="https://…"/></label></div>}
        <div><button className="rml-primary" disabled={pending}>{source==='file'?'Upload image':'Add image URL'}</button></div>
      </form>
      <p className="rml-muted">Uploads up to 7 MB are optimized to WebP. URL entries use the original image address.</p>
      {actionError&&<p className="rml-error" role="alert">{actionError}</p>}
      {notice&&<p className="rml-note" role="status">{notice}</p>}
    </section>
    <section className="rml-panel">
      <h2>Media library</h2>
      <label>Search by filename<input type="search" value={query} onChange={(e)=>{setQuery(e.target.value);setPage(1);}}/></label>
      {error&&<p className="rml-error">{error}</p>}
      {value?.items.length===0&&<p className="rml-muted">No matching media. Original design images are available in Website content fields.</p>}
      <div className="rml-media-grid">{value?.items.map((item)=>{
        const {url}=item;
        const video=Boolean(item.mime_type?.startsWith('video/'));
        return <article key={item.id}>
          {video?<video className="rml-review-media" aria-label={item.name} src={url} preload="none" controls playsInline/>:
            <img src={url} alt={item.name} loading="lazy" referrerPolicy="no-referrer"/>}
          <strong>{item.name}</strong><small>{item.size_bytes===null?'Linked image':`${video?'Video':item.width+' × '+item.height} · ${Math.ceil(item.size_bytes/1024)} KB`}{item.archived?' · Archived':''}</small>
          <input aria-label={'URL for '+item.name} value={url} readOnly onFocus={(e)=>e.target.select()}/>
          <div className="rml-actions">
            <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(url);setNotice('Media URL copied.');}catch{setNotice('Select and copy the media URL.');}}}>Copy URL</button>
            <button type="button" onClick={()=>void archive(item)}>{item.archived?'Restore':'Archive'}</button>
          </div>
        </article>;
      })}</div>
      <Pagination page={page} more={!!value?.more} setPage={setPage}/>
    </section>
  </div>;
}
function Pagination({page,more,setPage}:{page:number;more:boolean;setPage:(value:number)=>void}) {
  if (page===1&&!more) return null;
  return <div className="rml-actions rml-pagination"><button type="button" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page}</span><button type="button" disabled={!more} onClick={()=>setPage(page+1)}>Next</button></div>;
}
const eventLabels: Record<string,string>={page_view:'Page views',contact_click:'Contact clicks',whatsapp_click:'WhatsApp clicks',portfolio_view:'Portfolio interactions',lead_submit:'Tracked lead submits'};
type PageVisits={pages:(Count&{page:string})[];trackingEnabled:boolean};
function PageVisitTable({pages,trackingEnabled}:PageVisits) {
  return <>
    <p className="rml-muted">{trackingEnabled?'Page views are recorded by this website.':'Page-view tracking is off. The table shows any recorded views from the selected period.'}</p>
    <div className="rml-table-wrap"><table>
      <thead><tr><th scope="col">Public page</th><th scope="col">Page views</th></tr></thead>
      <tbody>{pages.map(({page,count})=><tr key={page}><th scope="row">{page==='home'?'/':'/'+page}</th><td>{Number(count).toLocaleString()}</td></tr>)}</tbody>
    </table></div>
  </>;
}
export function PageVisitReport() {
  const [days,setDays]=useState(30);
  const {value,error,pending,refresh}=useResource<PageVisits>('/analytics?days='+days);
  return <section className="rml-panel">
    <div className="rml-head"><h2>Page visits</h2><div className="rml-actions">
      <select aria-label="Page visit date range" value={days} onChange={(event)=>setDays(Number(event.target.value))}>
        <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
      </select>
      <button type="button" onClick={refresh}>Refresh visits</button>
    </div></div>
    {error&&<p className="rml-error" role="alert">{error}</p>}
    {pending?<p role="status">Loading page visits…</p>:value&&<PageVisitTable {...value}/>}
  </section>;
}
export function Analytics() {
  const [days,setDays]=useState(30);
  const {value,error,pending,refresh}=useResource<PageVisits&{totals:(Count&{event:string})[];daily:(Count&{day:string})[];campaigns:(Count&{campaign:string})[];leads:(Count&{status:string})[];countries:(Count&{country:string})[]}>('/analytics?days='+days);
  const maximum=Math.max(1,...(value?.daily.map((entry)=>Number(entry.count))||[]));
  const daily=Array.from({length:days},(_,index)=>{
    const day=new Date();day.setUTCDate(day.getUTCDate()-days+index+1);
    const label=day.toISOString().slice(0,10);
    return {label,count:Number(value?.daily.find((entry)=>entry.day===label)?.count||0)};
  });
  const count=(name:string)=>Number(value?.totals.find((entry)=>entry.event===name)?.count||0);
  return <div className="rml-stack">
    <section className="rml-panel">
      <div className="rml-head"><h2>Site activity</h2><div className="rml-actions">
        <select aria-label="Date range" value={days} onChange={(e)=>setDays(Number(e.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select>
        <button type="button" onClick={refresh}>Refresh</button>
      </div></div>
      {error&&<p role="alert" className="rml-error">{error}</p>}
      {pending&&!value&&<p>Loading analytics…</p>}
      <div className="rml-kpis">{Object.entries(eventLabels).map(([name,label])=><div key={name}><span>{label}</span><strong>{count(name).toLocaleString()}</strong></div>)}
        <div><span>Inbox enquiries</span><strong>{(value?.leads.reduce((sum,x)=>sum+Number(x.count),0)||0).toLocaleString()}</strong></div>
      </div>
      <h3>Daily page views · UTC</h3>
      <div className="rml-chart" role="img" aria-label={daily.map((x)=>x.label+': '+x.count).join(', ')}>
        {daily.map(({label,count:views})=><div title={label+': '+views} key={label} style={{height:Math.max(2,views/maximum*100)+'%'}}/>)}
      </div>
      <div className="rml-head rml-muted"><span>{daily[0]?.label}</span><span>{daily.at(-1)?.label}</span></div>
      <p className="rml-muted">Activity counts come from first-party tracking. Inbox counts come from submitted enquiries.</p>
    </section>
    <div className="rml-grid">
      <section className="rml-panel"><h2>Campaign traffic</h2>
        {value?.campaigns.length ? <table><tbody>{value.campaigns.map((entry)=><tr key={entry.campaign}><th>{entry.campaign}</th><td>{entry.count}</td></tr>)}</tbody></table> : <p className="rml-muted">No tracked UTM campaigns in this period.</p>}
      </section>
      <section className="rml-panel"><h2>Page breakdown</h2>
        {value&&<PageVisitTable {...value}/>}
      </section>
      <section className="rml-panel"><h2>Visits by country</h2>
        {value?.countries.length?<table><tbody>{value.countries.map(({country,count})=><tr key={country}><th scope="row">{new Intl.DisplayNames(['en'],{type:'region'}).of(country)??country}</th><td>{Number(count).toLocaleString()}</td></tr>)}</tbody></table>
          :<p className="rml-muted">No approximate countries recorded in this period.</p>}
        <IpLocationCredit/>
      </section>
      <section className="rml-panel"><h2>Lead status</h2><table><tbody>{leadStates.map((state)=><tr key={state}><th>{state}</th><td>{value?.leads.find((entry)=>entry.status===state)?.count||0}</td></tr>)}</tbody></table></section>
    </div>
  </div>;
}
function AccessList({member}:{member:User}) {
  return <ul className="rml-access-list">
    {member.permissions.map((permission)=><li key={permission}>{permissionLabels[permission]}</li>)}
    {member.role==='admin'&&<li>Manage team accounts and permissions</li>}
    {!member.permissions.length&&<li>Manage own account</li>}
  </ul>;
}

export function TeamManager({user}:{user:User}) {
  const {value,error,refresh}=useResource<{items:Team[]}>('/team');
  const [notice,setNotice]=useState('');
  const [saveError,setSaveError]=useState('');
  const [editing,setEditing]=useState<Team>();
  const [role,setRole]=useState<Role>('editor');
  const [custom,setCustom]=useState<Permission[]|null>(null);
  const [busy,setBusy]=useState(false);
  const editor=useRef<HTMLElement>(null);
  const access=effectivePermissions(role,custom);
  function select(member?: Team) {
    setEditing(member);setRole(member?.role??'editor');setCustom(member?.customPermissions?member.permissions:null);
    setSaveError('');
    if(member)editor.current?.scrollIntoView({block:'start',behavior:'instant'});
  }
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    const form=event.currentTarget; const data=new FormData(form);
    setBusy(true);setNotice('');setSaveError('');
    try {
      const base={name:data.get('name'),role,permissions:role==='admin'?null:custom};
      const password=data.get('password');
      if(editing)await api('/team/'+editing.id,'PATCH',{...base,active:data.get('active')==='on',...(password?{password}:{})});
      else await api('/team','POST',{...base,email:data.get('email'),password});
      setNotice(editing?'Account updated.':'Account created.');
      select();form.reset();refresh();
    } catch(e){setSaveError((e as Error).message);}
    finally{setBusy(false);}
  }
  return <div className="rml-stack">
    <section className="rml-panel" ref={editor}>
      <h2>{editing?'Edit team account':'Add team member'}</h2>
      <form key={editing?.id||0} onSubmit={save} className="rml-stack">
        <div className="rml-grid">
          <label>Name<input name="name" required disabled={busy} defaultValue={editing?.name} maxLength={120}/></label>
          <label>Email<input name="email" type="email" required disabled={busy||!!editing} defaultValue={editing?.email}/></label>
          <label>Role<select name="role" value={role} disabled={busy} onChange={(event)=>{setRole(event.target.value as Role);setCustom(null);}}>{roles.map((name)=><option key={name} value={name}>{name[0].toUpperCase()+name.slice(1)}</option>)}</select></label>
          <label>{editing?'New password (optional)':'Initial password'}<input name="password" required={!editing} disabled={busy} type="password" autoComplete="new-password" minLength={14} maxLength={128}/></label>
        </div>
        {editing&&<label className="rml-inline"><input type="checkbox" name="active" disabled={busy} defaultChecked={!!editing.active}/> Active account</label>}
        <fieldset className="rml-permissions" disabled={busy}>
          <legend>Account permissions</legend>
          {role==='admin' ? <p className="rml-muted">Administrators have full access, including team management.</p> : <>
            <label className="rml-inline"><input type="checkbox" checked={custom!==null} onChange={(event)=>setCustom(event.target.checked?access:null)}/> Customize access</label>
            <div className="rml-grid">
              {permissions.map((permission)=><label key={permission} className="rml-inline">
                <input type="checkbox" checked={access.includes(permission)} disabled={custom===null}
                  onChange={(event)=>{
                    if (event.target.checked) setCustom(effectivePermissions(role,[...access,permission]));
                    else setCustom(access.filter((item)=>item!==permission && (permission!=='enquiries' || !item.startsWith('enquiry'))));
                  }}/>
                {permissionLabels[permission]}
              </label>)}
            </div>
          </>}
        </fieldset>
        <div className="rml-actions"><button className="rml-primary" disabled={busy}>{editing?'Save account':'Create account'}</button>{editing&&<button type="button" disabled={busy} onClick={()=>select()}>Cancel</button>}</div>
      </form>
      {saveError&&<p className="rml-error" role="alert">{saveError}</p>}
      {notice&&<p className="rml-note" role="status">{notice}</p>}
    </section>
    <section className="rml-panel"><h2>Team accounts</h2>{error&&<p className="rml-error">{error}</p>}
      <div className="rml-table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Access</th><th>Action</th></tr></thead><tbody>{value?.items.map((member)=><tr key={member.id}>
        <td>{member.name}</td><td>{member.email}</td><td className="rml-role">{member.role}</td><td>{member.active?'Active':'Disabled'}</td>
        <td><details className="rml-member-access"><summary>{member.role==='admin'?'Full access':member.customPermissions?'Custom access':'Role defaults'} · {member.permissions.length+(member.role==='admin'?1:0)}</summary><AccessList member={member}/></details></td>
        <td>{member.id===user.id?'Your account':<button type="button" disabled={busy} onClick={()=>select(member)}>Edit access</button>}</td>
      </tr>)}</tbody></table></div>
    </section>
  </div>;
}
export function History({restore}:{restore:(id:number)=>Promise<void>}) {
  const {value,error}=useResource<{items:Array<{id:number; name:string|null; created_at:string}>}>('/revisions');
  const [busy,setBusy]=useState(false);
  return <section className="rml-panel"><h2>Published revisions</h2><p className="rml-muted">Restoring loads a revision into the draft. Use Publish to put it on the public website.</p>
    {error&&<p className="rml-error">{error}</p>}
    {value?.items.length===0&&<p>No published revisions yet.</p>}
    <div className="rml-table-wrap"><table><thead><tr><th>Revision</th><th>Published by</th><th>Published at</th><th>Action</th></tr></thead><tbody>{value?.items.map((item)=><tr key={item.id}>
      <td>#{item.id}</td><td>{item.name||'—'}</td><td>{date(item.created_at)}</td><td><button disabled={busy} type="button" onClick={async()=>{setBusy(true);try{await restore(item.id);}finally{setBusy(false);}}}>Restore to draft</button></td>
    </tr>)}</tbody></table></div>
  </section>;
}
export function Audit() {
  const {value,error}=useResource<{items:Activity[]}>('/audit');
  return <section className="rml-panel"><h2>Recent activity</h2>{error&&<p className="rml-error">{error}</p>}
    <div className="rml-table-wrap"><table><thead><tr><th>Time</th><th>Account</th><th>Action</th><th>Record</th></tr></thead><tbody>{value?.items.map((item)=><tr key={item.id}>
      <td>{date(item.created_at)}</td><td>{item.name||'System'}</td><td>{item.action.replaceAll('_',' ')}</td><td>{item.subject}</td>
    </tr>)}</tbody></table></div>
  </section>;
}
function AdminAddress() {
  const {value,error,pending,refresh}=useResource<{entry:string}>('/entry');
  const [draft,setDraft]=useState<string>();
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [failure,setFailure]=useState('');
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    setBusy(true);setFailure('');setStatus('');
    try {
      const {entry}=await api<{entry:string}>('/entry','PATCH',{entry:draft??value?.entry});
      setDraft(entry);
      history.replaceState(null,'','/'+entry+'#account');
      refresh();setStatus('Login address updated.');
    } catch(error) {setFailure((error as Error).message);}
    finally {setBusy(false);}
  }
  return <section className="rml-panel rml-stack">
    <h2>Admin login address</h2>
    {value&&<p className="rml-muted">Current login page <a href={'/'+value.entry} className="rml-address-link">/{value.entry}</a></p>}
    <form onSubmit={save} className="rml-stack">
      <label>Login path<input value={draft??value?.entry??''} disabled={busy} onChange={(event)=>setDraft(event.target.value)} required maxLength={61} autoComplete="off" placeholder="team-console"/></label>
      <small>Use 3–60 letters, numbers or hyphens. Start and end with a letter or number.</small>
      <div><button className="rml-primary" disabled={pending||busy||!value||draft===undefined||draft===value.entry}>Save login address</button></div>
    </form>
    {(failure||error)&&<p role="alert" className="rml-error">{failure||error}</p>}
    {status&&<p className="rml-note" role="status">{status}</p>}
  </section>;
}

export function Account({user,factorEnabled=false,unsavedChanges,passwordPending,signedOut}:{
  user:User;factorEnabled?:boolean;unsavedChanges:boolean;passwordPending:(value:boolean)=>void;signedOut:()=>void;
}) {
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    if(unsavedChanges){setNotice('Save your website draft before changing your password.');return;}
    const data=new FormData(event.currentTarget);
    if(data.get('next')!==data.get('confirm')){setNotice('Passwords must match.');return;}
    setBusy(true);passwordPending(true);setNotice('');
    try{await api('/password','POST',{current:data.get('current'),next:data.get('next'),...(factorEnabled?{code:data.get('code')}:{})});signedOut();}
    catch(e){setNotice((e as Error).message);}
    finally{setBusy(false);passwordPending(false);}
  }
  return <div className="rml-stack"><section className="rml-panel rml-stack"><h2>Account</h2><p>{user.name} · {user.email} · {user.role}</p>
    <details className="rml-member-access"><summary>Your permissions</summary><AccessList member={user}/></details>
    <form className="rml-stack" onSubmit={submit}>
      <label>Current password<input type="password" name="current" disabled={busy} required autoComplete="current-password"/></label>
      <label>New password<input type="password" name="next" disabled={busy} required autoComplete="new-password" minLength={14} maxLength={128}/></label>
      <label>Confirm new password<input type="password" name="confirm" disabled={busy} required autoComplete="new-password" minLength={14} maxLength={128}/></label>
      {factorEnabled&&<VerificationCodeField recovery/>}
      {unsavedChanges&&<p className="rml-note" role="status">Save your website draft before changing your password. Return to the editor to save your unsaved changes.</p>}
      <div className="rml-actions"><button className="rml-primary" disabled={busy||unsavedChanges}>Change password</button></div>
    </form>{notice&&<p className="rml-error" role="alert">{notice}</p>}
  </section>{user.role==='admin'&&<AdminAddress/>}</div>;
}
