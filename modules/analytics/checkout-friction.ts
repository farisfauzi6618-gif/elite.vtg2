// Fixed categories only. Never include field contents, invoice URLs or raw errors.
export const CHECKOUT_FRICTION_LABELS={
  validation_name:'Nama perlu dilengkapi',
  validation_phone:'Nomor WhatsApp perlu diperbaiki',
  validation_address:'Alamat perlu dilengkapi',
  destination_not_selected:'Wilayah belum dipilih dari hasil pencarian',
  shipping_search_timeout:'Pencarian wilayah terlalu lama',
  shipping_quote_timeout:'Pengecekan ongkir terlalu lama'
} as const;
export type CheckoutFrictionReason=keyof typeof CHECKOUT_FRICTION_LABELS;
export function isCheckoutFrictionReason(value:unknown):value is CheckoutFrictionReason{return typeof value==='string'&&Object.hasOwn(CHECKOUT_FRICTION_LABELS,value);}
export function checkoutFrictionEvent(reason:CheckoutFrictionReason,reserve=false){return (reserve?'reserve_':'')+'checkout_blocked_'+reason;}
