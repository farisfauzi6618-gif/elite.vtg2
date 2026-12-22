import type {RewardQuote} from './rewards';

export const MALAYSIA_REWARD_TIMEOUT_MS=15000;
export class RewardTimeoutError extends Error {
 constructor(){super('Total pembayaran belum selesai dimuat. Isian Anda tetap tersimpan. Coba lagi.');this.name='RewardTimeoutError';}
}

// A preview read only: never use this helper to submit an order or payment.
export async function requestRewardQuote(body:string,signal:AbortSignal,timeoutMs?:number,fetcher:typeof fetch=fetch):Promise<RewardQuote>{
 const controller=new AbortController();let timedOut=false;
 const cancel=()=>controller.abort();
 if(signal.aborted)cancel();else signal.addEventListener('abort',cancel,{once:true});
 const timer=timeoutMs===undefined?undefined:setTimeout(()=>{timedOut=true;controller.abort()},timeoutMs);
 try{
  const response=await fetcher('/api/rewards/quote',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body,signal:controller.signal});
  const value=await response.json();
  if(!response.ok)throw Error(value?.error||'Reward belum dapat diperiksa.');
  if(timeoutMs!==undefined&&(!value||typeof value!=='object'||![value.subtotal,value.discount,value.net].every(Number.isSafeInteger)||!Array.isArray(value.options)))throw Error('Total pembayaran belum dapat diperiksa. Coba lagi.');
  return value as RewardQuote;
 }catch(error){if(signal.aborted)throw error;if(timedOut)throw new RewardTimeoutError();throw error}
 finally{clearTimeout(timer);signal.removeEventListener('abort',cancel)}
}
