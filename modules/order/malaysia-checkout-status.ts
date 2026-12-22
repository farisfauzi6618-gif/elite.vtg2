import {MALAYSIA_MAX_ITEMS} from './malaysia-types';

export type MalaysiaCheckoutStatus={message:string;retry?:'shipping'|'reward'|'reload'|'customer';waiting?:boolean};
export function malaysiaCheckoutStatus(v:{reserve:boolean;quantity:number;configLoaded:boolean;available:boolean;qris:boolean;ready:boolean;preparing:boolean;customerPending?:boolean;waitExpired:boolean;quoting:boolean;slow:boolean;shippingError:string;quote:boolean;expired:boolean;rewardPending:boolean;rewardError:string}):MalaysiaCheckoutStatus|null{
 if(v.reserve)return {message:'Reserve/DP belum tersedia untuk Malaysia. Pilih checkout reguler.'};
 if(v.quantity>MALAYSIA_MAX_ITEMS)return {message:'Pengiriman Malaysia maksimal 3 barang per pesanan. Kurangi barang untuk melanjutkan.'};
 if(!v.configLoaded||v.preparing)return v.waitExpired?v.customerPending?{message:'Data akun belum selesai dimuat. Isian Anda tetap ada di formulir. Coba lagi.',retry:'customer'}:{message:'Data checkout belum selesai dimuat. Muat ulang untuk mencoba lagi.',retry:'reload'}:{message:'Menyiapkan checkout Malaysia…',waiting:true};
 if(!v.qris)return {message:'Pembayaran QRIS Malaysia sedang tidak tersedia. Coba muat ulang atau hubungi ELITE.VTG.',retry:'reload'};
 if(!v.available||!v.ready)return {message:'Checkout Malaysia sedang tidak tersedia. Coba muat ulang atau hubungi ELITE.VTG.',retry:'reload'};
 if(v.quoting)return {message:v.slow?'Penghitungan ongkir lebih lama dari biasanya. Isian Anda tetap tersimpan.':'Menghitung ongkir Malaysia…',waiting:true};
 if(v.shippingError)return {message:v.shippingError,retry:'shipping'};
 if(v.expired)return {message:'Tarif telah kedaluwarsa. Cek ulang ongkir sebelum melanjutkan.',retry:'shipping'};
 if(!v.quote)return {message:'Ongkir Malaysia belum dapat dimuat. Coba lagi.',retry:'shipping'};
 if(v.rewardPending)return v.rewardError?{message:v.rewardError,retry:'reward'}:{message:'Memperbarui total pembayaran…',waiting:true};
 return null;
}
