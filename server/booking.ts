import type { ContactPage } from '../lib/contact';

export function consultationSlots(schedule:ContactPage['schedule'], now=Date.now()) {
  if (!schedule.enabled) return [];
  const hour=60*60*1000;
  const day=24*hour;
  // The consultation schedule uses Bangladesh civil time (UTC+6).
  const midnight=Math.floor((now+6*hour)/day)*day-6*hour;
  const slots:string[]=[];
  for (let i=0;i<14;i++) {
    const date=midnight+i*day;
    const weekday=new Date(date+6*hour).getUTCDay();
    if (!schedule.days.includes(weekday)) continue;
    for (let time=schedule.startHour;time<schedule.endHour;time+=.5) {
      const start=date+time*hour;
      if (start>=now+hour) slots.push(new Date(start).toISOString());
    }
  }
  return slots;
}

export const mysqlSlot = (slot:string|null)=>slot?new Date(slot).toISOString().slice(0,19).replace('T',' '):null;
