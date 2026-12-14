import { cache } from 'react';
import { functionRuntime,siteOrigin } from './deployment';
import { adminSessionCookieName } from './admin-entry';
import { can,draftPermissions } from './permissions';
import { initialSite, withSiteDefaults, type Site } from './site';

export const apiOrigin = () => process.env.INTERNAL_API_URL || `http://127.0.0.1:${process.env.API_PORT || '4000'}`;
export { siteOrigin };

export const publicSite = cache(async (): Promise<Site> => {
  try {
    if (functionRuntime) return await (await import('../server/site-state')).published();
    const response = await fetch(`${apiOrigin()}/api/site`, {
      cache:'no-store',
      signal: AbortSignal.timeout(2500),
    });
    if (response.ok) return withSiteDefaults((await response.json()).site as Site);
  } catch {
    // Keep the portfolio readable while the management API is restarting.
  }
  return { ...initialSite, consultation: { ...initialSite.consultation, online: false } };
});

export async function draftSite(cookieJar:{toString():string;get(name:string):{value:string}|undefined}):Promise<{status:number;site?:Site}> {
  try {
    if (functionRuntime) {
      const { sessionUser }=await import('../server/security');
      const token=cookieJar.get(adminSessionCookieName(siteOrigin().startsWith('https:')))?.value;
      const user=await sessionUser(token);
      if (!user) return {status:401};
      if (!can(user,...draftPermissions)) return {status:403};
      const [stateModule,db]=await Promise.all([import('../server/site-state'),import('../server/db')]);
      return {status:200,site:withSiteDefaults(db.jsonFromDb((await stateModule.readState()).draft))};
    }
    const response=await fetch(apiOrigin()+'/api/admin/content',{
      headers:{cookie:cookieJar.toString()},cache:'no-store',signal:AbortSignal.timeout(5000),
    });
    if (!response.ok) return {status:response.status};
    return {status:200,site:withSiteDefaults((await response.json()).site)};
  } catch { return {status:503}; }
}
