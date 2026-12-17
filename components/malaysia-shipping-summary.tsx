
import {L} from '@/components/i18n';
import type {ShippingQuote} from '@/modules/order/shipping-types';
import {MYR_DISCLAIMER,myrLabel} from '@/modules/order/malaysia-types';
import {rupiah} from '@/modules/order/order-types';
export function MalaysiaShippingSummary({quote,customer=false}:{quote?:ShippingQuote|null;customer?:boolean}){const m=quote?.malaysia;if(quote?.country!=='MY'||!m)return null;return <div className="malaysia-summary"><dl><div><dt><L text="Negara pengiriman"/></dt><dd><L text="Malaysia"/></dd></div><div><dt><L text="Biaya pengiriman"/></dt><dd>{myrLabel(m.feeMyrSen)}</dd></div><div><dt><L text="Setara dalam IDR"/></dt><dd>{rupiah(quote.amount)}</dd></div>{!customer&&<div><dt><L text="Kurs tersimpan · 1 MYR"/></dt><dd>{rupiah(m.rateIdr)}</dd></div>}</dl>{customer&&<p className="field-help" lang="en">{MYR_DISCLAIMER}</p>}</div>}
