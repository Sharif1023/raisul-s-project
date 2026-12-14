import { functionRuntime } from './lib/deployment';
import { NextResponse, type NextRequest } from 'next/server';
import { adminEntrySchema, defaultAdminEntry, reservedEntryPaths, resolveAdminEntry } from './lib/admin-entry';

export async function proxy(request:NextRequest) {
  const entry=request.nextUrl.pathname.slice(1).replace(/\/$/,'');
  if (reservedEntryPaths.has(entry)||!adminEntrySchema.safeParse(entry).success) return NextResponse.next();
  const match=await adminEntryStatus(entry);
  if (match===204) {
    if (entry===defaultAdminEntry) return NextResponse.next();
    const destination=request.nextUrl.clone();
    destination.pathname='/'+defaultAdminEntry;
    return NextResponse.rewrite(destination, { headers:{'Cache-Control':'private, no-store'} });
  }
  if (entry===defaultAdminEntry) {
    const unavailable=match>=500;
    return new NextResponse(unavailable?'Administration is temporarily unavailable.':'Page not found.',{
      status:unavailable?503:404,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex'},
    });
  }
  return NextResponse.next();
}

async function adminEntryStatus(entry:string) {
  try {
    if (functionRuntime) {
      const {rows}=await import('./server/db');
      const [setting]=await rows<{login_slug:string}>('SELECT login_slug FROM admin_settings WHERE id=1');
      return entry===resolveAdminEntry(setting?.login_slug)?204:404;
    }
    const api=process.env.INTERNAL_API_URL||`http://127.0.0.1:${process.env.API_PORT||'4000'}`;
    return (await fetch(api+'/internal/admin-entry/'+entry,{
      cache:'no-store',signal:AbortSignal.timeout(2000),
    })).status;
  } catch { return 503; }
}

export const config = { matcher:'/:entry([a-z0-9-]+)' };
