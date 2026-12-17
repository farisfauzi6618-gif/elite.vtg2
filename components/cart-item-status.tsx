'use client';
import {useI18n} from '@/components/i18n';

import {scheduleLabel} from '@/modules/catalog/product-schedule';
import {money} from '@/modules/catalog/catalog-types';
import type {CartRow} from '@/modules/catalog/cart-availability';
export function CartItemStatus({row}:{row:CartRow}){const {t}=useI18n();
 return <p>{row.label} {t("· ")}{row.price!=null?money(row.price):row.pending?t('Memuat harga…'):t('Harga belum tersedia')}
  {row.pending?<span role="status"> {t("· Memeriksa stok…")}</span>:row.scheduled?<span className="field-error"> {t("· Buka ")}{scheduleLabel(row.orderableAt!)}</span>:!row.available?<span className="field-error"> {t("· ")}{row.stock>0?`Tersisa ${row.stock} unit`:t('Stok habis')}</span>:null}
 </p>;
}
