import {timingSafeEqual} from 'node:crypto';
import {api,json} from '@/modules/order/order-server';
import {refreshMalaysiaFx} from '@/modules/order/malaysia-fx-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export function GET(request:Request){
 const secret=process.env.CRON_SECRET,provided=Buffer.from(request.headers.get('authorization')??''),expected=Buffer.from('Bearer '+(secret??''));
 if(!secret||provided.length!==expected.length||!timingSafeEqual(provided,expected))return json({error:'Unauthorized'},401);
 if(process.env.VERCEL_ENV!=='production')return json({updated:false,reason:'disabled'});
 return api(async()=>{const result=await refreshMalaysiaFx();if(['unavailable','incomplete','stale','anomaly'].includes(result.reason))console.warn('Malaysia FX update retained last rate:',result.reason);return json(result,['unavailable','incomplete','stale','anomaly'].includes(result.reason)?503:200)});
}
