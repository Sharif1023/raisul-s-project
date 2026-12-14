export const vercelRuntime = process.env.VERCEL === '1';
export const functionRuntime = vercelRuntime || process.env.RML_RUNTIME === 'serverless';

export function siteOrigin() {
  return process.env.SITE_ORIGIN ||
    (vercelRuntime && process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : '') ||
    (vercelRuntime && process.env.VERCEL_URL ? 'https://' + process.env.VERCEL_URL : 'http://localhost:3000');
}
