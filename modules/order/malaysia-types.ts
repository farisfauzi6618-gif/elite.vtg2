import type {MalaysiaFxState} from './malaysia-fx-types';
export type ShippingCountry='ID'|'MY';
export type MalaysiaAddress={line1:string;line2:string;city:string;state:string;postcode:string;country:'MY'};
export type MalaysiaConfig={enabled:boolean;feeMyrSen:number;rateIdr:number|null;rateUpdatedAt:number|null;revision:number;autoRate?:boolean;fx?:MalaysiaFxState};
export type MalaysiaSnapshot={addressMode?:'manual';feeMyrSen:number;rateIdr:number;rateUpdatedAt:number;revision:number;address:MalaysiaAddress};
export const MALAYSIA_STATES=['Johor','Kedah','Kelantan','Malacca','Negeri Sembilan','Pahang','Penang','Perak','Perlis','Sabah','Sarawak','Selangor','Terengganu','Kuala Lumpur','Labuan','Putrajaya'] as const;
export const defaultMalaysiaConfig:MalaysiaConfig={enabled:false,feeMyrSen:1800,rateIdr:null,rateUpdatedAt:null,revision:0,autoRate:false};
export const MALAYSIA_MAX_ITEMS=3;
export const MALAYSIA_MAX_GRAMS=1000;
export const MALAYSIA_PARCEL_NOTICE='Pengiriman Malaysia maksimal 3 barang per pesanan, hingga 1 kg.';
export const MALAYSIA_RATE_MAX_AGE=7*86400000;
export const MALAYSIA_PAYMENT_LABEL='Touch n go Via QRIS';
export const MYR_DISCLAIMER='Payment is processed in IDR. The final MYR amount charged by your eWallet may vary based on its exchange rate.';
export function shippingCountry(value:unknown):ShippingCountry {if(value===undefined||value==='ID')return 'ID';if(value==='MY')return 'MY';throw Error('Pilih negara pengiriman yang tersedia.');}
export function malaysiaPhone(value:string){let n=value.trim().replace(/[\s().-]/g,'');if(n.startsWith('0'))n='+60'+n.slice(1);else if(n.startsWith('60'))n='+'+n;if(!/^\+60[1-9]\d{7,9}$/.test(n))throw Error('Gunakan nomor telepon Malaysia yang valid dengan kode +60.');return n;}
export function malaysiaAddress(value:unknown):MalaysiaAddress {
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Lengkapi alamat pengiriman Malaysia.');
 const v=value as Record<string,unknown>;
 const text=(key:'line1'|'line2'|'city'|'state'|'postcode',min:number,max:number)=>{const s=typeof v[key]==='string'?(v[key] as string).trim():'';if(s.length<min||s.length>max||/[\x00-\x1f\x7f]/.test(s))throw Error('Lengkapi isian '+({line1:'alamat baris 1',line2:'alamat baris 2',city:'kota',state:'negeri / wilayah',postcode:'kode pos'}[key]??key)+' Malaysia.');return s};
 const line1=text('line1',1,230),line2=text('line2',0,230),city=text('city',1,100),state=text('state',1,100),postcode=text('postcode',1,20);
 if(v.country!==undefined&&v.country!=='MY')throw Error('Negeri atau kode pos Malaysia belum valid.');
 return {line1,line2,city,state,postcode,country:'MY'};
}
export function myrShippingIdr(sen:number,rate:number){if(!Number.isSafeInteger(sen)||sen<1||sen>100000||!Number.isSafeInteger(rate)||rate<1||rate>100000||!Number.isSafeInteger(sen*rate+50))throw Error('Tarif atau kurs Malaysia belum valid.');return Math.floor((sen*rate+50)/100);}
export function myrLabel(sen:number){return 'RM'+(sen/100).toLocaleString('en-MY',{minimumFractionDigits:sen%100?2:0,maximumFractionDigits:2})}
export function malaysiaStreet(a:MalaysiaAddress){return [a.line1,a.line2].filter(Boolean).join('\n')}
