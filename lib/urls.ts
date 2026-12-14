import { z } from 'zod';

export function safeLink(value: string) {
  if (value.length === 0) return true;
  if (/[\p{Cc}\s\\]/u.test(value)) return false;
  if (/^(#[\w-]+|\/(?!\/)[^\\]*)$/.test(value)) return true;
  if (/^(mailto:[^?&#]+@[^?&#]+|tel:[+\d().-]+)$/i.test(value)) return true;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

export const originUrl = z.url({protocol:/^https?$/}).max(500).refine(safeLink, 'Use an HTTP or HTTPS URL without credentials.');
export const editableLink = z.string().max(1800).refine(safeLink, 'Use HTTPS/HTTP, a site path, an anchor, mailto or tel.');
export const editableImage = z.string().max(1800).refine((s)=>s===''||(safeLink(s)&&/^(\/[^/]|https:\/\/)/.test(s)), 'Use an HTTPS image or a site image path.');
