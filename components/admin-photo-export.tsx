'use client';
import {useEffect,useState} from 'react';
import {createPhotoExportSession,type PhotoExportState} from '@/modules/catalog/photo-export-client';

export function AdminPhotoExport({photoKeys,name,scope,disabled=false,loadPhotoKeys}:{photoKeys:string[];name:string;scope:string;disabled?:boolean;loadPhotoKeys?:(signal:AbortSignal)=>Promise<string[]>}){
 const [state,setState]=useState<PhotoExportState>({phase:'idle',completed:0,total:0,message:''});
 const [session]=useState(()=>createPhotoExportSession(setState));
 const identity=JSON.stringify([photoKeys,name,scope]);
 useEffect(()=>{session.reset();return()=>session.reset(false);},[session,identity]);
 const preparing=state.phase==='preparing',sharing=state.phase==='sharing',ready=state.phase==='ready';
 function adapter(){return {canShare:typeof navigator.canShare==='function'?(data:{files:File[]})=>navigator.canShare(data):undefined,share:typeof navigator.share==='function'?(data:{files:File[];title?:string})=>navigator.share(data):undefined};}
 return <div className="admin-photo-export">
  <button type="button" className="button secondary" disabled={disabled||(!photoKeys.length&&!loadPhotoKeys)||preparing||sharing||state.phase==='unsupported'} aria-busy={preparing||sharing} onClick={()=>{if(ready)void session.share(adapter());else void session.prepare(photoKeys,name,adapter(),loadPhotoKeys);}}>
   {preparing&&state.total===0?'Memuat daftar foto…':preparing?`Preparing ${state.total} ${state.total===1?'photo':'photos'}... (${state.completed}/${state.total})`:sharing?'Menunggu menu berbagi…':ready?`Save ${state.total} ${state.total===1?'Photo':'Photos'}`:loadPhotoKeys?'Save All Photos':`Save All Photos (${photoKeys.length})`}
  </button>
  {preparing&&<button type="button" className="text-button" onClick={()=>session.reset()}>Batalkan</button>}
  <p className="help-text">{scope} Urutan mengikuti galeri ini. Pilih Save Images / Simpan Gambar di menu iPhone jika tersedia.</p>
  {state.message&&<p className="help-text" role={state.phase==='error'?'alert':'status'} aria-live="polite">{state.message}{state.phase==='error'?' Tekan Save All Photos untuk mencoba lagi.':''}</p>}
 </div>;
}
