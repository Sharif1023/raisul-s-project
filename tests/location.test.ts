import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SiteView } from '../app/site-view';
import { freshGpsLocation,gpsLocationSchema,mapsLocationUrl } from '../lib/location';
import { initialSite } from '../lib/site';
import { formatApproximateLocation } from '../server/customer-location';

test('precise coordinates require explicit consent, valid bounds, accuracy and a recent timestamp',()=>{
  const now=Date.parse('2026-06-07T11:30:00Z');
  const sample={consent:true,latitude:0,longitude:0,accuracy:12,timestamp:'2026-06-07T11:28:00Z'};
  assert.deepEqual(freshGpsLocation(sample,now),sample);
  for(const invalid of [{consent:false},{consent:undefined},{latitude:91},{longitude:-181},{accuracy:-1},{timestamp:'invalid'}]) {
    assert.equal(gpsLocationSchema.safeParse({...sample,...invalid}).success,false);
  }
  for(const timestamp of ['2026-06-06T11:29:59Z','2026-06-07T11:35:01Z']) {
    assert.equal(freshGpsLocation({...sample,timestamp},now),undefined);
  }
});

test('offline GeoIP record mapping distinguishes coordinates, accuracy radius, ISP and ASN organization',()=>{
  const sample=formatApproximateLocation({
    country:{iso_code:'XX',geoname_id:1,names:{en:'Example Country'}},
    subdivisions:[{iso_code:'EX',geoname_id:2,names:{en:'Example Region'}}],
    city:{geoname_id:3,names:{en:'Example City'}},
    postal:{code:'TEST 123'},
    location:{latitude:0,longitude:54.5,accuracy_radius:80,time_zone:'UTC'},
  },{autonomous_system_number:64496,autonomous_system_organization:'Example network',organization:'Example Organization',isp:'Example ISP'});
  assert.deepEqual(sample,{country:'Example Country',countryCode:'XX',region:'Example Region',city:'Example City',
    postalCode:'TEST 123',latitude:0,longitude:54.5,accuracyRadiusKm:80,timeZone:'UTC',isp:'Example ISP',organization:'Example Organization'});
  assert.equal(formatApproximateLocation(null,null),null);
  assert.equal(formatApproximateLocation(null,{autonomous_system_number:64496,autonomous_system_organization:'Example ASN'})?.organization,'Example ASN');
  assert.equal(mapsLocationUrl(0,54.5),'https://www.google.com/maps/search/?api=1&query=0%2C54.5');
  assert.equal(mapsLocationUrl(null,54.5),null);
  assert.equal(mapsLocationUrl(91,54.5),null);
});

test('Home discloses approximate IP lookup without a browser location prompt',()=>{
  const view=(options:Partial<Parameters<typeof SiteView>[0]>={})=>renderToStaticMarkup(createElement(SiteView,{site:initialSite,...options}));
  const live=view();
  assert.doesNotMatch(live,/Share precise device location/);
  assert.match(live,/approximate location based on your internet connection/);
  assert.doesNotMatch(live,/name="rml_submission_location"/);
  assert.doesNotMatch(view({preview:true}),/Share precise device location/);
  assert.doesNotMatch(view({editing:true}),/Share precise device location/);
  assert.doesNotMatch(view({site:{...initialSite,consultation:{...initialSite.consultation,online:false}}}),/Share precise device location/);
});
