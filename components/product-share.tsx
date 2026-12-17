'use client';
import {useI18n} from '@/components/i18n';

import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,MessageCircle,Link as LinkIcon,Ellipsis,X,Download,Share2} from 'lucide-react';
import {Drawer,DrawerTrigger,DrawerContent,DrawerTitle,DrawerDescription,DrawerClose} from './ui/drawer';
import {performProductShare,productShareUrl,whatsappShareUrl,copyProductLink,shareStoryFile} from '@/modules/catalog/product-share';
import type {Product} from '@/modules/catalog/catalog-types';
import {track} from '@/modules/analytics/client';

function InstagramIcon(){return <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".75" fill="currentColor" stroke="none"/></svg>;}
type Story={file:File;url:string;copied:boolean;canShare:boolean};
export function ProductShare({product,admin=false,compact=false}:{product:Product;admin?:boolean;compact?:boolean}){const {t}=useI18n();
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[preparingStory,setPreparingStory]=useState(false),[notice,setNotice]=useState(''),[manual,setManual]=useState(false),[story,setStory]=useState<Story|null>(null);
 const pending=useRef(false),asset=useRef<Story|null>(null),generation=useRef(0);
 const storyKey=JSON.stringify([product.id,product.name,product.brand,product.price,product.salePrice,product.discountTitle,product.saleColorsShared,product.photoKey,product.photoKeys,product.groups.map(g=>[g.qty,g.fits,g.price,g.salePrice,g.discountTitle])]);
 useEffect(()=>{setStory(null);setNotice('');setManual(false);return()=>{generation.current++;if(asset.current)URL.revokeObjectURL(asset.current.url);asset.current=null;}},[storyKey]);
 if(product.status!=='published')return null;
 const url=productShareUrl(product),copy=()=>navigator.clipboard?.writeText?copyProductLink(product,value=>navigator.clipboard.writeText(value)):Promise.resolve(false);
 const record=(method:string)=>track('product_share_'+method,{productId:product.id,productName:product.name,shareMethod:method});
 function changeOpen(value:boolean){setOpen(value);if(value){record('opened');setNotice('');setManual(false);}}
 async function copyLink(){if(pending.current)return;record('copy_link');const copied=await copy();setNotice(copied?'Link copied':'Pilih dan salin product link.');setManual(!copied);if(story)setStory(value=>value?{...value,copied}:value);}
 async function more(){if(pending.current)return;pending.current=true;setBusy(true);record('more');
  try{const result=await performProductShare(product,{...(typeof navigator.share==='function'?{share:data=>navigator.share(data)}:{}),...(navigator.clipboard?.writeText?{copy:value=>navigator.clipboard.writeText(value)}:{})});if(result==='copy_link')setNotice('Link copied');else if(result==='manual_copy'||result==='copy_fallback'){setManual(true);setNotice('Gunakan Copy Link atau salin product link.');}}
  finally{pending.current=false;setBusy(false);}
 }
 function fileAdapter(){return {canShare:(data:{files:File[]})=>typeof navigator.canShare==='function'&&navigator.canShare(data),...(typeof navigator.share==='function'?{share:(data:{files:File[];title:string})=>navigator.share(data)}:{})};}
 async function instagram(){if(pending.current)return;pending.current=true;setBusy(true);setPreparingStory(true);setNotice('Preparing Story image…');record('instagram_story');const token=generation.current;
  // Start clipboard access in the click gesture; never claim success on denied permission.
  const copying=copy();
  try{let file=asset.current?.file;if(!file){const {generateStoryCard}=await import('@/modules/catalog/story-card');file=await generateStoryCard(product);}
   const copied=await copying;if(token!==generation.current)return;
   let supported=false;try{supported=typeof navigator.share==='function'&&typeof navigator.canShare==='function'&&navigator.canShare({files:[file]})}catch{}
   const value:Story={file,url:asset.current?.url||URL.createObjectURL(file),copied,canShare:supported};asset.current=value;setStory(value);setManual(!copied);
   setNotice(copied?"Story image ready. Product link copied. Add it using Instagram's Link sticker.":"Story image ready. Copy the product link to add Instagram's Link sticker.");
   // Generation ends here. Opening the device share sheet needs its own click,
   // so an unsupported/pending native share cannot keep the generator disabled.
  }catch(e){if(token===generation.current)setNotice((e as Error).message||'Story image belum dapat disiapkan. Gunakan Copy Link.');}
  finally{pending.current=false;setBusy(false);setPreparingStory(false);}
 }
 async function shareReadyStory(){if(!story||pending.current)return;pending.current=true;setBusy(true);try{const result=await shareStoryFile(story.file,product.name,fileAdapter());if(result==='fallback')setNotice('Open the photo and use your device’s image-saving options, or choose Download JPG.');else if(result==='cancelled')setNotice('Save/share menu closed. You can try again or open the photo.');else setNotice('To keep the photo in your gallery, choose Save Image / Save to Photos in the device menu if available.');}finally{pending.current=false;setBusy(false);}}
 return <div className={compact?"product-share product-share-card":"product-share"}><Drawer open={open} onOpenChange={changeOpen} autoFocus><DrawerTrigger asChild><button className="product-share-button product-share-entry" type="button" aria-label={t("Share product")}><ArrowUpRight size={20} strokeWidth={1.5}/>{!compact&&(admin?'Share Product':'Share')}</button></DrawerTrigger><DrawerContent className="elite-share-sheet"><header><DrawerTitle>{t("Share this piece")}</DrawerTitle><DrawerClose asChild><button className="elite-share-close" aria-label={t("Close share")} type="button"><X size={20} strokeWidth={1.5}/></button></DrawerClose></header><DrawerDescription className="sr-only">{t("Share this product to your Story, send it to a friend, or copy its link.")}</DrawerDescription><div className="elite-share-actions"><button type="button" disabled={busy} aria-busy={preparingStory} onClick={()=>void instagram()}><span><InstagramIcon/></span>{preparingStory?t('Preparing Story…'):t('Instagram Story')}</button><a href={whatsappShareUrl(product)} target="_blank" rel="noopener noreferrer" onClick={()=>record('whatsapp')}><span><MessageCircle size={23} strokeWidth={1.5}/></span>{t("WhatsApp")}</a><button type="button" disabled={busy} onClick={()=>void copyLink()}><span><LinkIcon size={22} strokeWidth={1.5}/></span>{t("Copy Link")}</button><button type="button" disabled={busy} onClick={()=>void more()}><span><Ellipsis size={24} strokeWidth={1.5}/></span>{t("More")}</button></div>{notice&&<p className="elite-share-notice" role="status" aria-live="polite">{notice}</p>}{story&&<div className="elite-story-ready"><img src={story.url} alt={'ELITE.VTG Story card — '+product.name} width={1080} height={1920}/><div>{story.canShare&&<button className="elite-story-action" type="button" disabled={busy} onClick={()=>void shareReadyStory()}><Share2 size={16}/>{t("Save / share photo")}</button>}<a className="elite-story-action" href={story.url} target="_blank" rel="noopener noreferrer"><ArrowUpRight size={16}/>{t("Open photo")}</a><a className="elite-story-action" href={story.url} download={story.file.name}><Download size={16}/>{t("Download JPG")}</a><p>{story.canShare?t('Choose Save Image / Save to Photos in the device menu if available, or choose Instagram to share.'):t('Open the photo, then touch and hold it to see your device’s save options.')} {t("Download JPG saves a file to your browser’s download location. Add the product link using Instagram’s Link sticker.")}</p></div></div>}{manual&&<input className="product-share-manual" aria-label={t("Product link")} readOnly value={url} onFocus={e=>e.currentTarget.select()}/>}</DrawerContent></Drawer>{admin&&<button className="product-share-button admin-copy-product" type="button" onClick={()=>void copyLink()}><LinkIcon size={15}/>{t("Copy Product Link")}</button>}{!open&&notice&&<span className="product-share-notice" role="status">{notice}</span>}{!open&&manual&&<input className="product-share-manual" aria-label={t("Product link")} readOnly value={url} onFocus={e=>e.currentTarget.select()}/>}</div>;
}
