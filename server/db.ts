import { attachDatabasePool } from '@vercel/functions';
import { functionRuntime,vercelRuntime } from '../lib/deployment';
import mysql, { type PoolConnection, type RowDataPacket, type ResultSetHeader } from 'mysql2/promise';

export const tidb = process.env.DB_DIALECT?.toLowerCase() === 'tidb';
export const queueRowLock = tidb?'FOR UPDATE':'FOR UPDATE SKIP LOCKED';
export const sharedRowLock = tidb?'FOR UPDATE':'LOCK IN SHARE MODE';
const ca=process.env.DB_SSL_CA?.replaceAll('\\n','\n');
const tls=tidb||process.env.DB_SSL==='true'||!!ca;
const rawPool=mysql.createPool({
  host:process.env.DB_HOST||'127.0.0.1',port:Number(process.env.DB_PORT||3306),
  user:process.env.DB_USER||'raisul',password:process.env.DB_PASSWORD,
  database:process.env.DB_NAME||'raisul',charset:'utf8mb4',timezone:'Z',
  connectionLimit:functionRuntime?4:8,maxIdle:functionRuntime?2:8,idleTimeout:functionRuntime?5000:60000,
  queueLimit:functionRuntime?24:0,enableKeepAlive:true,connectTimeout:5000,
  ...(tls?{ssl:{...(ca?{ca}:{}),rejectUnauthorized:true,verifyIdentity:true}}:{}),
});
if (vercelRuntime) attachDatabasePool(rawPool.pool);
export const pool=rawPool;
type Client = typeof pool | PoolConnection;

export async function rows<T>(query: string, params: Array<string | number | boolean | Buffer | null> = [], db: Client = pool): Promise<T[]> {
  const [values] = await db.execute<RowDataPacket[]>(query, params);
  return values as T[];
}
export async function execute(query: string, params: Array<string | number | boolean | Buffer | null> = [], db: Client = pool) {
  const [result] = await db.execute<ResultSetHeader>(query, params);
  return result;
}
export async function transaction<T>(callback: (connection: PoolConnection) => Promise<T>) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
export function jsonFromDb<T>(value: T | string): T {
  return typeof value === 'string' ? JSON.parse(value) as T : value;
}
export function audit(id: number | null, action: string, subject: string, db: Client = pool) {
  return execute('INSERT INTO audit_log (user_id, action, subject) VALUES (?, ?, ?)', [id, action, subject], db);
}
