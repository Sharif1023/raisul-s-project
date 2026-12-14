import { createHash } from 'node:crypto';
import type { Store } from 'express-rate-limit';
import { execute,rows,transaction } from './db';

const digest=(key:string)=>createHash('sha256').update(key).digest();

export function functionLimitStore(windowMs:number):Store {
  const lifetime=windowMs*1000;
  return {
    async increment(key) {
      const bucket=digest(key);
      return transaction(async(db)=>{
        await execute(`INSERT INTO function_rate_limits (bucket,hits,expires)
          VALUES (?,1,TIMESTAMPADD(MICROSECOND,?,UTC_TIMESTAMP(3)))
          ON DUPLICATE KEY UPDATE hits=IF(expires<=UTC_TIMESTAMP(3),1,hits+1),
          expires=IF(expires<=UTC_TIMESTAMP(3),TIMESTAMPADD(MICROSECOND,?,UTC_TIMESTAMP(3)),expires)`,[bucket,lifetime,lifetime],db);
        const [record]=await rows<{hits:number;expires:Date}>('SELECT hits,expires FROM function_rate_limits WHERE bucket=?',[bucket],db);
        return {totalHits:record.hits,resetTime:record.expires};
      });
    },
    async decrement(key) {
      await execute('UPDATE function_rate_limits SET hits=GREATEST(hits,1)-1 WHERE bucket=?',[digest(key)]);
    },
    async resetKey(key) {
      await execute('DELETE FROM function_rate_limits WHERE bucket=?',[digest(key)]);
    },
  };
}
