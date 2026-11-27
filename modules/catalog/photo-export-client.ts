import {MAX_PRODUCT_PHOTOS} from './catalog-types';
import {photoUrl} from './photo-url';
import {shareImageFiles,type ImageShareAdapter} from './product-share';

export const PHOTO_EXPORT_TOTAL_BYTES=48*1024*1024;
export const PHOTO_EXPORT_FILE_BYTES=4*1024*1024;
export type PhotoExportState={phase:'idle'|'preparing'|'ready'|'sharing'|'unsupported'|'error';completed:number;total:number;message:string};
const idle=():PhotoExportState=>({phase:'idle',completed:0,total:0,message:''});
function checkAbort(signal:AbortSignal){if(signal.aborted)throw signal.reason??new DOMException('Dibatalkan','AbortError');}
export function exportPhotoKeys(keys:readonly string[]){
 const result=[...new Set(keys)];
 if(result.length>MAX_PRODUCT_PHOTOS||result.some(key=>!/^[a-f0-9-]{36}$/.test(key)))throw Error('Daftar foto produk tidak valid. Muat ulang barang.');
 return result;
}
async function readPhoto(response:Response,signal:AbortSignal){
 if(!response.ok){const message=response.status===401||response.status===403?'Sesi admin berakhir. Masuk kembali, lalu coba lagi.':response.status===404?'Foto tidak tersedia. Muat ulang barang, lalu coba lagi.':response.status===413?'Foto melebihi batas ekspor 4 MB. Gunakan foto JPG yang lebih kecil.':'Foto belum dapat disiapkan. Coba lagi.';throw Error(message);}
 const type=response.headers.get('content-type')?.split(';')[0];
 if(type!=='image/jpeg'&&type!=='image/png')throw Error('Format foto belum didukung untuk Photos. Muat ulang barang.');
 if(Number(response.headers.get('content-length')??0)>PHOTO_EXPORT_FILE_BYTES)throw Error('Foto melebihi batas ekspor 4 MB.');
 if(!response.body)throw Error('Foto tidak tersedia. Coba lagi.');
 const reader=response.body.getReader(),chunks:Uint8Array<ArrayBuffer>[]= [];let size=0;
 try{while(true){checkAbort(signal);const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>PHOTO_EXPORT_FILE_BYTES)throw Error('Foto melebihi batas ekspor 4 MB.');chunks.push(new Uint8Array(part.value));}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 if(!size)throw Error('Foto kosong. Muat ulang barang.');
 return new Blob(chunks,{type});
}
export async function preparePhotoExport(keys:readonly string[],name:string,{signal,fetchPhoto=fetch,onProgress=()=>{}}:{signal:AbortSignal;fetchPhoto?:typeof fetch;onProgress?:(completed:number,total:number)=>void}){
 const ordered=exportPhotoKeys(keys),files:File[]=[];let size=0;
 const stem=(name.normalize('NFKD').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,65)||'ELITE-product');
 for(const [index,key] of ordered.entries()){
  checkAbort(signal);
  // AbortController also works in Safari versions without AbortSignal.any/timeout.
  const request=new AbortController(),cancel=()=>request.abort(signal.reason);let timedOut=false;
  signal.addEventListener('abort',cancel,{once:true});
  const timer=setTimeout(()=>{timedOut=true;request.abort();},30000);let blob:Blob;
  try{const response=await fetchPhoto(photoUrl(key)+'?export=ios',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:request.signal});blob=await readPhoto(response,request.signal);}
  catch(e){request.abort();if(timedOut)throw Error('Koneksi terlalu lama. Coba lagi saat jaringan stabil.');throw e;}
  finally{clearTimeout(timer);signal.removeEventListener('abort',cancel);}
  checkAbort(signal);size+=blob.size;
  if(size>PHOTO_EXPORT_TOTAL_BYTES)throw Error('Total foto melebihi batas aman 48 MB. Galeri ini belum bisa dibagikan sekaligus.');
  files.push(new File([blob],stem+'-'+String(index+1).padStart(2,'0')+(blob.type==='image/png'?'.png':'.jpg'),{type:blob.type}));onProgress(index+1,ordered.length);
 }
 return files;
}
const unsupported='Browser ini belum mendukung berbagi seluruh foto. Buka halaman ini di Safari iPhone terbaru. Tidak ada file yang diunduh otomatis.';
type ExportSession={reset:(notify?:boolean)=>void;prepare:(keys:readonly string[],name:string,adapter:ImageShareAdapter,loadKeys?:(signal:AbortSignal)=>Promise<readonly string[]>)=>Promise<void>;share:(adapter:ImageShareAdapter)=>Promise<void>};
let active:ExportSession|undefined;
export function createPhotoExportSession(changed:(value:PhotoExportState)=>void,fetchPhoto:typeof fetch=fetch){
 let state=idle(),files:File[]=[],controller:AbortController|undefined,revision=0,pending=false;
 const update=(value:PhotoExportState)=>{state=value;changed(value);};
 const session:ExportSession={
  reset(notify=true){revision++;controller?.abort();controller=undefined;files=[];pending=false;if(active===session)active=undefined;state=idle();if(notify)changed(state);},
  async prepare(keys:readonly string[],name:string,adapter:ImageShareAdapter,loadKeys?:(signal:AbortSignal)=>Promise<readonly string[]>){
   if(pending)return;
   if(active&&active!==session)active.reset();session.reset(false);active=session;
   if(!adapter.share||!adapter.canShare){update({...idle(),phase:'unsupported',message:unsupported});return;}
   let ordered:string[];try{ordered=exportPhotoKeys(keys);}catch(e){update({...idle(),phase:'error',message:(e as Error).message});return;}
   if(!ordered.length&&!loadKeys)return;
   pending=true;controller=new AbortController();const token=revision;
   update({phase:'preparing',completed:0,total:ordered.length,message:''});
   try{
    if(loadKeys){ordered=exportPhotoKeys(await loadKeys(controller.signal));if(token!==revision)return;if(!ordered.length)throw Error('Belum ada foto pada galeri ini.');update({phase:'preparing',completed:0,total:ordered.length,message:''});}
    const result=await preparePhotoExport(ordered,name,{signal:controller.signal,fetchPhoto,onProgress:(completed,total)=>{if(token===revision)update({phase:'preparing',completed,total,message:''});}});
    if(token!==revision)return;
    if(!adapter.canShare({files:result})){update({phase:'unsupported',completed:0,total:ordered.length,message:unsupported});return;}
    files=result;update({phase:'ready',completed:result.length,total:result.length,message:'Foto siap. Tekan Save Photos, lalu pilih Save Images / Simpan Gambar di menu iPhone jika tersedia.'});
   }catch(e){if(token===revision){files=[];const message=e instanceof TypeError?'Foto belum dapat diambil. Periksa koneksi, lalu coba lagi.':e instanceof RangeError?'Memori perangkat belum cukup. Tutup aplikasi lain, lalu coba lagi.':(e as Error).message||'Foto belum dapat disiapkan. Coba lagi.';update({phase:'error',completed:0,total:ordered.length,message});}}
   finally{if(token===revision){pending=false;controller=undefined;}}
  },
  async share(adapter:ImageShareAdapter){
   if(pending||!files.length||state.phase!=='ready')return;
   pending=true;const token=revision;update({...state,phase:'sharing',message:''});
   // No await, download or conversion before the native share call: keep Safari activation.
   const sharing=shareImageFiles(files,adapter);
   try{const result=await sharing;if(token!==revision)return;update({...state,phase:'ready',message:result==='shared'?'Menu berbagi selesai. Foto hanya tersimpan jika Anda memilih Save Images / Simpan Gambar. Periksa aplikasi Photos.':result==='cancelled'?'Menu berbagi ditutup. Penyimpanan belum dikonfirmasi; Anda bisa mencoba lagi.':'Menu berbagi belum bisa dibuka. Tekan Save Photos untuk mencoba lagi, atau buka melalui Safari iPhone terbaru.'});}
   finally{if(token===revision)pending=false;}
  },
 };
 return session;
}
