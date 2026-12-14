import type { NextApiRequest,NextApiResponse } from 'next';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { functionRuntime } from '../../lib/deployment';
import { apiOrigin } from '../../lib/server-api';

export const config = { api:{bodyParser:false,responseLimit:false,externalResolver:true} };

async function forward(req:NextApiRequest,res:NextApiResponse) {
  const source=new URL(req.url||'/', 'http://localhost');
  if (!/^\/api\/[a-z0-9/.-]+$/i.test(source.pathname)) { res.status(404).end();return; }
  const headers=new Headers();
  for (const key of ['cookie','content-type','content-length','origin','sec-fetch-site','if-none-match','if-range','range']) {
    const value=req.headers[key];
    if (typeof value==='string') headers.set(key,value);
  }
  if (source.pathname==='/api/webhooks/resend') for (const key of ['svix-id','svix-timestamp','svix-signature']) {
    const value=req.headers[key];
    if (typeof value==='string') headers.set(key,value);
  }
  if (req.headers['user-agent']) headers.set('user-agent',req.headers['user-agent'].slice(0,512));
  const clientHeader=process.env.TRUSTED_CLIENT_IP_HEADER?.toLowerCase();
  const clientIp=clientHeader?req.headers[clientHeader]:null;
  if (typeof clientIp==='string') {
    const value=clientIp.split(',').at(-1)?.trim();
    if (value) headers.set('x-forwarded-for',value);
  }
  const method=req.method||'GET';
  const body=['GET','HEAD'].includes(method)?undefined:req;
  try {
    const result=await fetch(apiOrigin()+source.pathname+source.search,{
      method,headers,body,...(body?{duplex:'half'}:{}),redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(30000),
    } as unknown as RequestInit);
    for (const [key,value] of result.headers) {
      if (['connection','transfer-encoding','content-encoding','content-length','keep-alive','set-cookie'].includes(key)) continue;
      res.setHeader(key,value);
    }
    const cookies=result.headers.getSetCookie();
    if (cookies.length) res.setHeader('set-cookie',cookies);
    const length=result.headers.get('content-length');
    if (length&&(method==='HEAD'||result.status===206)) res.setHeader('content-length',length);
    res.status(result.status);
    if (result.body) await pipeline(Readable.fromWeb(result.body as Parameters<typeof Readable.fromWeb>[0]),res);
    else res.end();
  } catch {
    if (!res.headersSent && !res.destroyed) res.status(503).json({error:'The site API is temporarily unavailable.'});
    else if (!res.destroyed) res.destroy();
  }
}
export default async function handler(req:NextApiRequest,res:NextApiResponse) {
  if (!functionRuntime) return forward(req,res);
  return (await import('../../server/function-handler')).handleFunctionRequest(req,res);
}
