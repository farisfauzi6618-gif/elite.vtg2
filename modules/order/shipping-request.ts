import {checkoutMessage} from './checkout-ux';

export const SHIPPING_WAIT_HINT_MS=7500;
export const SHIPPING_REQUEST_TIMEOUT_MS=15000;
export class ShippingTimeoutError extends Error {
  constructor(){super('Pengecekan ongkir terlalu lama. Isian Anda tetap tersimpan. Coba lagi.');this.name='ShippingTimeoutError';}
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
    if(!response.ok||value.error)throw Error(value.error||'Ongkir belum dapat diperiksa. Coba lagi.');
    return value as T;
  }catch(error){
    if(signal?.aborted)throw error;
    if(timedOut)throw new ShippingTimeoutError();
    throw Error(checkoutMessage(error));
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
}
