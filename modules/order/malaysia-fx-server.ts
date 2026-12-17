import {db,settings} from '@/modules/order/order-server';
import {readMalaysiaConfig} from './malaysia-server';
import {chooseMalaysiaFx,fetchMalaysiaFx,fxDay} from './malaysia-fx';
import type {MalaysiaFxState} from './malaysia-fx-types';
export async function refreshMalaysiaFx({trigger='cron',now=Date.now(),fetcher=fetch}:{trigger?:'cron'|'admin';now?:number;fetcher?:typeof fetch}={}){
 const s=await settings(),raw=s?.malaysia_config??null,old=readMalaysiaConfig(raw);
 if(!old.enabled||!old.autoRate)return {updated:false,reason:'disabled' as const};
 const last=old.fx?.attemptedAt;
 if(last&&(now-last<15*60000||trigger==='cron'&&old.fx?.cronDay===fxDay(now)))return {updated:false,reason:'already-checked' as const};
 const lease=JSON.stringify({...old,fx:{...old.fx,status:'checking',attemptedAt:now,...(trigger==='cron'?{cronDay:fxDay(now)}:{})}});
 const claim=await db().prepare('UPDATE settings SET malaysia_config=? WHERE id=1 AND malaysia_config IS ?').bind(lease,raw).run();
 if(!claim.meta.changes)return {updated:false,reason:'conflict' as const};
 const observations=await fetchMalaysiaFx(fetcher),choice=chooseMalaysiaFx(observations,old.rateIdr,now);
 const status=observations.length===0?'unavailable':choice.status;
 const cronDay=trigger==='cron'?fxDay(now):old.fx?.cronDay;
 const fx:MalaysiaFxState={status,attemptedAt:now,...(cronDay?{cronDay}:{}),...(choice.status==='ok'?{source:choice.chosen.source,asOf:choice.chosen.asOf,observations}:{...(old.fx?.source?{source:old.fx.source,asOf:old.fx.asOf,observations:old.fx.observations}:{})})};
 const changed=choice.status==='ok'&&choice.rateIdr!==old.rateIdr;
 const next={...old,fx,...(choice.status==='ok'?{rateIdr:choice.rateIdr,rateUpdatedAt:now,revision:old.revision+(changed?1:0)}:{})};
 const saved=await db().prepare('UPDATE settings SET malaysia_config=? WHERE id=1 AND malaysia_config IS ?').bind(JSON.stringify(next),lease).run();
 if(!saved.meta.changes)return {updated:false,reason:'conflict' as const};
 return {updated:changed,reason:status,rateIdr:next.rateIdr};
}
