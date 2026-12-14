import { withPublicContactEmail,withSiteDefaults,type Site } from '../lib/site';
import { rows,jsonFromDb } from './db';
import { HttpError } from './http-error';

type State = { draft:Site|string; published:Site|string; version:number; published_at:Date|null };
export const readState = async () => {
  const [state] = await rows<State>('SELECT draft, published, version, published_at FROM site_state WHERE id = 1');
  if (!state) throw new HttpError(503, 'Migrate the database before starting the site.');
  return state;
};
let publishedCache: { expiry: number; site: Site } | undefined;
let pendingPublication: {generation:number; load:Promise<Site>}|undefined;
let publicationGeneration=0;
export async function published() {
  if (publishedCache && publishedCache.expiry > Date.now()) return publishedCache.site;
  const generation=publicationGeneration;
  if(pendingPublication?.generation===generation)return pendingPublication.load;
  const load=(async()=>{
    const [state]=await rows<Pick<State,'published'>&{gmail_address:string|null}>(`SELECT s.published,
      CASE WHEN e.gmail_app_password IS NOT NULL THEN e.recipient END AS gmail_address
      FROM site_state s LEFT JOIN enquiry_email_settings e ON e.id=1 WHERE s.id=1`);
    if (!state) throw new HttpError(503, 'Migrate the database before starting the site.');
    const site=withPublicContactEmail(withSiteDefaults(jsonFromDb<Site>(state.published)),state.gmail_address);
    if (generation===publicationGeneration) publishedCache={expiry:Date.now()+3000,site};
    return site;
  })();
  pendingPublication={generation,load};
  try{return await load;}finally{if(pendingPublication?.load===load)pendingPublication=undefined;}
}

export function invalidatePublished() {
  publicationGeneration++;
  publishedCache=undefined;
}
