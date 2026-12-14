'use client';

import { useState, type FormEvent } from 'react';
import {
  googleSmtpDefaults, smtpProviderLabels, smtpProviders,
  type BookingEmailSettings, type SmtpAccountSummary, type SmtpProvider, type SmtpSettings,
} from '../../lib/booking-email';
import { api, date, useResource } from './api';

const root = '/booking-email';
const empty: SmtpSettings = { provider:'gmail',sender:'',username:'',...googleSmtpDefaults };
const connectionLabel = { untested:'Test needed', connected:'Connected', failed:'Connection failed' };
const deliveryLabel = { queued:'Queued', sending:'Sending', retrying:'Retry scheduled', accepted:'Accepted by SMTP', failed:'Failed' };

function AccountForm({account,busy,save,cancel}:{
  account:SmtpAccountSummary|null;busy:boolean;
  save:(data:SmtpSettings & {password:string})=>Promise<void>;cancel:()=>void;
}) {
  const [provider,setProvider] = useState<SmtpProvider>(account?.provider??'gmail');
  const google = provider==='gmail'||provider==='workspace';
  const custom = account?.provider==='hosting'||account?.provider==='custom' ? account : null;
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const sender=String(form.get('sender'));
    void save({
      provider,sender,password:String(form.get('password')),
      ...(google?{...googleSmtpDefaults,username:sender}:{
        host:String(form.get('host')),port:Number(form.get('port')),
        security:form.get('security')==='ssl'?'ssl':'starttls',username:String(form.get('username')),
      }),
    });
  }
  return <form className="rml-panel rml-stack" onSubmit={submit}>
    <div className="rml-head"><h2>{account?'Edit account':'Add an email account'}</h2></div>
    <fieldset className="rml-editor-fields rml-stack" disabled={busy}>
      <div className="rml-booking-email-fields">
        <label>Provider<select value={provider} onChange={(event)=>setProvider(event.target.value as SmtpProvider)}>
          {smtpProviders.map((option)=><option key={option} value={option}>{smtpProviderLabels[option]}</option>)}
        </select></label>
        <label>Sender email address<input name="sender" type="email" autoComplete="off" required maxLength={254} defaultValue={account?.sender}/></label>
        {google?<p className="rml-muted rml-smtp-default">smtp.gmail.com · Port 465 · SSL/TLS</p>:<>
          <label>SMTP host<input name="host" placeholder="mail.your-provider.com" maxLength={253} required defaultValue={custom?.host}/></label>
          <label>SMTP port<input name="port" type="number" min={1} max={65535} required defaultValue={custom?.port}/></label>
          <label>SMTP security<select name="security" defaultValue={custom?.security??'starttls'}>
            <option value="ssl">SSL/TLS</option><option value="starttls">STARTTLS</option>
          </select></label>
          <label>SMTP username<input name="username" autoComplete="off" maxLength={254} required defaultValue={custom?.username}/></label>
        </>}
        <label>{google?'Google App Password':'SMTP password'}<input key={provider} name="password" type="password" autoComplete="new-password"
          maxLength={google?64:500} required={!account||account.provider!==provider}
          placeholder={account&&account.provider===provider?'Leave blank to keep the saved password':undefined}/></label>
      </div>
      {google?<p className="rml-muted">Enable 2-Step Verification and create a{' '}
        <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">Google App Password</a>.
        Workspace availability depends on your organization’s Google policies.</p>
        :<p className="rml-muted">Enter the outgoing mail settings supplied by your hosting company or SMTP provider.</p>}
      <div className="rml-actions"><button className="rml-primary">{busy?'Saving…':'Save account'}</button>
        <button type="button" onClick={cancel}>Cancel</button></div>
    </fieldset>
  </form>;
}

export function BookingEmailEditor() {
  const {value,error,pending,refresh}=useResource<BookingEmailSettings>(root);
  const [editing,setEditing]=useState<SmtpAccountSummary|null|undefined>();
  const [testing,setTesting]=useState<SmtpAccountSummary|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [failure,setFailure]=useState('');
  async function action(run:()=>Promise<unknown>,success:string,after?:()=>void) {
    setMessage('');setFailure('');setBusy(true);
    try { await run();after?.();setMessage(success); }
    catch (error) { setFailure((error as Error).message); }
    finally {setBusy(false);refresh();}
  }
  const sendTest=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if (!testing) return;
    const recipient=new FormData(event.currentTarget).get('recipient');
    void action(()=>api(`${root}/${testing.id}/test`,'POST',{recipient,revision:testing.revision}),
      'The SMTP server accepted the test email.',()=>setTesting(null));
  };
  return <div className="rml-stack">
    <section className="rml-panel rml-stack" aria-busy={pending}>
      <div className="rml-head"><div><h2>Booking email accounts</h2>
        <p className="rml-muted">The active account sends visitor emails and enquiry notifications. New booking alerts are sent to this account.</p>
      </div><button type="button" className="rml-primary" disabled={busy||!value?.encryptionConfigured}
        onClick={()=>{setEditing(null);setTesting(null);}}>Add email account</button></div>
      {value&&!value.encryptionConfigured&&<p className="rml-error" role="alert">Email encryption needs one-time deployment setup. Account management is available after the encryption key is configured.</p>}
      {value&&!value.activeId&&<p className="rml-muted">{value.managed
        ?'Booking email delivery is paused. Select an active account to resume sending for new bookings.'
        :'Select an active account to send website emails.'}</p>}
      {value?.legacyGmailAddress&&<div className="rml-actions">
        <span>Existing enquiry mailbox {value.legacyGmailAddress}</span>
        <button type="button" disabled={busy||!value.encryptionConfigured} onClick={()=>
          void action(()=>api(root+'/import-gmail','POST'),'Gmail imported. Test the account or make it active.')}>Import existing Gmail</button>
      </div>}
      {pending&&!value&&<p role="status">Loading email settings…</p>}
      {value?.accounts.map((account)=>{
        const active=value.activeId===account.id;
        const command=(name:string,success:string)=>void action(
          ()=>api(`${root}/${account.id}/${name}`,'POST',{revision:account.revision}),success);
        return <article className="rml-booking-email-account" key={account.id}>
          <div className="rml-head">
            <div><h3>{account.sender}</h3><p className="rml-muted">{smtpProviderLabels[account.provider]} · {account.host}:{account.port} · {account.security==='ssl'?'SSL/TLS':'STARTTLS'}</p></div>
            <div className="rml-actions">
              {active&&<span className="rml-status-pill" data-state="live">Active email</span>}
              <span className="rml-status-pill" data-state={account.connectionStatus==='connected'?'live':'draft'}>{connectionLabel[account.connectionStatus]}</span>
            </div>
          </div>
          <p className="rml-muted">Last successful connection {date(account.lastSuccessAt)}</p>
          {account.lastError&&<p className="rml-error">Last error · {account.lastError}</p>}
          <div className="rml-actions">
            {!active&&<button type="button" className="rml-primary" disabled={busy||!value.encryptionConfigured}
              onClick={()=>command('activate',`${account.sender} is now the active booking email.`)}>Make active</button>}
            <button type="button" disabled={busy||!value.encryptionConfigured} onClick={()=>command('verify','SMTP connection and authentication succeeded.')}>Test connection</button>
            <button type="button" disabled={busy||!value.encryptionConfigured} onClick={()=>{setTesting(account);setEditing(undefined);}}>Send test email</button>
            <button type="button" disabled={busy||!value.encryptionConfigured} onClick={()=>{setEditing(account);setTesting(null);}}>Edit</button>
            <button type="button" disabled={busy} onClick={()=>{
              const consequence=active?' New booking emails will pause until another account is activated.':'';
              if (window.confirm(`Remove ${account.sender}?${consequence}`)) void action(
                ()=>api(`${root}/${account.id}`,'DELETE',{revision:account.revision}),'Email account removed.',()=>{setEditing(undefined);setTesting(null);});
            }}>Remove</button>
          </div>
        </article>;
      })}
      {value&&!value.accounts.length&&<p className="rml-muted">No booking email accounts saved.</p>}
    </section>
    {editing!==undefined&&<AccountForm key={editing?.id||'new'} account={editing} busy={busy}
      cancel={()=>setEditing(undefined)} save={(input)=>action(
        ()=>editing?api(`${root}/${editing.id}`,'PUT',{...input,revision:editing.revision}):api(root,'POST',input),
        editing?'Account updated.':'Account saved. Test the connection or make it active.',()=>setEditing(undefined))}/>}
    {testing&&<form key={testing.id} className="rml-panel rml-stack" onSubmit={sendTest}>
      <h2>Send test email</h2><p className="rml-muted">From {testing.sender}</p>
      <label>Test recipient<input name="recipient" type="email" required maxLength={254} disabled={busy}/></label>
      <div className="rml-actions"><button className="rml-primary" disabled={busy}>{busy?'Sending…':'Send test email'}</button>
        <button type="button" disabled={busy} onClick={()=>setTesting(null)}>Cancel</button></div>
    </form>}
    {(failure||error)&&<p className="rml-error" role="alert">{failure||error}</p>}
    {message&&<p className="rml-note" role="status">{message}</p>}
    <section className="rml-panel rml-stack">
      <div className="rml-head"><h2>Recent booking email deliveries</h2>
        <button type="button" disabled={busy||pending} onClick={refresh}>Refresh status</button></div>
      {value?.deliveries.length?<div className="rml-booking-email-deliveries">{value.deliveries.map((job)=>
        <article key={job.id+job.kind}>
          <div className="rml-head"><strong>{job.kind==='customer'?'Customer confirmation':'Admin notification'}</strong>
            <span className="rml-status-pill" data-state={job.status==='accepted'?'live':'draft'}>{deliveryLabel[job.status]}</span></div>
          {job.address&&<span>{job.address}</span>}
          <small className="rml-muted">Booking {job.id} · {job.attempts} {job.attempts===1?'attempt':'attempts'}</small>
          {job.lastError&&<small className="rml-error">{job.lastError}</small>}
        </article>)}</div>:<p className="rml-muted">{pending?'Loading deliveries…':'No managed booking email deliveries yet.'}</p>}
    </section>
  </div>;
}
