import { z } from 'zod';

export const gpsLocationSchema=z.object({
  consent:z.literal(true),
  latitude:z.number().min(-90).max(90),
  longitude:z.number().min(-180).max(180),
  accuracy:z.number().min(0).max(10000000),
  timestamp:z.iso.datetime(),
});
export type GpsLocation=z.infer<typeof gpsLocationSchema>;

export type ApproximateLocation={
  country:string|null;countryCode:string|null;region:string|null;city:string|null;
  postalCode:string|null;isp:string|null;organization:string|null;timeZone:string|null;
  latitude:number|null;longitude:number|null;accuracyRadiusKm:number|null;
};

export type CustomerLocation={
  enquiryId:string;name:string;source:'enquiry'|'consultation';ip:string|null;
  approximate:ApproximateLocation|null;gps:GpsLocation|null;collectedAt:string;
};

export function freshGpsLocation(value:unknown,now=Date.now()):GpsLocation|undefined {
  const parsed=gpsLocationSchema.safeParse(value);
  if(!parsed.success)return undefined;
  const timestamp=Date.parse(parsed.data.timestamp);
  if(timestamp<now-24*60*60*1000||timestamp>now+5*60*1000)return undefined;
  return parsed.data;
}

export function mapsLocationUrl(latitude:number|null,longitude:number|null):string|null {
  if(latitude===null||longitude===null||!Number.isFinite(latitude)||!Number.isFinite(longitude)||
    Math.abs(latitude)>90||Math.abs(longitude)>180)return null;
  return 'https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:`${latitude},${longitude}`}).toString();
}
