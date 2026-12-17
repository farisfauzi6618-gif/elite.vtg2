import {AppError,db,random,settings,type Settings} from '@/modules/order/order-server';
import {MALAYSIA_MAX_GRAMS,MALAYSIA_PARCEL_NOTICE,defaultMalaysiaConfig,malaysiaAddress,myrShippingIdr,MALAYSIA_RATE_MAX_AGE,type MalaysiaConfig,type MalaysiaAddress} from './malaysia-types';
import type {ShippingQuote} from './shipping-types';
export function readMalaysiaConfig(raw?:string|null):MalaysiaConfig {
 if(!raw)return {...defaultMalaysiaConfig};
 try{const c=JSON.parse(raw);if(typeof c.enabled!=='boolean'||!Number.isSafeInteger(c.feeMyrSen)||c.feeMyrSen<1||c.feeMyrSen>100000||!Number.isSafeInteger(c.revision)||c.revision<0||c.rateIdr!==null&&(!Number.isSafeInteger(c.rateIdr)||c.rateIdr<1||c.rateIdr>100000)||c.rateUpdatedAt!==null&&(!Number.isSafeInteger(c.rateUpdatedAt)||c.rateUpdatedAt<1))return {...defaultMalaysiaConfig};return {enabled:c.enabled,feeMyrSen:c.feeMyrSen,rateIdr:c.rateIdr,rateUpdatedAt:c.rateUpdatedAt,revision:c.revision}}catch{return {...defaultMalaysiaConfig}}
}
export async function malaysiaConfig(s?:Settings|null){return readMalaysiaConfig((s===undefined?await settings():s)?.malaysia_config)}
export function malaysiaReady(c:MalaysiaConfig){return c.enabled&&!!c.rateIdr&&!!c.rateUpdatedAt}
export async function saveMalaysiaConfig(v:Record<string,unknown>){
 if(Object.keys(v).some(key=>!['action','enabled','feeMyrSen','rateIdr','revision'].includes(key)))throw new AppError(400,'Pengaturan Malaysia memuat nilai yang tidak dikenal.');
 const current=await settings(),old=readMalaysiaConfig(current?.malaysia_config);
 if(typeof v.enabled!=='boolean'||!Number.isSafeInteger(v.feeMyrSen)||Number(v.feeMyrSen)<1||Number(v.feeMyrSen)>100000||v.rateIdr!==null&&(!Number.isSafeInteger(v.rateIdr)||Number(v.rateIdr)<1||Number(v.rateIdr)>100000)||v.revision!==old.revision)throw new AppError(409,'Pengaturan Malaysia belum valid atau berubah dari perangkat lain. Muat ulang pengaturan.');
 if(v.enabled&&!v.rateIdr)throw new AppError(400,'Isi kurs MYR ke IDR sebelum mengaktifkan Malaysia.');
 const next:MalaysiaConfig={enabled:v.enabled,feeMyrSen:Number(v.feeMyrSen),rateIdr:v.rateIdr as number|null,rateUpdatedAt:v.rateIdr?Date.now():null,revision:old.revision+1};
 const result=await db().prepare('UPDATE settings SET malaysia_config=? WHERE id=1 AND malaysia_config IS ?').bind(JSON.stringify(next),current?.malaysia_config??null).run();
 if(!result.meta.changes)throw new AppError(409,'Pengaturan berubah. Muat ulang sebelum menyimpan.');return {...next,rateOutdated:!!next.rateUpdatedAt&&Date.now()-next.rateUpdatedAt>MALAYSIA_RATE_MAX_AGE};
}
export async function malaysiaQuote(value:unknown,grams:number):Promise<ShippingQuote>{
 if(!Number.isSafeInteger(grams)||grams<1||grams>MALAYSIA_MAX_GRAMS)throw new AppError(400,MALAYSIA_PARCEL_NOTICE);
 const c=await malaysiaConfig();if(!malaysiaReady(c))throw new AppError(409,c.enabled?'Kurs Malaysia belum dikonfigurasi. Hubungi ELITE.VTG.':'Pengiriman Malaysia belum tersedia.');
 let address:MalaysiaAddress;try{address=malaysiaAddress(value)}catch(e){throw new AppError(400,(e as Error).message)}
 const now=Date.now(),q:ShippingQuote={id:random(),country:'MY',malaysia:{feeMyrSen:c.feeMyrSen,rateIdr:c.rateIdr!,rateUpdatedAt:c.rateUpdatedAt!,revision:c.revision,address},destination:{id:0,label:[address.city,address.state,address.postcode,'Malaysia'].join(', '),province:address.state,city:address.city,district:'',village:'',postalCode:address.postcode},amount:myrShippingIdr(c.feeMyrSen,c.rateIdr!),grams,service:'MY_FLAT',serviceName:'Malaysia International Shipping',paymentMode:'prepaid',etd:'',source:'ELITE Malaysia Flat Shipping',checkedAt:now,expiresAt:now+45*60000};
 await db().prepare('INSERT INTO shipping_quotes(id,payload,expires_at) VALUES(?,?,?)').bind(q.id,JSON.stringify(q),q.expiresAt).run();return q;
}
export async function assertMalaysiaQuote(q:ShippingQuote){
 if(q.country!=='MY')return;
 if(!Number.isSafeInteger(q.grams)||q.grams<1||q.grams>MALAYSIA_MAX_GRAMS)throw new AppError(400,MALAYSIA_PARCEL_NOTICE);
 const c=await malaysiaConfig(),m=q.malaysia;if(!malaysiaReady(c)||!m||m.revision!==c.revision||m.rateIdr!==c.rateIdr||m.feeMyrSen!==c.feeMyrSen||q.amount!==myrShippingIdr(m.feeMyrSen,m.rateIdr)||q.paymentMode!=='prepaid')throw new AppError(409,'Tarif atau kurs Malaysia berubah. Cek ulang ongkir sebelum melanjutkan.');
}
