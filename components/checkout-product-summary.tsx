'use client';
import {useI18n} from '@/components/i18n';

/* eslint-disable @next/next/no-img-element -- Reuse existing lightweight product thumbnails. */
import Link from 'next/link';
import {publicPhotoUrl,fallbackPhoto,recoverPhotoOnMount} from '@/modules/catalog/photo-url';
import {rupiah} from '@/modules/order/order-types';
import type {CheckoutPreview} from '@/modules/order/checkout-ux';
export function CheckoutProductSummary({items,loading,editable=true}:{items:CheckoutPreview[];loading:boolean;editable?:boolean}){const {t}=useI18n();return <section className="checkout-products" aria-label={t("Barang pesanan")}><div className="checkout-products-heading"><h3>{t("Barang pesanan")}</h3>{editable&&<Link href="/">{t("Ubah pilihan")}</Link>}</div>{loading?<p role="status">{t("Memuat pilihan barang…")}</p>:<ul>{items.map(item=><li key={item.groupId}>{item.photoKey&&<img width={52} height={66} src={publicPhotoUrl(item.photoKey,'thumb',item.photoUrls)} ref={image=>recoverPhotoOnMount(image,item.photoKey!,'thumb')} onError={event=>fallbackPhoto(event.currentTarget,item.photoKey!,'thumb')} loading="lazy" alt=""/>}<div><small>{item.brand}</small><span>{item.name}</span><small>{item.label} {t("· ")}{item.quantity} {t("pcs")}</small></div><span>{rupiah(item.unitPrice*item.quantity)}</span></li>)}</ul>}</section>}
