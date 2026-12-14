import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingZone, bookingZoneLabel, bookingZoneOffset, popularBookingTimeZoneIds, searchBookingTimeZones } from '../lib/booking-time-zones';
import { bookingAnswersSchema, bookingDayKey, bookingQuestionsSchema, bookingTimeZone, bookingWebsite, contactPageSchema, formatBookingTime, groupBookingSlots, initialBookingQuestions, initialContactPage, snapshotBookingAnswers, validBookingPhone, visitorTimeZoneSchema } from '../lib/contact';

test('visitor-local dates group canonical slots correctly across midnight and year boundaries', () => {
  const slots=['2026-12-10T23:30:00.000Z','2026-12-11T00:30:00.000Z'];
  assert.deepEqual(groupBookingSlots(slots,'UTC').map((day)=>day.key),['2026-12-10','2026-12-11']);
  const bangladesh=groupBookingSlots(slots,bookingTimeZone);
  const america=groupBookingSlots(slots,'America/Los_Angeles');
  assert.deepEqual(bangladesh.map((day)=>day.key),['2026-12-11']);
  assert.deepEqual(america.map((day)=>day.key),['2026-12-10']);
  assert.deepEqual(bangladesh[0].slots,slots);
  assert.deepEqual(america[0].slots,slots);
  assert.equal(bookingDayKey('2026-12-31T20:30:00.000Z',bookingTimeZone),'2027-01-01');
  assert.equal(bookingDayKey('2026-12-31T20:30:00.000Z','America/New_York'),'2026-12-31');
});

test('DST labels distinguish repeated local times and skip nonexistent local hours', () => {
  const repeated=['2026-11-01T05:30:00.000Z','2026-11-01T06:30:00.000Z'];
  const labels=repeated.map((slot)=>formatBookingTime(slot,'America/New_York'));
  assert.ok(labels.every((label)=>/1:30/.test(label)));
  assert.notEqual(labels[0],labels[1]);
  assert.equal(groupBookingSlots(repeated,'America/New_York').length,1);
  assert.match(formatBookingTime('2026-03-08T06:30:00.000Z','America/New_York'),/1:30/);
  assert.match(formatBookingTime('2026-03-08T07:30:00.000Z','America/New_York'),/3:30/);
});

test('time zones accept real IANA zones and reject invalid names or raw offsets', () => {
  assert.equal(visitorTimeZoneSchema.parse(undefined),bookingTimeZone);
  for(const zone of ['UTC','Asia/Dhaka','America/New_York','Pacific/Kiritimati','Europe/London'])assert.equal(visitorTimeZoneSchema.parse(zone),zone);
  for(const zone of ['Mars/City','Factory','+06:00','GMT+06:00','','https://example.com'])assert.equal(visitorTimeZoneSchema.safeParse(zone).success,false);
});

test('time zone search finds country prefixes, aliases, Bengali names and country and city pairs',()=>{
  assert.equal(bookingZoneLabel(bookingZone('Asia/Dhaka')),'Dhaka, Bangladesh');
  assert.equal(searchBookingTimeZones('bangl','UTC')[0]?.id,'Asia/Dhaka');
  assert.equal(searchBookingTimeZones('বাংলা','UTC')[0]?.id,'Asia/Dhaka');
  assert.equal(searchBookingTimeZones('UK london','Asia/Dhaka')[0]?.id,'Europe/London');
  assert.equal(searchBookingTimeZones('United States Chicago','UTC')[0]?.id,'America/Chicago');
  assert.equal(searchBookingTimeZones('uae','UTC')[0]?.id,'Asia/Dubai');
  assert.deepEqual(searchBookingTimeZones('No such place exists','Asia/Dhaka'),[]);
});

test('browsing offers the requested popular locations before all runtime-supported IANA IDs', () => {
  const options=searchBookingTimeZones('', 'America/Adak');
  assert.deepEqual(options.slice(0, popularBookingTimeZoneIds.length).map(({id})=>id), popularBookingTimeZoneIds);
  assert.ok(options.length > 550);
  assert.ok(!searchBookingTimeZones('', 'Factory').some(({id})=>id==='Factory'));
  assert.equal(new Set(options.map(({id})=>id)).size, options.length);
  for (const id of Intl.supportedValuesOf('timeZone')) assert.ok(options.some((zone)=>zone.id===id), id);
  for (const id of ['Etc/GMT+12', 'America/Montreal', 'Asia/Calcutta', 'Pacific/Kiritimati']) {
    assert.equal(searchBookingTimeZones(id, 'UTC')[0]?.id,id);
    assert.equal(visitorTimeZoneSchema.parse(id),id);
  }
  assert.equal(bookingZoneLabel(bookingZone('Asia/Kolkata')), 'Mumbai, India');
  assert.equal(searchBookingTimeZones('Mumbai, India','UTC')[0]?.id,'Asia/Kolkata');
  assert.equal(searchBookingTimeZones('New York','UTC')[0]?.id,'America/New_York');
  assert.equal(searchBookingTimeZones('Singapore','UTC')[0]?.id,'Asia/Singapore');
  assert.equal(searchBookingTimeZones('London','UTC')[0]?.id,'Europe/London');
  assert.ok(searchBookingTimeZones('South America','UTC').some(({id})=>id==='America/Santiago'));
  assert.ok(searchBookingTimeZones('Europe','UTC').some(({id})=>id==='Europe/Paris'));
});

test('UTC offset lookup uses the chosen date and recognizes half-hour and quarter-hour zones', () => {
  const winter=new Date('2026-01-10T12:00:00Z');
  const summer=new Date('2026-07-10T12:00:00Z');
  assert.equal(bookingZoneOffset('UTC',winter),'UTC+00:00');
  assert.equal(bookingZoneOffset('Asia/Dhaka',winter),'UTC+06:00');
  assert.equal(bookingZoneOffset('America/New_York',winter),'UTC-05:00');
  assert.equal(bookingZoneOffset('America/New_York',summer),'UTC-04:00');
  assert.equal(bookingZoneOffset('Asia/Kolkata',summer),'UTC+05:30');
  assert.equal(bookingZoneOffset('Asia/Kathmandu',summer),'UTC+05:45');
  assert.equal(bookingZoneOffset('Etc/GMT+12',summer),'UTC-12:00');
  assert.equal(searchBookingTimeZones('UTC+06:00','UTC',summer)[0]?.id,'Asia/Dhaka');
  assert.ok(searchBookingTimeZones('GMT+0545','UTC',summer).some(({id})=>id==='Asia/Kathmandu'));
  assert.ok(searchBookingTimeZones('Europe UTC+01:00','UTC',summer).some(({id})=>id==='Europe/London'));
  assert.ok(searchBookingTimeZones('UTC−04:00','UTC',summer).some(({id})=>id==='America/New_York'));
  assert.ok(!searchBookingTimeZones('UTC-04:00','UTC',winter).some(({id})=>id==='America/New_York'));
});

test('older Contact settings gain questions without losing their content or schedule', () => {
  const {bookingDetails:_bookingDetails,questions:_questions,sectionOrder:_sectionOrder,...legacy}=initialContactPage;
  const upgraded=contactPageSchema.parse({...legacy,title:'Saved contact heading'});
  assert.equal(upgraded.title,'Saved contact heading');
  assert.deepEqual(upgraded.schedule,legacy.schedule);
  assert.deepEqual(upgraded.questions,initialBookingQuestions);
  assert.ok(upgraded.sectionOrder.every((section)=>section.enabled));
});

test('booking answers enforce required/known questions and snapshot their historical labels', () => {
  assert.throws(()=>snapshotBookingAnswers(initialBookingQuestions,{}),/Please answer/);
  assert.throws(()=>snapshotBookingAnswers(initialBookingQuestions,{'business-goal':[]}),/Please answer/);
  assert.throws(()=>snapshotBookingAnswers(initialBookingQuestions,{'business-goal':'Growth',unknown:'Unexpected'}),/questions changed/);
  const details={'business-goal':['Leads','Sales'],'monthly-budget':'$1K–$5K','decision-maker':'Yes'};
  const answers=snapshotBookingAnswers(initialBookingQuestions,details);
  assert.equal(answers.length,3);
  assert.equal(answers[0].value,'Sales, Leads');
  assert.equal(answers[0].label,initialBookingQuestions[0].label);
  const changed=initialBookingQuestions.map((question)=>({...question,label:'Changed wording'}));
  assert.notEqual(snapshotBookingAnswers(changed,details)[0].label,answers[0].label);
  assert.throws(()=>snapshotBookingAnswers(initialBookingQuestions,{...details,'business-goal':['Unknown option']}),/available options/);
  assert.throws(()=>snapshotBookingAnswers(initialBookingQuestions,{...details,'monthly-budget':['$1K–$5K']}),/one answer/);
  assert.throws(()=>snapshotBookingAnswers(initialBookingQuestions,{...details,'decision-maker':'Unknown option'}),/available options/);
  assert.equal(bookingAnswersSchema.safeParse({'business-goal':'x'.repeat(1001)}).success,false);
  assert.equal(bookingQuestionsSchema.safeParse([initialBookingQuestions[0],initialBookingQuestions[0]]).success,false);
  assert.deepEqual(snapshotBookingAnswers([],{}),[]);
});

test('old customized questions keep their content and accept legacy free-text answers',()=>{
  const {bookingDetails:_bookingDetails,...legacy}=initialContactPage;
  const questions=[{id:'custom',label:'What do you sell?',type:'text' as const,required:true}];
  const page=contactPageSchema.parse({...legacy,questions});
  assert.deepEqual(page.questions,questions);
  assert.deepEqual(snapshotBookingAnswers(page.questions,{custom:'  Books  '}),[{id:'custom',label:'What do you sell?',value:'Books'}]);
  assert.equal(contactPageSchema.safeParse({...legacy,questions:'bad'}).success,false);
});

test('phone and optional website accept usable local and international contact information',()=>{
  assert.equal(validBookingPhone('+880 1829-850670'),true);
  assert.equal(validBookingPhone('01829850670'),true);
  assert.equal(validBookingPhone('123'),false);
  assert.equal(validBookingPhone('abc 123456789'),false);
  assert.equal(bookingWebsite(''),'');
  assert.equal(bookingWebsite('facebook.com/example'),'https://facebook.com/example');
  assert.throws(()=>bookingWebsite('javascript://example.com'),/valid website/);
  assert.match(formatBookingTime('2026-12-11T16:30:00.000Z','UTC',false),/16:30/);
});
