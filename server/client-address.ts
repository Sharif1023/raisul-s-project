import { isIP } from 'node:net';
import type { Request } from 'express';

export function normalizeIp(raw:string) {
  const ip=raw.trim().toLowerCase();
  if(ip.includes('%'))return null;
  const version=isIP(ip);
  if(version===4)return ip;
  if(version!==6)return null;
  const canonical=new URL('http://['+ip+']/').hostname.slice(1,-1);
  const mapped=/^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(canonical);
  if(!mapped)return canonical;
  const first=Number.parseInt(mapped[1],16);
  const second=Number.parseInt(mapped[2],16);
  return [first>>8,first&255,second>>8,second&255].join('.');
}

export function isLoopbackAddress(ip:string) {
  return ip==='::1'||ip.startsWith('127.');
}

export function clientIp(request:Request) {
  return normalizeIp(request.ip??'')??normalizeIp(request.socket.remoteAddress??'');
}
