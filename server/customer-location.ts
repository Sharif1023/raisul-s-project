import type { Request } from 'express';
import { join } from 'node:path';
import { open,type AsnResponse,type CityResponse,type IspResponse,type Reader,type Response as MmdbResponse } from 'maxmind';
import type { PoolConnection } from 'mysql2/promise';
import { z } from 'zod';
import { freshGpsLocation,type ApproximateLocation,type CustomerLocation,type GpsLocation } from '../lib/location';
import { execute,jsonFromDb,rows } from './db';
import { clientIp,isLoopbackAddress,normalizeIp } from './client-address';

export { clientIp as clientLocationIp } from './client-address';

const readers=new Map<string,{expires:number;reader:Promise<Reader<MmdbResponse>|null>}>();
const countryFile=join(process.cwd(),'server','data','dbip-country-lite.mmdb');
function localDatabase<T extends MmdbResponse>(file:string|undefined):Promise<Reader<T>|null> {
  if(!file)return Promise.resolve(null);
  const existing=readers.get(file);
  if(existing&&existing.expires>Date.now())return existing.reader as Promise<Reader<T>|null>;
  const entry={expires:Date.now()+15*60*1000,reader:open<T>(file).catch(()=>{
    // An unavailable or damaged optional data file must not interrupt a submission or login.
    return null;
  })};
  readers.set(file,entry);
  return entry.reader;
}

const locationText=(value:string|undefined)=>value?.trim().slice(0,180)||null;
const boundedCoordinate=(value:number|undefined,max:number)=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=max?value:null;

export function formatApproximateLocation(city:CityResponse|null,network:IspResponse|AsnResponse|null):ApproximateLocation|null {
  if(!city&&!network)return null;
  const isp=network&&'isp'in network?network.isp:undefined;
  const organization=network&&'organization'in network?network.organization:undefined;
  return {
    country:locationText(city?.country?.names?.en),
    countryCode:locationText(city?.country?.iso_code),
    region:locationText(city?.subdivisions?.at(-1)?.names?.en),
    city:locationText(city?.city?.names?.en),
    postalCode:locationText(city?.postal?.code),
    isp:locationText(isp),
    organization:locationText(organization||network?.autonomous_system_organization),
    timeZone:locationText(city?.location?.time_zone),
    latitude:boundedCoordinate(city?.location?.latitude,90),
    longitude:boundedCoordinate(city?.location?.longitude,180),
    accuracyRadiusKm:boundedCoordinate(city?.location?.accuracy_radius,40000),
  };
}

export async function lookupApproximateLocation(ip:string|null):Promise<ApproximateLocation|null> {
  const normalized=ip?normalizeIp(ip):null;
  if(!normalized||isLoopbackAddress(normalized))return null;
  const [city,network]=await Promise.all([
    ipGeography(normalized),
    localDatabase<IspResponse|AsnResponse>(process.env.SECURITY_GEO_NETWORK_DB),
  ]);
  try{return formatApproximateLocation(city,network?.get(normalized)??null);}
  catch{return null;}
}

async function ipGeography(ip:string):Promise<CityResponse|null> {
  const lookup=async (file:string|undefined)=>{
    try { return (await localDatabase<CityResponse>(file))?.get(ip)??null; }
    catch { return null; }
  };
  const city=await lookup(process.env.SECURITY_GEO_CITY_DB);
  if(city?.country?.iso_code)return city;
  const country=(await lookup(countryFile))?.country;
  return country?{...city,country}:city;
}

export async function submissionLocation(req:Request,gps?:GpsLocation) {
  const resolved=clientIp(req);
  // The loopback proxy address is infrastructure, not the customer's real IP.
  const ip=resolved&&!isLoopbackAddress(resolved)?resolved:null;
  return {ip,approximate:await lookupApproximateLocation(ip),gps:freshGpsLocation(gps)};
}

export async function visitCountry(req:Request) {
  const ip=clientIp(req);
  if(!ip||isLoopbackAddress(ip))return null;
  try {
    const code=(await ipGeography(ip))?.country?.iso_code;
    return code&&/^[A-Z]{2}$/.test(code)?code:null;
  } catch { return null; }
}

export async function saveCustomerLocation(enquiryId:string,source:CustomerLocation['source'],location:Awaited<ReturnType<typeof submissionLocation>>,db:PoolConnection) {
  if(!location.ip&&!location.gps)return;
  await execute('INSERT INTO customer_locations (enquiry_id,source,ip_address,ip_location,gps_location,collected_at) VALUES (?,?,?,?,?,UTC_TIMESTAMP())',[
    enquiryId,source,location.ip,location.approximate?JSON.stringify(location.approximate):null,
    location.gps?JSON.stringify(location.gps):null,
  ],db);
}

const filterSchema=z.object({
  page:z.coerce.number().int().min(1).max(5000).default(1),
  q:z.string().trim().max(100).default(''),
  kind:z.enum(['all','ip','gps']).default('all'),
});
type LocationRow={
  enquiry_id:string;name:string;source:CustomerLocation['source'];ip_address:string|null;
  ip_location:ApproximateLocation|string|null;gps_location:GpsLocation|string|null;collected_at:Date;
};
export async function customerLocationListing(query:unknown) {
  const {page,q,kind}=filterSchema.parse(query);
  const where:string[]=[];
  const params:(string|number)[]=[];
  if(kind==='ip')where.push('l.ip_address IS NOT NULL');
  if(kind==='gps')where.push('l.gps_location IS NOT NULL');
  if(q){
    const pattern='%'+q.replace(/[!%_]/g,'!$&')+'%';
    where.push("(e.name LIKE ? ESCAPE '!' OR l.enquiry_id LIKE ? ESCAPE '!' OR l.ip_address LIKE ? ESCAPE '!' OR JSON_UNQUOTE(JSON_EXTRACT(l.ip_location,'$.city')) LIKE ? ESCAPE '!' OR JSON_UNQUOTE(JSON_EXTRACT(l.ip_location,'$.country')) LIKE ? ESCAPE '!')");
    params.push(pattern,pattern,pattern,pattern,pattern);
  }
  const records=await rows<LocationRow>(
    'SELECT l.enquiry_id,e.name,l.source,l.ip_address,l.ip_location,l.gps_location,l.collected_at FROM customer_locations l JOIN enquiries e ON l.enquiry_id=e.id'+
    (where.length?' WHERE '+where.join(' AND '):'')+' ORDER BY l.collected_at DESC,l.enquiry_id DESC LIMIT 21 OFFSET ?',
    [...params,(page-1)*20],
  );
  const items:CustomerLocation[]=records.slice(0,20).map((row)=>({
    enquiryId:row.enquiry_id,name:row.name,source:row.source,ip:row.ip_address,
    approximate:jsonFromDb(row.ip_location),gps:jsonFromDb(row.gps_location),
    collectedAt:row.collected_at.toISOString(),
  }));
  return {items,more:records.length>20,cityDatabase:!!process.env.SECURITY_GEO_CITY_DB,networkDatabase:!!process.env.SECURITY_GEO_NETWORK_DB};
}

export async function pruneCustomerLocations(){
  const configured=Number(process.env.CUSTOMER_LOCATION_RETENTION_DAYS??90);
  const days=Number.isInteger(configured)&&configured>=1&&configured<=365?configured:90;
  await execute('DELETE FROM customer_locations WHERE collected_at < TIMESTAMPADD(DAY, ?, UTC_TIMESTAMP())',[-days]);
}
