export type MalaysiaFxSource='bca_tt_sell'|'bca_erate_sell'|'bi_sell';
export type MalaysiaFxObservation={source:MalaysiaFxSource;rateCents:number;asOf:number};
export type MalaysiaFxState={status:'checking'|'ok'|'unavailable'|'stale'|'anomaly'|'incomplete';attemptedAt:number;cronDay?:string;source?:MalaysiaFxSource;asOf?:number;observations?:MalaysiaFxObservation[]};
export const MALAYSIA_FX_LABELS:Record<MalaysiaFxSource,string>={bca_tt_sell:'BCA TT Counter · jual',bca_erate_sell:'BCA e-Rate · jual',bi_sell:'Bank Indonesia · jual'};
export function readMalaysiaFx(value:unknown):MalaysiaFxState|undefined{
 if(!value||typeof value!=='object')return;
 const v=value as MalaysiaFxState;
 if(!['checking','ok','unavailable','stale','anomaly','incomplete'].includes(v.status)||!Number.isSafeInteger(v.attemptedAt)||v.attemptedAt<1||v.source!==undefined&&!Object.hasOwn(MALAYSIA_FX_LABELS,v.source)||v.asOf!==undefined&&(!Number.isSafeInteger(v.asOf)||v.asOf<1))return;
 if(v.cronDay!==undefined&&(typeof v.cronDay!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.cronDay)))return;
 if(v.observations!==undefined&&(!Array.isArray(v.observations)||v.observations.length>3||v.observations.some(o=>!o||!Object.hasOwn(MALAYSIA_FX_LABELS,o.source)||!Number.isSafeInteger(o.rateCents)||o.rateCents<200000||o.rateCents>1000000||!Number.isSafeInteger(o.asOf)||o.asOf<1)))return;
 return {status:v.status,attemptedAt:v.attemptedAt,...(v.cronDay?{cronDay:v.cronDay}:{}),...(v.source?{source:v.source}:{}),...(v.asOf?{asOf:v.asOf}:{}),...(v.observations?{observations:v.observations.map(({source,rateCents,asOf})=>({source,rateCents,asOf}))}:{})};
}
