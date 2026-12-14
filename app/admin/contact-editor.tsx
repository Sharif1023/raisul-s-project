'use client';
import { bookingQuestionTypes, bookingTimeZoneLabel, socialPlatforms,contactSectionIds,type BookingQuestion,type ContactPage } from '../../lib/contact';
import { PageSectionEditor } from './page-section-editor';
import type { Site } from '../../lib/site';
import { HomeField } from './editor';
import { ImageInput } from './image-input';

const bookingCopy={
  host:'Host name',title:'Consultation heading',description:'Consultation description',meetingNote:'Meeting information',
  calendarHeading:'Calendar heading',detailsHeading:'Details heading',phoneLabel:'Phone label',websiteLabel:'Website label',
  platformLabel:'Platform question',confirmLabel:'Booking button label',
} as const;
const questionTypeLabel={text:'Short answer',textarea:'Long answer',select:'One choice',checkboxes:'Multiple choices'};
const week=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const socialKeys=Object.keys(socialPlatforms) as (keyof typeof socialPlatforms)[];
export type ContactEditorSection = 'page'|'home-link'|'whatsapp'|'socials'|'booking';

export function ContactEditor({site,change,section}:{site:Site;change:(site:Site)=>void;section?:ContactEditorSection}) {
  const page=site.contactPage;
  const {whatsapp,schedule}=page;
  const edit=(patch:Partial<ContactPage>)=>change({...site,contactPage:{...page,...patch}});
  const editWhatsApp=(patch:Partial<ContactPage['whatsapp']>)=>edit({whatsapp:{...whatsapp,...patch}});
  const editSchedule=(patch:Partial<ContactPage['schedule']>)=>edit({schedule:{...schedule,...patch}});
  const editBooking=(patch:Partial<ContactPage['bookingDetails']>)=>edit({bookingDetails:{...page.bookingDetails,...patch}});
  const editQuestion=(id:string,patch:Partial<BookingQuestion>)=>edit({questions:page.questions.map((question)=>question.id===id?{...question,...patch}:question)});
  return <div className="rml-stack">
    {!section&&<PageSectionEditor ids={contactSectionIds} value={page.sectionOrder} onChange={(sectionOrder)=>edit({sectionOrder})}
      labels={{page:'Page label',channels:'WhatsApp and email',socials:'Social profiles',booking:'Consultation form'}}/>}
    {(!section||section==='page'||section==='home-link')&&<section className="rml-panel rml-stack">
      <h2>{section==='home-link'?'Contact link on Home':'Contact page'}</h2>
      {section!=='home-link'&&<>
        <label>Page label<input value={page.eyebrow} maxLength={120} onChange={(event)=>edit({eyebrow:event.target.value})}/></label>
        <ImageInput label="Contact background image" value={page.backgroundImage} onChange={(backgroundImage)=>edit({backgroundImage})}/>
      </>}
      {section!=='page'&&<label>Link text on the home page<input value={page.detailLink} maxLength={120} onChange={(event)=>edit({detailLink:event.target.value})}/></label>}
    </section>}
    {(!section||section==='socials')&&<section className="rml-panel rml-stack">
      <h2>Social profiles</h2>
      <label>Section heading<input value={page.socialHeading} maxLength={120} onChange={(event)=>edit({socialHeading:event.target.value})}/></label>
      <p className="rml-muted">Add your profile URLs. Leave a URL empty to hide that profile from the Contact page.</p>
      {socialKeys.map((key)=><label key={key}>{socialPlatforms[key]} URL
        <input type="url" value={page.socials[key]} maxLength={500} placeholder="https://…" onChange={(event)=>edit({socials:{...page.socials,[key]:event.target.value.trim()}})}/>
      </label>)}
    </section>}
    {(!section||section==='whatsapp')&&<section className="rml-panel rml-stack">
      <h2>WhatsApp</h2>
      <label className="rml-inline"><input type="checkbox" checked={whatsapp.visible} onChange={(event)=>editWhatsApp({visible:event.target.checked})}/> Show floating WhatsApp card</label>
      <HomeField site={site} change={change} fieldId="shared.whatsapp"/>
      <label>Floating card heading<input value={whatsapp.title} maxLength={120} onChange={(event)=>editWhatsApp({title:event.target.value})}/></label>
      <label>Contact card heading<input value={whatsapp.bookingTitle} maxLength={120} onChange={(event)=>editWhatsApp({bookingTitle:event.target.value})}/></label>
      <ImageInput label="WhatsApp avatar" value={whatsapp.avatar} onChange={(avatar)=>editWhatsApp({avatar})}/>
      <div className="rml-grid">
        <label>Availability label<input value={whatsapp.status} maxLength={90} onChange={(event)=>editWhatsApp({status:event.target.value})}/></label>
        <label>Reply time label<input value={whatsapp.response} maxLength={90} onChange={(event)=>editWhatsApp({response:event.target.value})}/></label>
      </div>
      <label>WhatsApp button label<input value={whatsapp.button} maxLength={120} onChange={(event)=>editWhatsApp({button:event.target.value})}/></label>
    </section>}
    {(!section||section==='booking')&&<section className="rml-panel rml-stack">
      <h2>Consultation form and times</h2>
      <div className="rml-grid">
        {(Object.keys(bookingCopy) as (keyof typeof bookingCopy)[]).map((key)=><label key={key}>{bookingCopy[key]}
          {key==='description'?<textarea value={page.bookingDetails[key]} rows={3} maxLength={420} onChange={(event)=>editBooking({[key]:event.target.value})}/>
            :<input value={page.bookingDetails[key]} maxLength={120} onChange={(event)=>editBooking({[key]:event.target.value})}/>}
        </label>)}
      </div>
      <label className="rml-inline"><input type="checkbox" checked={page.bookingDetails.requirePhone} onChange={(event)=>editBooking({requirePhone:event.target.checked})}/> Require a phone number</label>
      <label className="rml-inline"><input type="checkbox" checked={page.bookingDetails.showService} onChange={(event)=>editBooking({showService:event.target.checked})}/> Ask visitors to choose a service separately</label>
      <label>Form separator text<input value={page.bookingPrompt} maxLength={120} onChange={(event)=>edit({bookingPrompt:event.target.value})}/></label>
      <div className="rml-stack">
        <h3>Consultation questions</h3>
        <p className="rml-muted">Visitors choose their time zone and time first, then answer these questions before submitting. Saved enquiries retain the question wording used when they were sent.</p>
        {page.questions.map((question,index)=><div key={question.id} className="rml-panel rml-stack">
          <label>Question {index+1}<input value={question.label} maxLength={180} onChange={(event)=>editQuestion(question.id,{label:event.target.value})}/></label>
          <div className="rml-grid">
            <label>Answer format<select value={question.type} onChange={(event)=>{
              const type=event.target.value as BookingQuestion['type'];
              const options=type==='select'||type==='checkboxes'?question.options??['First choice','Second choice']:undefined;
              editQuestion(question.id,{type,options});
            }}>{bookingQuestionTypes.map((type)=><option value={type} key={type}>{questionTypeLabel[type]}</option>)}</select></label>
            <label className="rml-inline"><input type="checkbox" checked={question.required} onChange={(event)=>editQuestion(question.id,{required:event.target.checked})}/> Required answer</label>
          </div>
          {(question.type==='select'||question.type==='checkboxes')&&<div className="rml-stack">
            {(question.options??[]).map((option,choice,options)=><div className="rml-actions" key={choice}>
              <label>Choice {choice+1}<input value={option} maxLength={75}
                onChange={(event)=>editQuestion(question.id,{options:options.map((value,i)=>i===choice?event.target.value:value)})}/></label>
              <button type="button" className="rml-danger" aria-label={'Remove choice '+(choice+1)} disabled={options.length<=2}
                onClick={()=>editQuestion(question.id,{options:options.filter((_,i)=>i!==choice)})}>Remove</button>
            </div>)}
            <div><button type="button" disabled={(question.options?.length??0)>=12}
              onClick={()=>editQuestion(question.id,{options:[...question.options??[],'New choice']})}>Add choice</button></div>
          </div>}
          <div className="rml-actions">
            <button type="button" disabled={index===0} onClick={()=>{const questions=[...page.questions];[questions[index-1],questions[index]]=[questions[index],questions[index-1]];edit({questions});}}>Move up</button>
            <button type="button" disabled={index===page.questions.length-1} onClick={()=>{const questions=[...page.questions];[questions[index+1],questions[index]]=[questions[index],questions[index+1]];edit({questions});}}>Move down</button>
            <button type="button" className="rml-danger" onClick={()=>edit({questions:page.questions.filter((_,i)=>i!==index)})}>Remove question</button>
          </div>
        </div>)}
        <div><button type="button" disabled={page.questions.length>=8} onClick={()=>edit({questions:[...page.questions,{id:'question-'+crypto.randomUUID(),label:'New consultation question',type:'text',required:false}]})}>Add question</button></div>
      </div>
      <div className="rml-stack">
        <h3>Platform choices</h3>
        {page.channels.map((channel,index)=><div className="rml-actions" key={index}>
          <label>Option {index+1}<input value={channel} maxLength={120} onChange={(event)=>edit({channels:page.channels.map((item,i)=>index===i?event.target.value:item)})}/></label>
          <button type="button" className="rml-danger" disabled={page.channels.length<=1} onClick={()=>edit({channels:page.channels.filter((_,i)=>index!==i)})}>Remove</button>
        </div>)}
        <div><button type="button" disabled={page.channels.length>=12} onClick={()=>edit({channels:[...page.channels,'New option']})}>Add option</button></div>
      </div>
      <label className="rml-inline"><input type="checkbox" checked={schedule.enabled} onChange={(event)=>editSchedule({enabled:event.target.checked})}/> Accept 30-minute consultation bookings</label>
      {schedule.enabled&&<>
        <p className="rml-muted">{bookingTimeZoneLabel}. Times are offered for the next 14 days.</p>
        <fieldset className="rml-permissions"><legend>Available days</legend>
          <div className="rml-actions">{week.map((name,index)=><label className="rml-inline" key={name}>
            <input type="checkbox" checked={schedule.days.includes(index)} onChange={(event)=>editSchedule({
              days:event.target.checked?[...schedule.days,index].sort((a,b)=>a-b):schedule.days.filter((day)=>day!==index),
            })}/>{name}
          </label>)}</div>
        </fieldset>
        <div className="rml-grid">
          <label>Start hour<select value={schedule.startHour} onChange={(event)=>editSchedule({startHour:Number(event.target.value)})}>
            {Array.from({length:24},(_,index)=><option key={index} value={index}>{String(index).padStart(2,'0')}:00</option>)}
          </select></label>
          <label>End hour<select value={schedule.endHour} onChange={(event)=>editSchedule({endHour:Number(event.target.value)})}>
            {Array.from({length:24},(_,index)=><option key={index} value={index+1}>{String(index+1).padStart(2,'0')}:00</option>)}
          </select></label>
        </div>
      </>}
    </section>}
  </div>;
}
