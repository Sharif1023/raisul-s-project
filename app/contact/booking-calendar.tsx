import { useId } from 'react';
import { groupBookingSlots } from '../../lib/contact';

type BookingDay=ReturnType<typeof groupBookingSlots>[number];
const shortDays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const monthLabel=new Intl.DateTimeFormat('en',{month:'long',year:'numeric',timeZone:'UTC'});

export function BookingCalendar({days,selected,onSelect}:{days:BookingDay[];selected:string;onSelect:(key:string)=>void}) {
  const headingId=useId();
  const months=[...new Set(days.map(({key})=>key.slice(0,7)))];
  const month=selected.slice(0,7)||months[0];
  const index=months.indexOf(month);
  const first=new Date(month+'-01T00:00:00Z');
  const year=first.getUTCFullYear();
  const number=first.getUTCMonth();
  const offset=(first.getUTCDay()+6)%7;
  const count=new Date(Date.UTC(year,number+1,0)).getUTCDate();
  const daysInMonth=new Map(days.filter(({key})=>key.startsWith(month)).map((day)=>[day.key,day]));
  const cells=Math.ceil((offset+count)/7)*7;
  function goToMonth(target:string) {
    const firstAvailable=days.find(({key})=>key.startsWith(target));
    if (firstAvailable) onSelect(firstAvailable.key);
  }
  return <section className="rml-booking-calendar" aria-labelledby={headingId}>
    <div className="rml-calendar-heading">
      <button type="button" aria-label="Previous month" disabled={index<=0} onClick={()=>goToMonth(months[index-1])}>‹</button>
      <h3 id={headingId} aria-live="polite">{monthLabel.format(first)}</h3>
      <button type="button" aria-label="Next month" disabled={index>=months.length-1} onClick={()=>goToMonth(months[index+1])}>›</button>
    </div>
    <div className="rml-calendar-grid">
      {shortDays.map((name)=><span className="rml-calendar-weekday" key={name} aria-hidden="true">{name}</span>)}
      {Array.from({length:cells},(_,cell)=>{
        const date=cell-offset+1;
        if (date<1||date>count) return <span key={cell} aria-hidden="true"/>;
        const key=month+'-'+String(date).padStart(2,'0');
        const available=daysInMonth.get(key);
        return available?<button type="button" key={cell} aria-label={available.label} aria-pressed={selected===key}
          onClick={()=>onSelect(key)}>{date}</button>:<span className="rml-calendar-unavailable" key={cell} aria-hidden="true">{date}</span>;
      })}
    </div>
  </section>;
}
