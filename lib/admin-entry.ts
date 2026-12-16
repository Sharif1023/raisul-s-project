import { z } from 'zod';
import { caseStudiesKey } from './case-studies';
import { serviceSlugs } from './service-model';

export const defaultAdminEntry = 'admin';
export const adminSessionCookieName = (secure:boolean) => secure?'__Host-rml_session':'rml_session';
export const reservedEntryPaths = new Set<string>([
  'api', 'assets', 'about', 'blog', caseStudiesKey, 'contact', 'favicon', 'preview', 'robots', 'services', 'sitemap', 'facebook-ads', ...serviceSlugs,
]);
export const adminEntrySchema = z.string().trim().toLowerCase().transform((entry)=>entry.replace(/^\//,''))
  .pipe(z.string().regex(/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/, 'Use 3–60 letters, numbers or hyphens. Start and end with a letter or number.'))
  .refine((entry)=>!reservedEntryPaths.has(entry), 'That address is already used by the website.');

export function resolveAdminEntry(savedEntry: unknown): string {
  const entry = adminEntrySchema.safeParse(savedEntry);
  return entry.success ? entry.data : defaultAdminEntry;
}
