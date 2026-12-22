import {checkoutMessage} from './checkout-ux';

export const SHIPPING_WAIT_HINT_MS=7500;
export const SHIPPING_REQUEST_TIMEOUT_MS=15000;
export class ShippingTimeoutError extends Error {
  constructor(){super('Pengecekan ongkir terlalu lama. Isian Anda tetap tersimpan. Coba lagi.');this.name='ShippingTimeoutError';}
}
export class ShippingReadError extends Error {
 constructor(message:string,readonly retryable:boolean){super(message);this.name='ShippingReadError';}
}

// Only shipping reads use this deadline. Never retry an order/payment mutation here.
export async function requestShipping<T>(body:Record<string,unknown>,signal?:AbortSignal,fetcher:typeof fetch=fetch,timeoutMs=SHIPPING_REQUEST_TIMEOUT_MS):Promise<T>{
  const controller=new AbortController();let timedOut=false;
  const cancel=()=>controller.abort();
  if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});
  const timer=setTimeout(()=>{timedOut=true;controller.abort();},timeoutMs);
  try{
    const response=await fetcher('/api/shipping',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal});
    const value=await response.json();
    if(!response.ok||value.error)throw new ShippingReadError(value.error||'Ongkir belum dapat diperiksa. Coba lagi.',[502,503,504].includes(response.status));
    return value as T;
  }catch(error){
    if(signal?.aborted)throw error;
    if(timedOut)throw new ShippingTimeoutError();
    if(error instanceof ShippingReadError)throw error;
    throw new ShippingReadError(checkoutMessage(error),true);
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
}

// Only the flat-rate preview is retried, once. Order/payment mutations are never retried.
export async function requestMalaysiaShipping(input:{quantity:number;catalogToken?:string},signal:AbortSignal,fetcher:typeof fetch=fetch,timeoutMs=SHIPPING_REQUEST_TIMEOUT_MS):Promise<{quotes:import('./shipping-types').ShippingQuote[]}>{
 const body={action:'rates',country:'MY',quantity:input.quantity,...(input.catalogToken?{catalogToken:input.catalogToken}:{})};
 for(let attempt=0;attempt<2;attempt++){
  try{
   const value=await requestShipping<{quotes:import('./shipping-types').ShippingQuote[]}>(body,signal,fetcher,timeoutMs);
   if(!Array.isArray(value?.quotes)||!value.quotes.length||value.quotes.some(q=>!q||q.country!=='MY'||!Number.isSafeInteger(q.amount)||q.amount<=0))throw new ShippingReadError('Ongkir Malaysia belum dapat dimuat. Coba lagi.',true);
   return value;
  }catch(error){if(signal.aborted||attempt===1||!(error instanceof ShippingTimeoutError||error instanceof ShippingReadError&&error.retryable))throw error}
 }
 throw Error('Ongkir Malaysia belum dapat dimuat. Coba lagi.');
}
