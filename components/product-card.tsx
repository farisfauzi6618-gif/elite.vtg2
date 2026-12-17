'use client';
import {useI18n} from '@/components/i18n';

import {brandLabel} from '@/modules/catalog/brands';
import type {PublicCampaign} from '@/modules/order/campaign';
import {ProductPrice} from './product-price';
import {useState} from 'react';
import {productColorSelection} from '@/modules/catalog/color-variants';
import {track} from '@/modules/analytics/client';
import {ProductShare} from './product-share';
import {WishlistButton} from './wishlist';
import {publicPhotoUrl,nextPhotoFallback,type PhotoSize} from '@/modules/catalog/photo-url';
import {isNewArrival} from '@/modules/catalog/new-arrivals';
import {orderingLocked,scheduleLabel} from '@/modules/catalog/product-schedule';
import {type Product, availableGroups, FITS,isSold,isReserved} from '@/modules/catalog/catalog-types';
export function ProductCard({product:parent, onNavigate,campaign,campaignNow,now=Date.now()}: {campaign?:PublicCampaign|null;campaignNow?:number;now?:number;product: Product; onNavigate: () => void}) {const {t}=useI18n();
  const [color,setColor]=useState<string|null>(null);
  const [showAllColors,setShowAllColors]=useState(false);
  const selection=productColorSelection(parent,color);
  const multiColor=selection.colors.length>1;
  const product=multiColor?selection.product:parent;
  const href='/produk/'+encodeURIComponent(parent.id)+(multiColor&&selection.selectedId?'?color='+encodeURIComponent(selection.selectedId):'');
  const sold=isSold(product),reserved=isReserved(product);
  const [failedPhoto,setFailedPhoto]=useState<{key:string;src:string;size:PhotoSize}|null>(null);
  const failed=failedPhoto?.key===product.photoKey?failedPhoto:null;
  const recoverCardPhoto=(image:HTMLImageElement)=>{const key=product.photoKey!,size=failed?.size??(window.matchMedia('(max-width: 600px)').matches?'cardSmall':'card'),next=nextPhotoFallback(image.getAttribute('src'),key,size);if(next)setFailedPhoto(current=>current?.key===key&&current.src===next?current:{key,src:next,size})};
  const groups = sold||reserved?product.groups:availableGroups(product);
  const available = new Set(groups.flatMap(group => group.fits));
  const sizes = FITS.filter(size => available.has(size));
  const conditions = [...new Map(groups.map(group => {
    const value = (group.condition || product.condition || '').trim();
    return [value.toLowerCase(), value];
  })).values()].filter(Boolean);
  const condition = conditions.length > 1 ? 'Kondisi bervariasi' : conditions[0] || 'Kondisi belum tercantum';
  const image=<div className="product-photo">{reserved?<span className="sold-badge">{t("RESERVED")}</span>:sold?<span className="sold-badge">{t("SOLD")}</span>:orderingLocked(product,now)?<span className="scheduled-badge">{t("Segera hadir")}</span>:isNewArrival(product,now)&&<span className="new-in-badge">{t("NEW IN")}</span>}
        {product.photoKey ? <picture>{!failed&&<source media="(max-width: 600px)" srcSet={publicPhotoUrl(product.photoKey,'cardSmall',product.photoUrls)}/>}<img src={failed?.src??publicPhotoUrl(product.photoKey,'card',product.photoUrls)} ref={image=>{if(image?.complete&&image.naturalWidth===0)recoverCardPhoto(image)}} onError={event=>recoverCardPhoto(event.currentTarget)} alt="" width="600" height="750" loading="lazy" decoding="async"/></picture> : <span className="product-photo-empty">{t("ELITE.VTG")}</span>}
      </div>;
  const info=<div className="product-info">
        <div className="product-card-meta">
          {product.brand && <p className="product-brand">{brandLabel(product.brand)}</p>}
          <p className="product-card-size">{t("Size ")}{sizes.length ? sizes.join(' / ') : t('belum tercantum')}</p>
        </div>
        <h2>{product.name}</h2>
        <ProductPrice product={product} campaign={campaign} now={Math.max(now,campaignNow??now)}/>
        <p className="product-card-condition" aria-label={t('Kondisi: ') + condition}>{condition}</p>
      {!sold&&orderingLocked(product,now)&&<p className="product-card-schedule">{t("Buka ")}{scheduleLabel(product.orderableAt!)}</p>}</div>;
  const shownColors=showAllColors?selection.colors:selection.colors.slice(0,4);
  return <article className={'product-card'+(multiColor?' product-card-colors':'')+(sold?' product-sold':'')}>
    <a className="product-card-link" href={href} onClick={onNavigate} aria-label={multiColor?t('Lihat ')+parent.name+(selection.selectedId?' · '+product.color:''):undefined}>
      {image}{!multiColor&&info}
    </a>
    {multiColor&&<>
      <fieldset className="catalog-color-selector">
        <legend className="sr-only">{t("Warna ")}{parent.name}</legend>
        <div className="catalog-color-swatches">
          {shownColors.map(variant=>{
            const available=selection.available.some(color=>color.id===variant.id);
            return <button key={variant.id} type="button" className="color-swatch" disabled={!available} aria-label={variant.name+(available?'':' · Tidak tersedia')} title={variant.name+(available?'':' · Tidak tersedia')} aria-pressed={selection.selectedId===variant.id} onClick={()=>{setColor(variant.id);track('product_color_selected',{productId:parent.id,variantId:variant.id});}}>
              <span style={{backgroundColor:variant.hex}}>{variant.swatchType==='IMAGE'&&variant.swatchImage&&<img src={publicPhotoUrl(variant.swatchImage,'thumb',product.photoUrls)} alt="" width={22} height={22} loading="lazy"/>}</span>
            </button>;
          })}
          {!showAllColors&&selection.colors.length>4&&<button type="button" className="catalog-more-colors" aria-label={t('Tampilkan ')+(selection.colors.length-4)+t(' warna lainnya')} onClick={()=>setShowAllColors(true)}>{t("+")}{selection.colors.length-4}</button>}
        </div>
        <p className="catalog-color-caption"><span>{t("Color — ")}{product.color}</span><span>{orderingLocked(parent,now)?0:selection.available.length} {t("Colours Available")}</span></p>
      </fieldset>
      <a className="product-card-info-link" href={href} onClick={onNavigate}>{info}</a>
    </>}
    <WishlistButton product={multiColor?product:parent} compact/>
    <ProductShare product={multiColor&&selection.selectedId?product:parent} compact/>
  </article>;
}
