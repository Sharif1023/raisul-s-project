'use client';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  bookingWebsite, formatBookingDateTime, bookingTimeFormatter,
  groupBookingSlots, initialBookingDetails, initialBookingQuestions, snapshotBookingAnswers, validBookingPhone,
  validBookingTimeZone, type BookingInput, type BookingQuestion, type ContactPage,
} from '../../lib/contact';
import { BookingCalendar } from './booking-calendar';
import { PageArrow } from '../detail-page';
import { BookingTimeZonePicker } from './booking-time-zone-picker';
import { BookingReceiptView, type PublicBookingReceipt } from './booking-receipt';

type Details={name:string;email:string;phone:string;website:string;service:string;channels:string[];honey:string};
const stages=['Pick a time','Your details'];
const emptyDetails:Details={name:'',email:'',phone:'',website:'',service:'',channels:[],honey:''};

export function BookingForm({channels,services,questions=initialBookingQuestions,settings=initialBookingDetails,avatar='',enabled,success,preview,previewSlots=[]}:{
  channels:string[];services:string[];questions?:BookingQuestion[];settings?:ContactPage['bookingDetails'];avatar?:string;
  enabled:boolean;success:string;preview:boolean;previewSlots?:string[];
}) {
  const [step,setStep]=useState(0);
  const [details,setDetails]=useState<Details>(emptyDetails);
  const [answers,setAnswers]=useState<BookingInput>({});
  const [slots,setSlots]=useState<string[]>([]);
  const [day,setDay]=useState('');
  const [slot,setSlot]=useState('');
  const [timeZone,setTimeZone]=useState('');
  const [hour12,setHour12]=useState(true);
  const [confirmed,setConfirmed]=useState<PublicBookingReceipt|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(!preview&&enabled);
  const [slotError,setSlotError]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const panel=useRef<HTMLDivElement>(null);
  const previousStep=useRef(step);
  const requestId=useRef('');
  const availableSlots=preview?previewSlots:slots;
  const days=useMemo(()=>timeZone?groupBookingSlots(availableSlots,timeZone):[],[availableSlots,timeZone]);
  const slotFormatter=useMemo(()=>bookingTimeFormatter(timeZone||'UTC',hour12),[timeZone,hour12]);
  const activeDay=days.find((date)=>date.key===day)??days[0];

  useEffect(()=>{
    try {
      const local=Intl.DateTimeFormat().resolvedOptions().timeZone;
      if(validBookingTimeZone(local))setTimeZone((selected)=>selected||local);
    } catch { /* The time zone picker remains available. */ }
  },[]);

  useEffect(()=>{
    if (previousStep.current===step) return;
    previousStep.current=step;
    panel.current?.scrollIntoView({block:'start',behavior:'instant'});
    panel.current?.focus({preventScroll:true});
  },[step]);

  useEffect(()=>{
    const selected=slot?days.find((date)=>date.slots.includes(slot)):undefined;
    setDay((current)=>selected?.key||(days.some((date)=>date.key===current)?current:days[0]?.key||''));
  },[days,slot]);

  useEffect(()=>{
    if (step!==0||preview||!enabled) return;
    const controller=new AbortController();
    setLoading(true);setSlotError(false);
    void fetch('/api/consultations',{cache:'no-store',signal:controller.signal}).then(async (response)=>{
      if (!response.ok) throw new Error('Could not load times.');
      const result=await response.json() as {slots:string[]};
      if (controller.signal.aborted) return;
      setSlots(result.slots);setSlot((current)=>result.slots.includes(current)?current:'');
    }).catch(()=>{
      if (!controller.signal.aborted) {setSlots([]);setSlot('');setSlotError(true);}
    }).finally(()=>{
      if (!controller.signal.aborted)setLoading(false);
    });
    return ()=>controller.abort();
  },[step,preview,enabled,refresh]);

  function continueToDetails(time:string|null) {
    setSlot(time||'');setError('');setStep(1);
  }
  function setAnswer(key:string,value:string|string[]) {
    setAnswers((current)=>({...current,[key]:value}));
  }
  function update(key:Exclude<keyof Details,'channels'>,value:string) {
    setDetails((current)=>({...current,[key]:value}));
  }
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy||preview)return;
    if ((settings.requirePhone||details.phone.trim())&&!validBookingPhone(details.phone.trim())) {
      setError('Enter a valid phone number, including the country code if applicable.');
      event.currentTarget.querySelector<HTMLInputElement>('[name=phone]')?.focus();
      return;
    }
    if(!details.channels.length){setError('Select at least one platform.');return;}
    let address='';
    let snapshot;
    try {
      snapshot=snapshotBookingAnswers(questions,answers);
      address=bookingWebsite(details.website);
    } catch (error) {setError((error as Error).message||'Check your answers and website address.');return;}
    setBusy(true);setError('');
    requestId.current ||= crypto.randomUUID();
    try {
      const response=await fetch('/api/consultations',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...details,id:requestId.current,name:details.name.trim(),email:details.email.trim(),website:address,
          service:details.service||details.channels[0],
          goal:(snapshot.find((answer)=>answer.id==='business-goal')?.value||snapshot[0]?.value||'').slice(0,300).replace(/[\uD800-\uDBFF]$/,''),
          slot:slot||null,visitorTimeZone:timeZone||'UTC',answers}),signal:AbortSignal.timeout(12000),
      });
      const result=await response.json();
      if (!response.ok) {
        if(response.status===409){setRefresh((value)=>value+1);setStep(0);}
        throw new Error(result.error||'The enquiry could not be sent.');
      }
      const receipt={reference:requestId.current,slot:result.slot,timeZone:result.visitorTimeZone||timeZone,hour12,
        message:success,verifyEmail:['queued','pending'].includes(result.confirmation?.status)};
      document.dispatchEvent(new Event('rml:consultation-completed'));
      try {
        sessionStorage.setItem('rml-booking-receipt',JSON.stringify(receipt));
        location.assign('/contact/booking-confirmed');
      } catch {
        setConfirmed(receipt);
        setStep(2);
      }
    } catch (error) {setError((error as Error).message||'Please try again.');}
    finally {setBusy(false);}
  }

  if (confirmed) return <div ref={panel} tabIndex={-1} className="rml-booking"><BookingReceiptView receipt={confirmed}/></div>;
  if (!enabled) return <p className="rml-booking-paused">Online enquiries are paused. Use WhatsApp or email to get in touch.</p>;
  return <div className="rml-booking" ref={panel} tabIndex={-1}>
    <div className="rml-booking-summary">
      {avatar&&<img src={avatar} width={58} height={58} alt="" decoding="async" referrerPolicy="no-referrer"/>}
      <div>
        {settings.host&&<p className="rml-booking-host">{settings.host}</p>}
        <h2>{settings.title}</h2>
        <p>{settings.description}</p>
        <ul className="rml-booking-meta"><li>30 minutes</li><li>{settings.meetingNote}</li></ul>
      </div>
    </div>
    <ol className="rml-booking-steps" aria-label="Consultation progress">{stages.map((stage,index)=>
      <li key={stage} aria-current={index===step?'step':undefined} data-completed={index<step||undefined}><span>{index<step?'✓':index+1}</span>{stage}</li>)}</ol>
    <progress value={step+1} max={stages.length} aria-label="Consultation form progress"/>
    {step===0&&<section className="rml-booking-fields rml-booking-stage" aria-labelledby="rml-time-title">
      <div><h3 id="rml-time-title">{settings.calendarHeading}</h3><p>Choose an available day and time in your time zone.</p></div>
      <div className="rml-booking-zone-row">
        <BookingTimeZonePicker value={timeZone} onChange={setTimeZone}/>
        <label className="rml-booking-clock">Time format<select value={hour12?'12':'24'} onChange={(event)=>setHour12(event.target.value==='12')}>
          <option value="12">12-hour</option><option value="24">24-hour</option>
        </select></label>
      </div>
      {!timeZone&&<p>Choose your time zone to see available times.</p>}
      {loading&&<p role="status">Loading available times…</p>}
      {!loading&&slotError&&<p>Times are temporarily unavailable. You can still send an enquiry.</p>}
      {!loading&&!slotError&&!availableSlots.length&&<p>{preview?'Draft preview: availability loads on the published page.':'No times are currently available. You can still send an enquiry.'}</p>}
      {preview&&!!availableSlots.length&&<p className="rml-booking-preview-note">Preview with sample times. Submissions are disabled.</p>}
      {!loading&&activeDay&&<div className="rml-booking-schedule">
        <BookingCalendar days={days} selected={activeDay.key} onSelect={(key)=>{if(key!==activeDay.key){setDay(key);setSlot('');}}}/>
        <fieldset className="rml-time-slots"><legend>{activeDay.label}</legend>{activeDay.slots.map((time)=>
          <label key={time}><input type="radio" name="slot" checked={slot===time} onChange={()=>setSlot(time)}/>{slotFormatter.format(new Date(time))}</label>)}
        </fieldset>
      </div>}
      {slot&&<p className="rml-booking-time-review"><strong>Your time: {formatBookingDateTime(slot,timeZone,hour12)}</strong></p>}
      <div className="rml-booking-actions">
        <button type="button" className="rml-page-button rml-page-button-soft" onClick={()=>continueToDetails(null)}>Continue without booking</button>
        {!!days.length&&<button type="button" disabled={loading||!slot} className="rml-page-button rml-page-button-primary" onClick={()=>continueToDetails(slot)}>Continue to your details<span className="rml-action-arrow"><PageArrow/></span></button>}
      </div>
    </section>}
    {step===1&&<form onSubmit={submit} className="rml-booking-fields rml-booking-details rml-booking-stage">
      <div className="rml-booking-wide"><h3>{settings.detailsHeading}</h3><p>Share a little context so we can make the most of our conversation.</p>
        {slot&&<p className="rml-booking-time-review"><strong>{formatBookingDateTime(slot,timeZone,hour12)}</strong><br/>{timeZone.replaceAll('_',' ')} · 30 minutes</p>}
      </div>
      <label>Name <span aria-hidden="true">*</span><input name="name" autoComplete="name" placeholder="Your name" minLength={2} maxLength={80} value={details.name} onChange={(event)=>update('name',event.target.value)} required/></label>
      <label>Email <span aria-hidden="true">*</span><input name="email" type="email" autoComplete="email" placeholder="you@company.com" maxLength={120} value={details.email} onChange={(event)=>update('email',event.target.value)} required/></label>
      <label>{settings.phoneLabel} {settings.requirePhone?<span aria-hidden="true">*</span>:<small>(optional)</small>}
        <input name="phone" type="tel" autoComplete="tel" placeholder="Phone number with country code" maxLength={50} value={details.phone} onChange={(event)=>update('phone',event.target.value)} required={settings.requirePhone}/>
      </label>
      <label>{settings.websiteLabel} <small>(optional)</small>
        <input name="website" inputMode="url" autoComplete="url" placeholder="example.com" maxLength={500} value={details.website} onChange={(event)=>update('website',event.target.value)}/>
      </label>
      <fieldset className="rml-booking-channels rml-booking-wide"><legend>{settings.platformLabel} <span aria-hidden="true">*</span><small>Choose all that apply.</small></legend>
        {channels.map((channel,index)=><label key={index}><input type="checkbox" name="channels" value={channel} checked={details.channels.includes(channel)} onChange={(event)=>setDetails((current)=>({...current,channels:event.target.checked?[...current.channels,channel]:current.channels.filter((item)=>item!==channel)}))}/>{channel}</label>)}
      </fieldset>
      {settings.showService&&<label className="rml-booking-wide">What can I help with? <span aria-hidden="true">*</span><select name="service" value={details.service} onChange={(event)=>update('service',event.target.value)} required>
        <option value="" disabled>Choose a service</option>{services.map((service,index)=><option key={index} value={service}>{service}</option>)}
      </select></label>}
      {questions.map((question)=>{
        const entry=answers[question.id];
        const name='question-'+question.id;
        const marker=question.required?<span aria-hidden="true">*</span>:<small>(optional)</small>;
        if (question.type==='checkboxes') {
          const selected=Array.isArray(entry)?entry:[];
          return <fieldset className="rml-booking-channels rml-booking-wide" key={question.id}>
            <legend>{question.label} {marker}<small>Choose all that apply.</small></legend>
            {question.options?.map((option)=><label key={option}><input type="checkbox" name={name} value={option} checked={selected.includes(option)}
              onChange={(event)=>setAnswer(question.id,event.target.checked?[...selected,option]:selected.filter((value)=>value!==option))}/>{option}</label>)}
          </fieldset>;
        }
        const value=typeof entry==='string'?entry:'';
        const change=(next:string)=>setAnswer(question.id,next);
        return <label className="rml-booking-wide" key={question.id}>{question.label} {marker}
          {question.type==='select'?<select name={name} value={value} onChange={(event)=>change(event.target.value)} required={question.required}>
            <option value="" disabled={question.required}>Select an option</option>
            {question.options?.map((option)=><option value={option} key={option}>{option}</option>)}
          </select>:question.type==='textarea'?<textarea name={name} rows={3} maxLength={1000} value={value}
            onChange={(event)=>change(event.target.value)} required={question.required}/>
            :<input name={name} maxLength={1000} value={value} onChange={(event)=>change(event.target.value)} required={question.required}/>}
        </label>;
      })}
      <label hidden>Leave this empty<input name="company_url" autoComplete="off" tabIndex={-1} value={details.honey} onChange={(event)=>update('honey',event.target.value)}/></label>
      <p className="rml-booking-wide rml-booking-location-note">We may record an approximate location from your internet connection with your booking.</p>
      <div className="rml-booking-wide rml-booking-actions">
        <button type="button" disabled={busy} className="rml-page-button" onClick={()=>{setStep(0);setError('');}}>Back to times</button>
        <button type="submit" disabled={busy||preview} className="rml-page-button rml-page-button-primary">{busy?'Submitting…':slot?settings.confirmLabel:'Send enquiry'}<span className="rml-action-arrow"><PageArrow/></span></button>
      </div>
      {preview&&<p className="rml-booking-wide">Draft preview · Submissions are disabled.</p>}
    </form>}
    {error&&<p className="rml-booking-error" role="alert">{error}</p>}
  </div>;
}
