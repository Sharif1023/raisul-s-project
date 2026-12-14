import type { NextApiRequest,NextApiResponse } from 'next';
import { waitUntil } from '@vercel/functions';
import { drainFunctionEmail } from './function-tasks';
import { createApp } from './app';

const app=createApp();

export function handleFunctionRequest(req:NextApiRequest,res:NextApiResponse) {
  // The Pages API adds response helpers. Express must use its own implementations
  // to preserve MIME types, status handling and streaming behavior.
  for (const method of ['status','send','json','redirect']) Reflect.deleteProperty(res,method);
  const path=req.url?.split('?')[0];
  if (req.method==='POST'&&['/api/enquiries','/api/consultations','/api/contact-confirmation/resend'].includes(path||'')) {
    const background=new Promise<boolean>((resolve)=>{
      res.once('finish',()=>resolve(res.statusCode===202));
      res.once('close',()=>resolve(false));
    }).then((queued)=>queued?drainFunctionEmail():undefined).catch(()=>console.error('Booking/enquiry email queue needs a scheduled retry.'));
    waitUntil(background);
  }
  app(req,res);
}
