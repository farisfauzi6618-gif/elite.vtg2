'use client';
import {useI18n} from '@/components/i18n';
import {rupiah} from '@/modules/order/order-types';
import {confirmedNextDay,regularJnt,shippingOptionQuote,type NextDayStatus,type ShippingOption,type ShippingPayment,type ShippingQuote} from '@/modules/order/shipping-types';
type Props={quotes:ShippingQuote[];selected:ShippingQuote|null;payment:ShippingPayment;nextDay:NextDayStatus;loading:boolean;expired:boolean;hasDestination:boolean;onChoose:(quote:ShippingQuote,payment:ShippingPayment,option:ShippingOption)=>void};
export function ShippingOptions({quotes,selected,payment,nextDay,loading,expired,hasDestination,onChoose}:Props){
 const {t}=useI18n();
 const choice=selected?(confirmedNextDay(selected)?'next_day':regularJnt(selected.service)?payment==='collect'?'collect':'regular':null):null;
 const nextDayReason=!hasDestination?'Pilih wilayah untuk memeriksa layanan.':loading?'Memeriksa ketersediaan…':nextDay==='protection_unavailable'?'Perlindungan pengiriman Next Day belum tersedia.':nextDay==='unavailable'?'Belum tersedia untuk alamat ini.':'Ketersediaan belum dapat diperiksa.';
 const cards:[ShippingOption,string,string][]=[['regular','J&T Reguler','Ongkir dibayar bersama harga barang.'],['next_day','J&T Next Day','Ongkir dibayar bersama harga barang.'],['collect','Ongkir Dibayar di Tempat','J&T Reguler · bayar ongkir ke kurir.']];
 return <fieldset className="shipping-options"><legend>{t('Pilih pengiriman')}</legend>{cards.map(([option,title,description])=>{
  const quote=shippingOptionQuote(quotes,option),disabled=loading||expired||!quote,active=choice===option;
  return <label key={option} className={'shipping-option'+(active?' selected':'')+(disabled?' unavailable':'')}>
   <input type="radio" name="shipping-option" value={option} checked={active} disabled={disabled} onChange={()=>{if(quote)onChoose(quote,option==='collect'?'collect':'prepaid',option)}}/>
   <span className="shipping-option-copy"><strong>{t(title)}</strong><small>{t(description)}</small>{quote?.etd&&<small>{t('Estimasi ')}{quote.etd}</small>}{!quote&&<small className="shipping-option-status">{t(option==='next_day'?nextDayReason:!hasDestination?'Pilih wilayah untuk melihat ongkir.':loading?'Memeriksa ketersediaan…':'Layanan belum tersedia. Pilih ulang wilayah atau cek ulang ongkir.')}</small>}{expired&&<small>{t('Tarif perlu diperbarui.')}</small>}</span>
   {quote&&<span className="shipping-option-price">{rupiah(quote.amount)}{option==='collect'&&<small>{t('estimasi di kurir')}</small>}</span>}
  </label>;
 })}<p className="shipping-option-help">{t('Estimasi dihitung sejak paket diterima kurir.')}{choice==='collect'&&<> {t('Harga barang dibayar di website. Ongkir dibayar ke kurir saat paket tiba dan tidak masuk tagihan website. Tarif akhir mengikuti J&T.')}</>}</p></fieldset>;
}
