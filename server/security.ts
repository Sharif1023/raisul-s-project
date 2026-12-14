import { functionRuntime,siteOrigin,vercelRuntime } from '../lib/deployment';
import { adminSessionCookieName } from '../lib/admin-entry';
import { createHash, randomBytes } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import { ipKeyGenerator,rateLimit } from 'express-rate-limit';
import { functionLimitStore } from './function-limits';
import type { Role, User } from '../lib/site';
import { can, effectivePermissions, type Permission } from '../lib/permissions';
import { execute, jsonFromDb, rows } from './db';
import type { PoolConnection } from 'mysql2/promise';

declare global {
  namespace Express {
    interface Request { adminUser?: User; }
  }
}
const origin = new URL(siteOrigin());
const secure = origin.protocol === 'https:';
const cookie = adminSessionCookieName(secure);
const cookieOptions = { httpOnly: true, secure, sameSite: 'strict', path: '/' } as const;
const hash = (token: string) => createHash('sha256').update(token).digest();
const sessionAge = 8 * 60 * 60 * 1000;

export async function createAdminSession(userId: number, db?: PoolConnection) {
  const token = randomBytes(32).toString('hex');
  await execute('INSERT INTO admin_sessions (token_hash, user_id, expires_at) VALUES (?, ?, TIMESTAMPADD(HOUR, 8, UTC_TIMESTAMP()))', [hash(token), userId], db);
  return token;
}
export function setAdminSession(response: Response, token: string) {
  response.cookie(cookie, token, { ...cookieOptions, maxAge: sessionAge });
}
function sessionToken(request: Request) {
  const token = request.cookies?.[cookie];
  return typeof token === 'string' && /^[0-9a-f]{64}$/.test(token) ? token : '';
}
export async function signOut(request: Request, response: Response) {
  const token = sessionToken(request);
  if (token) await execute('DELETE FROM admin_sessions WHERE token_hash = ?', [hash(token)]);
  response.clearCookie(cookie, cookieOptions);
}
export type UserRow = Omit<User, 'permissions'> & { custom_permissions: Permission[] | string | null };
export function accessFor(record: UserRow): User {
  const { id, email, name, role, custom_permissions } = record;
  return { id, email, name, role, permissions: effectivePermissions(role, jsonFromDb(custom_permissions)) };
}
export async function sessionUser(value:unknown) {
  const token = typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value : '';
  const [user] = token ? await rows<UserRow>(
    'SELECT u.id,u.email,u.name,u.role,p.permissions AS custom_permissions FROM admin_sessions s JOIN team_users u ON u.id=s.user_id LEFT JOIN team_permissions p ON p.user_id=u.id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP() AND u.active=TRUE', [hash(token)],
  ) : [];
  return user ? accessFor(user) : null;
}
export const auth: RequestHandler = async (request,response,next) => {
  const user=await sessionUser(sessionToken(request));
  if (!user) { response.status(401).json({ error: 'Please sign in.' }); return; }
  request.adminUser=user;
  next();
};
export function allow(...roles: Role[]): RequestHandler {
  return (request, response, next) => {
    if (!request.adminUser || !roles.includes(request.adminUser.role)) {
      response.status(403).json({ error: 'Your role cannot perform this action.' }); return;
    }
    next();
  };
}
export function requirePermission(...permissions: Permission[]): RequestHandler {
  return (request, response, next) => {
    if (!request.adminUser || !can(request.adminUser, ...permissions)) {
      response.status(403).json({ error: 'Your account does not have access to this action.' }); return;
    }
    next();
  };
}
export const sameOrigin: RequestHandler = (request, response, next) => {
  const source=request.get('origin');
  const deploymentOrigins=[process.env.VERCEL_URL,process.env.VERCEL_BRANCH_URL].filter(Boolean).map(host=>'https://'+host);
  const allowed=source===origin.origin || (vercelRuntime && !!source && deploymentOrigins.includes(source)
    && request.get('host')===new URL(source).host);
  if (!['GET','HEAD','OPTIONS'].includes(request.method) && !allowed) {
    response.status(403).json({ error: 'This request must come from the site origin.' });
    return;
  }
  next();
};
export const limit = (count: number, windowMs: number) => rateLimit({
  windowMs, limit: count, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
  ...(functionRuntime?{
    store:functionLimitStore(windowMs),
    keyGenerator:(request:Request)=>JSON.stringify([
      count,windowMs,request.method,request.baseUrl,request.route?.path||request.path,
      ipKeyGenerator(request.ip||request.socket.remoteAddress||'unknown'),
    ]),
  }:{}),
});
