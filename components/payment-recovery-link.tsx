'use client';
import {useI18n} from '@/components/i18n';

import {useState} from 'react';
import {Copy,Check} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {copyText} from '@/modules/order/clipboard';

export function PaymentRecoveryLink({invoice,disabled=false}:{invoice:string;disabled?:boolean}){const {t}=useI18n();
 const [busy,setBusy]=useState(false),[copied,setCopied]=useState(false),[error,setError]=useState(''),[manual,setManual]=useState('');
 async function save(){
  if(busy||disabled)return;
  setBusy(true);setCopied(false);setError('');setManual('');
  try{
   const response=await fetch('/api/order/payment-link',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({invoice}),cache:'no-store',signal:AbortSignal.timeout(15000)});
   const value=await response.json();
   if(!response.ok)throw Error(value.error||'Tautan belum dapat dibuat. Coba lagi.');
   if(typeof value.url!=='string')throw Error('Tautan belum dapat dibuat. Coba lagi.');
   try{await copyText(value.url);setCopied(true)}catch{setManual(value.url)}
  }catch(e){setError(e instanceof Error&&e.name!=='TimeoutError'?e.message:'Koneksi terlalu lama. Coba salin tautan sekali lagi.')}
  finally{setBusy(false)}
 }
 return <aside className="payment-recovery-link" aria-label={t("Simpan akses pembayaran")}>
  <p className="payment-recovery-title"><b>{t("Simpan akses sebelum membuka aplikasi bank")}</b></p>
  <Button type="button" className="secondary full" disabled={disabled||busy} onClick={()=>void save()}>{copied?<Check size={16}/>:<Copy size={16}/>} {busy?t('Menyiapkan tautan…'):copied?t('Tautan pembayaran tersalin'):t('Salin tautan pembayaran')}</Button>
  <small>{t("Simpan tautan pribadi ini agar bisa kembali mengirim bukti, termasuk saat membuka browser lain. Berlaku sampai 7 hari sejak invoice dibuat. Jangan dibagikan.")}</small>
  {copied&&<p role="status">{t("Tautan tersalin. Simpan sebelum meninggalkan halaman pembayaran.")}</p>}
  {manual&&<label>{t("Tekan lama tautan untuk menyalin")}<input readOnly value={manual} onFocus={e=>e.currentTarget.select()} aria-label={t("Tautan pembayaran pribadi")}/></label>}
  {error&&<p className="field-error" role="alert">{t(error)}</p>}
 </aside>;
}
