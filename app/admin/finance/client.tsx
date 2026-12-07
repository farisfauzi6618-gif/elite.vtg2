'use client';
import {useEffect,useState,type ReactNode,type FormEvent} from 'react';
export const money=(n:number|null|undefined)=>n==null?'Belum dapat dihitung':new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
export const today=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10);
export async function read<T>(params:string,signal?:AbortSignal):Promise<T>{
 const c=new AbortController(),cancel=()=>c.abort(),timer=setTimeout(()=>c.abort(),25000);if(signal?.aborted)c.abort();else signal?.addEventListener('abort',cancel,{once:true});
 try{const response=await fetch('/api/admin/finance?'+params,{cache:'no-store',signal:c.signal}),data=await response.json();if(!response.ok)throw new Error(data.error??'Data belum dapat dimuat. Coba lagi.');return data as T}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel)}
}
export type Submit=(value:Record<string,unknown>)=>Promise<boolean>;
export type Group={id:string;product_id:string;name:string;shortcode:string;label:string;tag_size:string;fits:string;qty:number|null;color_variant_id:string|null};
export function Fields({children,busy}:{children:ReactNode;busy:boolean}){return <fieldset disabled={busy}>{children}</fieldset>}
export function Input({label,name,type='text',required=false,defaultValue,min,step,placeholder,maxLength=500}:{label:string;name:string;type?:string;required?:boolean;defaultValue?:string|number;min?:number;step?:string;placeholder?:string;maxLength?:number}){return <label>{label}<input name={name} type={type} required={required} defaultValue={defaultValue} min={min} step={step??(type==='number'?'1':undefined)} placeholder={placeholder} maxLength={type==='text'?maxLength:undefined}/></label>}
export function PartySelect({name='capitalOwner',optional=false,defaultValue=''}:{name?:string;optional?:boolean;defaultValue?:string}){return <label>{name==='paidBy'?'Uang dibayar dari':'Modal dari siapa?'}<select name={name} required={!optional} defaultValue={defaultValue}><option value="">{optional?'Pertahankan':'Pilih pihak'}</option><option value="KAKAK">Kakak</option><option value="ADIK">Adik</option>{name==='paidBy'&&<option value="BUSINESS">Kas usaha</option>}</select></label>}
export const shares=(f:FormData)=>f.has('kakakPercent')&&f.has('adikPercent')?{kakakBps:Math.round(Number(f.get('kakakPercent'))*100),adikBps:Math.round(Number(f.get('adikPercent'))*100)}:{};
export function SkuPicker({selected,onSelect,multiple=false,productId=null}:{selected:string[];onSelect:(groups:Group[])=>void;multiple?:boolean;productId?:string|null}){
 const [groups,setGroups]=useState<Group[]>([]),[q,setQ]=useState(''),[error,setError]=useState('');
 useEffect(()=>{const c=new AbortController();const timer=setTimeout(()=>{void read<{groups:Group[]}>('view=catalog&q='+encodeURIComponent(q)+(productId?'&productId='+encodeURIComponent(productId):''),c.signal).then(d=>{setGroups(d.groups);setError('')}).catch(e=>{if(!c.signal.aborted)setError((e as Error).message)});},250);return()=>{clearTimeout(timer);c.abort()}},[q,productId]);
 return <div className="finance-sku"><label>Cari nama / kode barang<input type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder="Nama atau kode barang"/></label>{error&&<p role="alert">{error}</p>}<label>Pilih barang, ukuran, dan warna<select multiple={multiple} required value={multiple?selected:(selected[0]??'')} onChange={e=>{const ids=Array.from(e.target.selectedOptions,x=>x.value);onSelect(groups.filter(g=>ids.includes(g.id)))}}>{!multiple&&<option value="">Pilih barang</option>}{groups.slice(0,50).map(g=><option key={g.id} value={g.id}>{g.name} · {g.label||g.tag_size||g.fits} · stok {g.qty??'?'} · {g.id.slice(0,8)}</option>)}</select></label>{groups.length>50&&<small>Hasil dibatasi 50 pilihan barang. Persempit pencarian.</small>}{multiple&&<small>Pilih beberapa barang hanya jika modal per barang, pemilik, dan pembagiannya sama.</small>}</div>;
}
export type StockHistory={id:string;before_qty:number;after_qty:number;reason:string;created_at:string};
export function StockSelect({groupId,name='stockHistoryId',onChoose}:{groupId:string;name?:string;onChoose?:(history:StockHistory|null)=>void}){
 const [history,setHistory]=useState<StockHistory[]>([]),[error,setError]=useState('');
 useEffect(()=>{if(!groupId)return;const c=new AbortController();read<{history:StockHistory[]}>('view=stock&groupId='+encodeURIComponent(groupId),c.signal).then(d=>{setHistory(d.history);setError('')}).catch(e=>{if(!c.signal.aborted)setError((e as Error).message)});return()=>c.abort()},[groupId]);
 return <label>Pilih catatan stok yang sudah dikurangi<select name={name} required defaultValue="" onChange={e=>onChoose?.(history.find(h=>h.id===e.target.value)??null)}><option value="">Pilih catatan pengurangan stok</option>{history.map(h=><option key={h.id} value={h.id}>{h.created_at.slice(0,10)} · {h.before_qty-h.after_qty} unit · {h.reason}</option>)}</select><small>Kurangi stok barang terjual melalui Katalog satu kali. Di sini, pilih catatannya; stok tidak dikurangi lagi.</small>{error&&<span role="alert">{error}</span>}</label>;
}
export function submitForm(event:FormEvent<HTMLFormElement>){event.preventDefault();return new FormData(event.currentTarget)}
