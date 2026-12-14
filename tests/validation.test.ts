import test from 'node:test';
import assert from 'node:assert/strict';
import { eventSchema, fields, initialSite, leadSchema, palettesFor, safeLink, siteSchema, trackingSchema, withPublicContactEmail } from '../lib/site';
import { csvCell } from '../server/app';
import { passwordHash, verifyPassword } from '../server/password';
import { adminEntrySchema, defaultAdminEntry, resolveAdminEntry } from '../lib/admin-entry';
import { effectivePermissions } from '../lib/permissions';
import { consultationSlots } from '../server/booking';

test('the migrated site has valid editable defaults', () => {
  assert.ok(siteSchema.safeParse(initialSite).success);
  assert.ok(Object.keys(fields).length >= 350);
  assert.ok(safeLink('/assets/images/logo.png'));
  assert.ok(safeLink('mailto:info@raisulsmarketinglab.com'));
  const duplicate = { ...initialSite, layout:[...initialSite.layout.slice(1),initialSite.layout[1]] };
  assert.equal(siteSchema.safeParse(duplicate).success,false);
});
test('invalid links, unknown fields and tracking IDs are rejected', () => {
  for (const bad of ['javascript:alert(1)','//example.com','/\\example.com','https://user:secret@example.com','https:\n//example.com']) assert.equal(safeLink(bad),false,bad);
  assert.equal(siteSchema.safeParse({...initialSite,fields:{missing:'unexpected'}}).success,false);
  assert.equal(trackingSchema.safeParse({...initialSite.tracking,pixel:'<script>'}).success,false);
  assert.equal(eventSchema.safeParse({event:'lead_submit',campaign:'example@example.com'}).success,false);
});
test('the connected mailbox updates public form, Contact and footer email links without editing saved content',()=>{
  const action=Object.keys(fields).find((key)=>fields[key].group==='contact'&&key.endsWith('.action'))!;
  const saved={...initialSite,fields:{[action]:'mailto:old@example.test','shared.whatsapp':'https://wa.me/123'}};
  const emailFields=Object.keys(fields).filter((key)=>fields[key].value.startsWith('mailto:'));
  assert.equal(emailFields.length,4);
  assert.equal(withPublicContactEmail(saved,null),saved);
  assert.equal(withPublicContactEmail(saved,'admin@gmail.com?subject=extra'),saved);
  const publicSite=withPublicContactEmail(saved,'admin@gmail.com');
  for (const field of emailFields) assert.equal(publicSite.fields[field],'mailto:admin@gmail.com');
  assert.equal(publicSite.fields['shared.whatsapp'],saved.fields['shared.whatsapp']);
  assert.equal(saved.fields[action],'mailto:old@example.test');
});
test('palette edits affect only the requested theme and mode', () => {
  const updated=palettesFor({...initialSite.appearance,colors:{'cobalt.light.brand':'#112233'}});
  assert.equal(updated.cobalt.modes.light.colors.brand,'#112233');
  assert.equal(updated.cobalt.modes.light.values['--brand-rgb'],'17 34 51');
  assert.notEqual(updated.cobalt.modes.dark.colors.brand,'#112233');
});
test('the public enquiry accepts proper URLs and enforces a unique request ID', () => {
  const valid={id:'7a1824d9-69e0-4815-bf91-d7cdea43a45c',name:'Test Lead',email:'test@example.com',website:'https://example.com',service:'Google Ads'};
  assert.ok(leadSchema.safeParse(valid).success);
  assert.equal(leadSchema.safeParse({...valid,website:'javascript:alert(1)'}).success,false);
  assert.equal(leadSchema.safeParse({...valid,id:'unspecified'}).success,false);
});
test('password hashing and verification preserve password boundaries', async () => {
  const password='Example test password 1234';
  const hash=await passwordHash(password);
  assert.notEqual(hash,await passwordHash(password));
  assert.equal(await verifyPassword(password,hash),true);
  assert.equal(await verifyPassword(password+'!',hash),false);
});
test('CSV cells escape quotes and spreadsheet formulas', () => {
  assert.equal(csvCell(' =SUM(2,2)'), '"\' =SUM(2,2)"');
  assert.equal(csvCell('a"b'), '"a""b"');
});

test('older drafts keep their settings and get defaults for new features', () => {
  const { contactPage, ...legacy }=initialSite;
  const { design, ...appearance }=legacy.appearance;
  const upgraded=siteSchema.parse({...legacy,appearance:{...appearance,theme:'forest'}});
  assert.equal(upgraded.appearance.design,'original');
  assert.equal(upgraded.appearance.theme,'forest');
  assert.deepEqual(upgraded.contactPage,contactPage);
  assert.equal(design,'original');
});

test('team access uses role defaults, explicit overrides and enquiry prerequisites', () => {
  assert.ok(effectivePermissions('editor').includes('content'));
  assert.ok(!effectivePermissions('editor').includes('publish'));
  assert.deepEqual(effectivePermissions('editor',[]),[]);
  assert.deepEqual(effectivePermissions('analyst',['enquiryDelete']),['enquiries','enquiryDelete']);
  assert.ok(effectivePermissions('admin',[]).includes('publish'));
});

test('custom admin entry rejects addresses already used by the site', () => {
  assert.equal(adminEntrySchema.parse(' /Team-Console '),'team-console');
  for (const entry of ['about','contact','google-ads','admin/canvas','../login','//example.com','<img>']) {
    assert.equal(adminEntrySchema.safeParse(entry).success,false);
  }
});

test('legacy or invalid saved admin entries fall back to the default login address', () => {
  assert.equal(resolveAdminEntry('review-console'), 'review-console');
  assert.equal(resolveAdminEntry(' /Team-Console '), 'team-console');
  assert.equal(resolveAdminEntry(defaultAdminEntry), defaultAdminEntry);
  for (const entry of ['about', 'contact', 'google-ads', '../login', 'admin/canvas', '', null, undefined, {}]) {
    assert.equal(resolveAdminEntry(entry), defaultAdminEntry);
  }
});

test('consultation times use working days, half-hour starts and one hour notice', () => {
  const now=Date.parse('2026-12-10T03:10:00.000Z');
  const schedule={enabled:true,days:[4],startHour:10,endHour:12};
  const slots=consultationSlots(schedule,now);
  assert.equal(slots[0],'2026-12-10T04:30:00.000Z');
  assert.equal(slots[3],'2026-12-17T04:00:00.000Z');
  assert.equal(slots.length,7);
  assert.deepEqual(consultationSlots({...schedule,enabled:false},now),[]);
});
