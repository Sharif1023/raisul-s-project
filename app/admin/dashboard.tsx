'use client';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { withSiteDefaults, type Site, type User } from '../../lib/site';
import { can, draftPermissions, editPermissions, type Permission } from '../../lib/permissions';
import { api,date } from './api';
import { AppearanceEditor, SeoEditor, TrackingEditor } from './editor';
import { Account, Analytics, Audit, History, MediaLibrary, PageVisitReport, TeamManager } from './operations';
import { ImageUploadContext } from './image-input';
import { contentSelection, type ContentSelection } from './content-selection';
import { AdminIcon } from './icons';
import { LockKeyhole, Mail } from 'lucide-react';
import { Overview } from './overview';
import { Leads } from './enquiries';
import { SecurityAccount, VerificationCodeField } from './security-account';

const ContentWorkspace=dynamic(()=>import('./content-workspace').then((module)=>module.ContentWorkspace));
const BookingEmailEditor=dynamic(()=>import('./booking-email').then((module)=>module.BookingEmailEditor));
const navigation=[
  { id:'overview',label:'Overview',group:'Workspace',access:['analytics'] },
  { id:'content',label:'Pages & content',group:'Workspace',access:['content','seo','appearance','publish'] },
  { id:'appearance',label:'Appearance',group:'Workspace',access:['appearance'] },
  { id:'media',label:'Media library',group:'Workspace',access:['media'] },
  { id:'seo',label:'SEO and form',group:'Workspace',access:['seo'] },
  { id:'leads',label:'Enquiries',group:'Activity',access:['enquiries'] },
  { id:'analytics',label:'Analytics',group:'Activity',access:['analytics'] },
  { id:'email',label:'Email Settings',group:'Settings',access:[] },
  { id:'tracking',label:'Tracking',group:'Settings',access:['tracking'] },
  { id:'history',label:'Revisions',group:'Settings',access:['revisions'] },
  { id:'team',label:'Team',group:'Settings',access:[] },
  { id:'audit',label:'Audit log',group:'Settings',access:['audit'] },
  { id:'account',label:'Account',group:'Settings',access:[] },
] as const satisfies readonly { id:string;label:string;group:string;access:readonly Permission[] }[];
type Tab=typeof navigation[number]['id'];
const editable:Tab[]=['content','appearance','seo','tracking'];
type Draft={site:Site;version:number;publishedAt:string|null;changed:boolean};
const visibleTabs=(user:User)=>navigation.filter((item)=>item.id==='team'||item.id==='email'?user.role==='admin':item.id==='account'||can(user,...item.access));
const groups=['Workspace','Activity','Settings'] as const;
const olderContent:Record<string,ContentSelection>={
  visual:{page:'home',mode:'visual'},website:{page:'home',mode:'fields'},
  services:{page:'facebook-ads-2',mode:'fields'},contact:{page:'contact',mode:'fields'},
  footer:{page:'home',mode:'fields'},
};
const contentHash=({page,mode}:ContentSelection)=>'#content/'+page+'/'+mode;

function Login({onLogin,notice}:{onLogin:(user:User)=>void;notice:string}) {
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [challenge,setChallenge]=useState('');
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();const form=event.currentTarget;const data=new FormData(form);setBusy(true);setError('');
    try {
      if(challenge) {
        const {user}=await api<{user:User}>('/login/2fa','POST',{challenge,code:String(data.get('code')||'')});
        onLogin(user);
        return;
      }
      const result=await api<{user:User}|{twoFactorRequired:true;challenge:string}>('/login','POST',{email:String(data.get('email')).trim(),password:data.get('password')});
      if('twoFactorRequired' in result){
        form.reset();
        setChallenge(result.challenge);
      }else onLogin(result.user);
    } catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  return <main className="rml-admin rml-login">
    <form className="rml-panel rml-stack rml-login-card" onSubmit={submit}>
      <a href="/" className="rml-wordmark">Raisul’s Marketing Lab</a>
      {/* From Uiverse.io by alexruix - https://uiverse.io/alexruix/fat-cobra-72
          MIT License, Copyright (c) alexruix (Alex Ruiz) */}
      <h1 className="rml-login-title">{challenge?'Verify your sign-in':'Sign in to Admin'}</h1>
      {challenge?<><p className="rml-login-help">Open your authenticator app for the current six-digit code, or use one of your saved recovery codes.</p><VerificationCodeField recovery focus/></>
        :<>
          <label className="rml-login-field">
            <Mail className="rml-login-icon" aria-hidden="true" strokeWidth={1.8}/>
            <span className="rml-login-sr">Email</span>
            <input name="email" type="email" required autoComplete="username" placeholder="Email"/>
          </label>
          <label className="rml-login-field">
            <LockKeyhole className="rml-login-icon" aria-hidden="true" strokeWidth={1.8}/>
            <span className="rml-login-sr">Password</span>
            <input name="password" type="password" required autoComplete="current-password" placeholder="Password"/>
          </label>
        </>}
      {(error||notice)&&<p role={error?'alert':'status'} className={error?'rml-error':'rml-note'}>{error||notice}</p>}
      <button className="rml-primary rml-login-submit" disabled={busy}>{busy?'Verifying…':challenge?'Verify code':'Sign in'}</button>
      {challenge&&<button type="button" disabled={busy} onClick={()=>{setChallenge('');setError('');}}>Back to sign-in</button>}
    </form>
  </main>;
}
export default function Dashboard({checkSession}:{checkSession:boolean}) {
  const [user,setUser]=useState<User>();
  const [ready,setReady]=useState(!checkSession);
  const [tab,setTab]=useState<Tab>('overview');
  const [selection,setSelection]=useState<ContentSelection>({page:'home',mode:'visual'});
  const [menuOpen,setMenuOpen]=useState(false);
  const [draft,setDraft]=useState<Draft>();
  const [dirty,setDirty]=useState(false);
  const [busy,setBusy]=useState(false);
  const [uploadCount,setUploadCount]=useState(0);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [factorEnabled,setFactorEnabled]=useState(false);

  const enter=useCallback((current:User)=>{
    const [locationTab,page,mode]=location.hash.slice(1).split('/');
    const legacy=Object.hasOwn(olderContent,locationTab)?olderContent[locationTab]:undefined;
    const tabs=visibleTabs(current);
    const retiredSecurity=['security','security-center'].includes(locationTab);
    const target=tabs.find((item)=>item.id===(retiredSecurity?'account':legacy?'content':locationTab));
    if(retiredSecurity)history.replaceState(history.state,'','#account/2fa');
    setSelection(contentSelection(current,legacy?.page||page,legacy?.mode||mode));
    setUser(current);setTab(target?.id||tabs[0].id);setNotice('');setError('');setMenuOpen(false);
  },[]);
  useEffect(()=>{
    if(!checkSession)return;
    api<{user:User}>('/me').then((data)=>enter(data.user)).catch((e)=>{if(e.message!=='Please sign in.')setNotice(e.message);}).finally(()=>setReady(true));
  },[checkSession,enter]);
  const refresh=useCallback(async()=>{
    const state=await api<Draft>('/content');
    setDraft({...state,site:withSiteDefaults(state.site)});setDirty(false);
  },[]);
  const canUpload=!!user&&can(user,'media');
  const uploadContext=useMemo(()=>({
    canUpload,uploading:(active:boolean)=>setUploadCount((count)=>count+(active?1:-1)),
  }),[canUpload]);
  const userId=user?.id;
  const hasDraft=!!user&&can(user,...draftPermissions);
  useEffect(()=>{
    if(userId&&hasDraft)void refresh().catch((e)=>setError(e.message));
  },[userId,hasDraft,refresh]);
  useEffect(()=>{
    if(!userId)return;
    let active=true;
    function checkAccess() {
      void api<{user:User}>('/me').then(({user:current})=>{
        if(!active)return;
        setUser(current);
        const tabs=visibleTabs(current);
        setTab((selected)=>tabs.some((item)=>item.id===selected)?selected:tabs[0].id);
      }).catch(()=>{ /* Existing edits stay available if the session or network needs attention. */ });
    }
    window.addEventListener('focus',checkAccess);
    return ()=>{active=false;window.removeEventListener('focus',checkAccess);};
  },[userId]);
  useEffect(()=>{
    if(!dirty)return;
    function leave(event:BeforeUnloadEvent){event.preventDefault();event.returnValue='';}
    window.addEventListener('beforeunload',leave);
    return ()=>window.removeEventListener('beforeunload',leave);
  },[dirty]);
  function update(site:Site) {
    setDraft((state)=>state?{...state,site}:state);
    setDirty(true);setNotice('');
  }
  async function act(action:'save'|'publish'|'reload'|'restore',id?:number) {
    if(busy||uploadCount>0)return;
    setBusy(true);setError('');setNotice('');
    try {
      if(action==='reload'){await refresh();return;}
      if(!draft)throw new Error('Draft unavailable.');
      if(action==='save'){
        const result=await api<Draft>('/content','PUT',{version:draft.version,site:draft.site});
        setDraft(result);setDirty(false);setNotice('Draft saved.');
      }
      if(action==='publish'){
        const result=await api<Draft>('/publish','POST',{version:draft.version,...(dirty?{site:draft.site}:{})});
        setDraft(result);setDirty(false);setNotice('Published to the website.');
      }
      if(action==='restore'){
        if(dirty&&!window.confirm('Replace your unsaved changes with this revision?'))return;
        await api('/revisions/'+id+'/restore','POST',{version:draft.version});await refresh();setNotice('Revision restored to the draft.');
      }
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  async function logout() {
    if(dirty&&!window.confirm('Sign out and discard unsaved changes?'))return;
    try{await api('/logout','POST');setDraft(undefined);setUser(undefined);setDirty(false);setNotice('Signed out.');}
    catch(e){setError((e as Error).message);}
  }
  function navigate(value:Tab) {
    if(busy||uploadCount>0)return;
    setTab(value);setMenuOpen(false);setError('');setNotice('');
    history.replaceState(null,'',value==='content'&&user?contentHash(contentSelection(user,selection.page,selection.mode)):'#'+value);
    if(draft&&!dirty&&!busy&&editable.includes(value)&&!editable.includes(tab))void act('reload');
  }
  function selectContent(next:ContentSelection) {
    setSelection(next);
    history.replaceState(null,'',contentHash(next));
  }

  if(!ready)return <main className="rml-admin rml-login"><p role="status">Loading administration…</p></main>;
  if(!user)return <Login onLogin={enter} notice={notice}/>;
  const tabs=visibleTabs(user);
  const title=tabs.find((item)=>item.id===tab)?.label||'Admin';
  const uploading=uploadCount>0;
  const currentContent=contentSelection(user,selection.page,selection.mode);
  const editorOpen=editable.includes(tab)&&!!draft&&(tab!=='content'||currentContent.mode!=='email');
  const detailPage=tab==='content'&&currentContent.page!=='home';
  const livePath=detailPage?'/'+currentContent.page:'/';
  const previewPath=detailPage
    ? currentContent.page==='contact'||currentContent.page==='about'||currentContent.page==='blog'?'/preview?page='+currentContent.page:'/preview?service='+currentContent.page
    : '/preview';
  const publisher=can(user,'publish');
  const canEdit=can(user,...editPermissions);
  return <div className="rml-admin rml-shell">
    <aside className="rml-sidebar" data-menu-open={menuOpen}>
      <div className="rml-sidebar-brand">
        <a className="rml-wordmark" href="/">Raisul’s Marketing Lab</a>
        <button type="button" className="rml-menu-toggle" aria-controls="rml-admin-navigation" aria-expanded={menuOpen}
          onClick={()=>setMenuOpen(!menuOpen)}><AdminIcon name="menu"/> Menu</button>
      </div>
      <nav id="rml-admin-navigation" aria-label="Admin navigation">
        {groups.map((group)=>{
          const section=tabs.filter((item)=>item.group===group);
          return !!section.length&&<div className="rml-navigation-group" key={group}>
            <p>{group}</p>
            {section.map((item)=><button type="button" key={item.id} aria-current={tab===item.id?'page':undefined} disabled={busy||uploading}
              onClick={()=>navigate(item.id)}><AdminIcon name={item.id}/>{item.label}
            </button>)}
          </div>;
        })}
      </nav>
      <div className="rml-account">
        <span className="rml-account-avatar" aria-hidden="true">{user.name.trim().slice(0,1).toUpperCase()}</span>
        <div><strong title={user.name}>{user.name}</strong><small>{user.role}</small></div>
        <button type="button" aria-label="Sign out" title="Sign out" disabled={busy||uploading}
          onClick={()=>void logout()}><AdminIcon name="logout"/></button>
      </div>
    </aside>
    <main className="rml-admin-main">
      <header className="rml-top">
        <div><h1>{title}</h1>{editorOpen&&<div className="rml-draft-status">
          <span className="rml-status-pill" data-state={dirty||draft?.changed?'draft':'live'}>
            {dirty?'Unsaved edits':draft?.changed?'Awaiting publication':'Up to date'}
          </span>
          {draft?.publishedAt&&<span className="rml-muted">Published {date(draft.publishedAt)}</span>}
        </div>}</div>
        <div className="rml-actions">
          <a className="rml-button" href={livePath} target="_blank" rel="noreferrer">View site <AdminIcon name="external"/></a>
          {editorOpen&&<a className="rml-button" href={previewPath} target="_blank" rel="noreferrer">Preview saved draft</a>}
          {editorOpen&&canEdit&&<button type="button" disabled={busy||uploading||!dirty} onClick={()=>void act('save')}>Save draft</button>}
          {editorOpen&&publisher&&<button type="button" className="rml-primary" disabled={busy||uploading} onClick={()=>void act('publish')}><AdminIcon name="publish"/>Publish</button>}
        </div>
      </header>
      {editorOpen&&canEdit&&!publisher&&<p className="rml-muted rml-draft-note">Save your changes as a draft. Someone with Publish access can take them live.</p>}
      {error&&<div className="rml-error rml-actions" role="alert"><span>{error}</span>{hasDraft&&<button type="button" disabled={busy||uploading} onClick={()=>{if(!dirty||window.confirm('Discard unsaved changes and reload?'))void act('reload');}}>Reload draft</button>}</div>}
      {notice&&<p className="rml-note" role="status">{notice}</p>}
      {editable.includes(tab)&&!draft&&!error&&<p role="status">Loading draft…</p>}
      {draft&&editable.includes(tab)&&<ImageUploadContext.Provider value={uploadContext}>
        <fieldset disabled={busy||uploading} className="rml-editor-fields">
          {tab==='content'&&<ContentWorkspace site={draft.site} change={update} user={user} disabled={busy||uploading}
            selection={currentContent} onSelect={selectContent} openEmailSettings={()=>navigate('email')}/>}
          {tab==='appearance'&&<AppearanceEditor site={draft.site} change={update}/>}
          {tab==='seo'&&<SeoEditor site={draft.site} change={update}/>}
          {tab==='tracking'&&<div className="rml-stack">
            <TrackingEditor site={draft.site} change={update}/>
            {can(user,'analytics')&&<PageVisitReport/>}
          </div>}
        </fieldset>
      </ImageUploadContext.Provider>}
      {tab==='media'&&<MediaLibrary/>}
      {tab==='leads'&&<Leads user={user}/>}
      {tab==='overview'&&<Overview user={user} publishedAt={draft?.publishedAt} changed={draft?.changed} dirty={dirty}
        openContent={()=>navigate('content')} openEnquiries={()=>navigate('leads')} openAnalytics={()=>navigate('analytics')}/>}
      {tab==='analytics'&&<Analytics/>}
      {tab==='history'&&<History restore={(id)=>act('restore',id)}/>}
      {tab==='team'&&<TeamManager user={user}/>}
      {tab==='audit'&&<Audit/>}
      {tab==='email'&&user.role==='admin'&&<div className="rml-stack">
        <BookingEmailEditor/>
        <div className="rml-actions"><button type="button" onClick={()=>{
          navigate('content');selectContent({page:'contact',mode:'email'});
        }}>Manage enquiry notifications</button></div>
      </div>}
      {tab==='account'&&<div className="rml-stack">
        <SecurityAccount unsavedChanges={dirty} user={user} onUserChange={setUser} onFactorChange={setFactorEnabled}/>
        <Account user={user} factorEnabled={factorEnabled} unsavedChanges={dirty} passwordPending={setBusy}
          signedOut={()=>{setDraft(undefined);setUser(undefined);setDirty(false);setNotice('Password updated. Sign in again.');}}/>
      </div>}
    </main>
  </div>;
}
