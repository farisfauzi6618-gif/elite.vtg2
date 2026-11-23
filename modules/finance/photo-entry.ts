import {AppError} from '@/modules/catalog/server';
import {getSqlClient} from '@/lib/database';
import {monthRange} from './calculations';
import {one,rows,openPeriod,primary,type Actor} from './storage';
import {saveLots,backfillCosts} from './lots';
import type {Transaction} from '@libsql/client';
import type {FinanceAction} from './validation';

export type CostPhotoCard={groupId:string;productId:string;name:string;code:string;size:string;color:string;photoKey:string|null;stock:number|null;unfilled:number;recorded:number;missingSold:number};
type CardRow={id:string;product_id:string;name:string;shortcode:string;label:string;tag_size:string;fits:string;color:string;color_variant_id:string|null;color_variants:string;photo_key:string|null;photo_keys:string;qty:number|null;remaining_cost:number;missing_sold:number};
const photoKey=(value:unknown)=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value)?value:null;
function json(value:string,fallback:unknown=[]):unknown{try{return JSON.parse(value)}catch{return fallback}}
function photo(row:CardRow){
 if(row.color_variant_id){
  const parsed=json(row.color_variants),variant=Array.isArray(parsed)?parsed.find(v=>v&&v.id===row.color_variant_id):null;
  return {color:typeof variant?.name==='string'?variant.name:'Warna perlu diperiksa',key:photoKey(variant?.photoKey)??photoKey(variant?.photoKeys?.[0])};
 }
 const list=json(row.photo_keys);return {color:row.color,key:photoKey(row.photo_key)??(Array.isArray(list)?photoKey(list[0]):null)};
}
export async function costPhotoGallery(params:URLSearchParams){
 const q=(params.get('q')??'').trim().slice(0,100),productId=params.get('productId')?.slice(0,100)??null,filter=params.get('filter')??'missing',month=params.get('month')??new Date(Date.now()+7*3600000).toISOString().slice(0,7),rawOffset=Number(params.get('offset')??0);
 if(!['missing','complete','history','all'].includes(filter)||!Number.isFinite(rawOffset)||rawOffset<0||rawOffset>10000||!Number.isInteger(rawOffset))throw new AppError(400,'Pilihan daftar barang tidak sesuai.');
 try{monthRange(month)}catch{throw new AppError(400,'Pilih bulan yang benar.');}
 const found=await rows<CardRow>(getSqlClient(),`WITH choices AS (
 SELECT g.id,g.product_id,g.label,g.tag_size,g.fits,g.color_variant_id,g.qty,p.name,p.shortcode,p.color,p.color_variants,p.photo_key,p.photo_keys,p.updated_at,
 COALESCE((SELECT SUM(l.quantity-(SELECT COUNT(*) FROM finance_units u WHERE u.lot_id=l.id)) FROM finance_lots l WHERE l.group_id=g.id AND l.mode='inventory'),0) AS remaining_cost,
 (SELECT COUNT(*) FROM finance_sales s JOIN finance_units u ON u.sale_id=s.id WHERE s.month=? AND u.group_id=g.id AND u.cost_basis IS NULL) AS missing_sold
 FROM size_groups g JOIN products p ON p.id=g.product_id
 WHERE p.deleted_at IS NULL AND (? IS NULL OR p.id=?) AND (?='' OR p.name LIKE ? OR p.shortcode LIKE ? OR g.label LIKE ? OR g.id=?)
 ) SELECT * FROM choices WHERE
 (?='all' OR (?='missing' AND qty IS NOT NULL AND qty>remaining_cost) OR (?='complete' AND qty>0 AND remaining_cost>=qty) OR (?='history' AND missing_sold>0))
 ORDER BY updated_at DESC,product_id,id LIMIT 25 OFFSET ?`,[month,productId,productId,q,'%'+q+'%','%'+q+'%','%'+q+'%',q,filter,filter,filter,filter,rawOffset]);
 const cards:CostPhotoCard[]=found.slice(0,24).map(row=>{const cover=photo(row);const fits=json(row.fits);return {groupId:row.id,productId:row.product_id,name:row.name,code:row.shortcode,size:row.label||row.tag_size||(Array.isArray(fits)?fits.join(' / '):'')||'Ukuran belum diisi',color:cover.color,photoKey:cover.key,stock:row.qty,unfilled:row.qty==null?0:Math.max(0,row.qty-row.remaining_cost),recorded:Math.max(0,row.remaining_cost),missingSold:row.missing_sold}});
 return {cards,hasMore:found.length>24,offset:rawOffset};
}
export type UnpricedUnit={id:string;orderRef:string;name:string;label:string;unitNo:number;soldAt:number;revenue:number};
export async function unpricedPhotoUnits(params:URLSearchParams){
 const group=params.get('groupId')?.slice(0,100),month=params.get('month')??'';if(!group)throw new AppError(400,'Pilih barang terlebih dahulu.');try{monthRange(month)}catch{throw new AppError(400,'Pilih bulan yang benar.');}
 const d=getSqlClient(),period=await one<{status:string}>(d,'SELECT status FROM finance_periods WHERE month=?',[month]);
 const units=await rows<UnpricedUnit>(d,`SELECT u.id,COALESCE(s.source_order_id,s.external_ref,s.id) AS orderRef,u.product_name AS name,u.label,u.unit_no AS unitNo,s.sold_at AS soldAt,u.net_revenue AS revenue FROM finance_sales s JOIN finance_units u ON u.sale_id=s.id WHERE s.month=? AND u.group_id=? AND u.cost_basis IS NULL ORDER BY s.sold_at,s.id,u.unit_no LIMIT 201`,[month,group]);
 return {units:units.slice(0,200),hasMore:units.length>200,closed:period?.status==='closed'};
}
export async function savePhotoCost(tx:Transaction,input:Extract<FinanceAction,{op:'photoCost'}>,actor:Actor,revision:number){
 const ids=[...new Set(input.unitIds)];
 if(input.mode==='historical'){
  primary(actor);await openPeriod(tx,input.month);
  if(!ids.length||ids.length!==input.unitIds.length||ids.length!==input.quantity)throw new AppError(400,'Pilih barang terjual yang ingin dilengkapi modalnya. Jumlah harus sesuai pilihan.');
  const selected=await rows<{group_id:string;month:string;cost_basis:number|null}>(tx,`SELECT u.group_id,u.cost_basis,s.month FROM finance_units u JOIN finance_sales s ON s.id=u.sale_id WHERE u.id IN (${ids.map(()=>'?').join(',')})`,ids);
  if(selected.length!==ids.length||selected.some(u=>u.group_id!==input.groupId||u.month!==input.month||u.cost_basis!=null))throw new AppError(409,'Pilihan barang berubah atau modalnya sudah terisi. Muat ulang daftar sebelum menyimpan.');
 }else if(ids.length)throw new AppError(400,'Barang stok dan barang terjual harus dicatat terpisah.');
 const saved=await saveLots(tx,{op:'lot',requestId:input.requestId,groupIds:[input.groupId],quantity:input.quantity,unitCost:input.unitCost,additionalCost:input.additionalCost,capitalOwner:input.capitalOwner,kakakBps:input.kakakBps,adikBps:input.adikBps,acquiredOn:input.acquiredOn,mode:input.mode,note:input.note,purchaseSource:input.purchaseSource},actor,revision);
 if(input.mode==='historical')await backfillCosts(tx,{op:'backfillCost',requestId:input.requestId,unitIds:ids,lotId:saved.result.lotIds[0],note:input.note},actor);
 return {result:{lotId:saved.result.lotIds[0],linkedUnits:ids.length},details:{...input,stockNotChanged:true,combinedHistoricalEntry:input.mode==='historical'}};
}
