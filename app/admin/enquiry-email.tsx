'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { api,useResource } from './api';

type Preferences={recipient:string;enabled:boolean};
type Connection='active'|'inactive'|'none'|'failed'|'untested';
type EmailStatus=Preferences&{
  provider:'managed'|'gmail'|'resend'|'smtp';configured:boolean;waiting:number;accepted:number;
  delivered:number;relayAccepted:number;failed:number;visitorConfirmationConfigured:boolean;
  smtp:{state:Connection;address:string|null;selected:boolean};
  gmail:{active:boolean;configured:boolean;address:string|null};
};
const connectionLabels:Record<Connection,string>={
  active:'Connected and Active',inactive:'Connected but Not Active',none:'No Email Account Connected',
  failed:'Connection Failed',untested:'Connection Test Required',
};
const providerLabels={managed:'Email Settings',gmail:'Existing Gmail',resend:'Resend',smtp:'Server SMTP'};

export function EnquiryEmailEditor({openEmailSettings}:{openEmailSettings?:()=>void}) {
  const {value,error,pending,refresh}=useResource<EmailStatus>('/enquiry-email');
  const [edits,setEdits]=useState<Preferences>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [failure,setFailure]=useState('');
  const settings=edits??value??{recipient:'',enabled:false};
  const changed=Boolean(value&&(settings.recipient.trim()!==value.recipient||settings.enabled!==value.enabled));
  const connection=value?.smtp.state==='none'&&value.gmail.configured
    ? (value.gmail.active?'active':'failed') : value?.smtp.state;
  const sender=value?.smtp.address??value?.gmail.address;
  useEffect(()=>{
    if(!value)return;
    setEdits((current)=>current?.recipient===value.recipient&&current.enabled===value.enabled?undefined:current);
  },[value]);
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy||pending||!value||!changed)return;
    setBusy(true);setMessage('');setFailure('');
    try {
      const saved=await api<EmailStatus>('/enquiry-email/preferences','PUT',settings);
      setEdits(saved);
      refresh();
      setMessage('Notification preferences saved.');
    } catch(error) { setFailure((error as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="rml-panel rml-stack">
    <div className="rml-head">
      <div><h2>Email notifications</h2><p className="rml-muted">Choose who receives new website enquiry notifications.</p></div>
      {connection&&<span className="rml-status-pill" data-state={connection==='active'?'live':'draft'}>{connectionLabels[connection]}</span>}
    </div>
    {error&&<p className="rml-error" role="alert">{error} <button type="button" onClick={refresh}>Retry</button></p>}
    {pending&&!value&&<p role="status">Loading email settings…</p>}
    {value&&<>
      <div>
        {sender&&<p className="rml-muted">Sending account {sender}</p>}
        {connection!=='active'&&<p className="rml-muted">{value.configured?
          `Notifications currently use ${providerLabels[value.provider]}.`:'Choose and test an account in Email Settings to enable delivery.'}</p>}
        {openEmailSettings&&<button type="button" onClick={openEmailSettings}>Open Email Settings</button>}
      </div>
      <form className="rml-stack" onSubmit={save}>
        <label>Notification recipient email<input value={settings.recipient} onChange={(event)=>setEdits({...settings,recipient:event.target.value})}
          disabled={busy} name="recipient" type="email" maxLength={254} placeholder="notifications@example.com" required={settings.enabled}/></label>
        <label className="rml-inline"><input type="checkbox" checked={settings.enabled} disabled={busy}
          onChange={(event)=>setEdits({...settings,enabled:event.target.checked})}/> Email me when a visitor submits an enquiry</label>
        <div><button className="rml-primary" disabled={busy||pending||!changed}>{busy?'Saving…':'Save notification preferences'}</button></div>
      </form>
      {message&&<p className="rml-note" role="status">{message}</p>}
      {failure&&<p className="rml-error" role="alert">{failure}</p>}
      <dl className="rml-grid rml-email-stats">
        <div><dt>Queued</dt><dd>{value.waiting}</dd></div>
        <div><dt>Awaiting delivery confirmation</dt><dd>{value.accepted}</dd></div>
        <div><dt>Delivered</dt><dd>{value.delivered}</dd></div>
        <div><dt>Accepted by mail server</dt><dd>{value.relayAccepted}</dd></div>
        <div><dt>Failed</dt><dd>{value.failed}</dd></div>
      </dl>
      <p className="rml-muted">Visitor email verification {value.visitorConfirmationConfigured?'is enabled.':'is unavailable on the current sender.'}</p>
    </>}
  </section>;
}
