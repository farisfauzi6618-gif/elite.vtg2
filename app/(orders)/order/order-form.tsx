"use client";
import {requestShipping,ShippingTimeoutError,SHIPPING_WAIT_HINT_MS} from '@/modules/order/shipping-request';
import type {CheckoutFrictionReason} from '@/modules/analytics/checkout-friction';
import {CheckoutProductSummary} from '@/components/checkout-product-summary';
import {PaymentMethodChoice} from '@/components/payment-method-choice';
import {checkoutMessage,recipientErrors,draftKey,readDraft,writeDraft,newRequestKey,DRAFT_TTL,type CheckoutPreview,type Recipient} from '@/modules/order/checkout-ux';
import {ReserveOrderPanel} from '@/components/reserve-order-panel';
import {protectionGoodsValue} from '@/modules/order/shipping-protection-types';
import {PaymentRecoveryLink} from '@/components/payment-recovery-link';
import {minimumReserveDeposit,reserveDurationLabel,RESERVE_POLICY_VERSION,RESERVE_TERMS} from '@/modules/order/reserve-types';
import {progressLabels,progressStatus,type ProgressStatus} from '@/modules/order/order-progress';
import {track} from "@/modules/analytics/client";
import {invalidateCustomer} from "@/modules/catalog/customer-request";
/* eslint-disable @next/next/no-img-element -- Preserve QRIS and private proof previews. */
import {usePurchaseBenefit,PurchaseBenefit} from "@/components/purchase-benefit";
import {useRewardQuote,RewardSelection} from "@/components/elite-rewards";
import {CustomerAccount} from "@/components/customer-account";
import {WHATSAPP_URL} from "@/components/customer-support";
import { BrandLogo } from "@/components/brand-logo";
import Link from "next/link";
import { useEffect,useEffectEvent,useRef,useState,type FormEvent } from "react";
import { ArrowRight,CheckCircle2,Copy,Download,FileCheck2,LockKeyhole,Package,Upload,ReceiptText,RefreshCw,Truck,Plus,Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Combobox,ComboboxInput,ComboboxContent,ComboboxList,ComboboxItem,ComboboxEmpty } from "@/components/ui/combobox";
import { copyText } from "@/modules/order/clipboard";
import { preparePaymentProof } from "@/modules/order/payment-proof";
import { dateLabel,rupiah,invoiceText,type Order } from "@/modules/order/order-types";
import { quoteServiceName,shippingCollect,shippingPayable,shippingDescription,type ShippingPayment,type ShippingLocation,type ShippingQuote } from "@/modules/order/shipping-types";
import { MAX_ORDER_ITEMS,normalizeOrderItems,orderItems,orderShippingGrams } from "@/modules/order/order-items";
import { PaymentPanel } from "./payment-panel";
import { paymentMethodLabel,paymentStatusLabel,storedPaymentMethod,type PaymentConfig,type PaymentMethod } from "@/modules/order/payment-types";
import { TrackingCard } from "../tracking-card";
import { prefetchCatalogSelection,resumeCatalogSelection,catalogReturnHref,recoverSubmittedOrder,resumeMemberInvoice,type CatalogSelection } from "@/modules/order/checkout-session";
const blank={name:"",phone:"",address:"",postcode:"",item:"",itemAmount:""};
async function request<T>(path:string,init?:RequestInit):Promise<T>{try{const r=await fetch(path,init);const v=await r.json() as {error?:string};if(!r.ok||v.error)throw new Error(v.error||"Permintaan belum berhasil.");return v as T}catch(error){throw new Error(checkoutMessage(error))}}

export default function OrderForm({initialCatalogPending=false}:{initialCatalogPending?:boolean}){
 const {promotion,customer,loading:promotionLoading}=usePurchaseBenefit();
 const [previewItems,setPreviewItems]=useState<CheckoutPreview[]>([]),[checkoutId,setCheckoutId]=useState(''),[paymentChoice,setPaymentChoice]=useState<PaymentMethod>('bca_transfer'),[initialized,setInitialized]=useState(false),[resumeReady,setResumeReady]=useState(true),[draftReady,setDraftReady]=useState(false),[prefilled,setPrefilled]=useState(false),[fieldErrors,setFieldErrors]=useState<Partial<Record<keyof Recipient|'destination',string>>>({});
 const submitFlight=useRef(false),requestKey=useRef(''),draftScope=useRef(''),actorScope=useRef<string|null>(null),dirty=useRef(new Set<string>()),discardDraft=useRef(false);
 const [postStatus,setPostStatus]=useState<ProgressStatus>('PAYMENT_RECEIVED');
 const [rewardChoice,setRewardChoice]=useState("auto");
 const [requestedInvoice,setRequestedInvoice]=useState(""),[invoiceId,setInvoiceId]=useState(""),[cancelPrompt,setCancelPrompt]=useState(false);
 const [form,setForm]=useState(blank),[consent,setConsent]=useState(false),[config,setConfig]=useState<{ready:boolean;shippingProtection?:boolean;payment:PaymentConfig;defaultGrams?:number}|null>(null),[order,setOrder]=useState<Order|null>(null),[step,setStep]=useState(1),[busy,setBusy]=useState(false),[error,setError]=useState(""),[info,setInfo]=useState(""),[file,setFile]=useState<File|null>(null),[preview,setPreview]=useState("");
 const [query,setQuery]=useState(""),[locations,setLocations]=useState<ShippingLocation[]>([]),[destination,setDestination]=useState<ShippingLocation|null>(null),[quote,setQuote]=useState<ShippingQuote|null>(null),[searching,setSearching]=useState(false),[quoting,setQuoting]=useState(false),[shippingError,setShippingError]=useState(""),[shippingSlow,setShippingSlow]=useState(false),[refresh,setRefresh]=useState(0),[expired,setExpired]=useState(false);
 const [shippingPayment,setShippingPayment]=useState<ShippingPayment>('prepaid');
 const [preparingProof,setPreparingProof]=useState(false),[proofNote,setProofNote]=useState("");
 const [reserveMode,setReserveMode]=useState(false),[deposit,setDeposit]=useState<string|null>(null),[reserveLines,setReserveLines]=useState<CatalogSelection['lines']>([]),[reserveAuthorization,setReserveAuthorization]=useState('');
 const [catalogToken,setCatalogToken]=useState(""),[linked,setLinked]=useState(initialCatalogPending),[catalogLoading,setCatalogLoading]=useState(initialCatalogPending);
 const [paymentAssetFailed,setPaymentAssetFailed]=useState(false);
 const method=storedPaymentMethod(order?.payment_method);
 const selectedAvailable=!!(config?.payment&&(method==="bca_transfer"?config.payment.bca:config.payment.qris&&!paymentAssetFailed));
 useEffect(()=>{if(!config?.ready||catalogLoading)return;if(step===1&&!linked)track('checkout_started',{manual:true},'manual-checkout');if(step===2&&order)track('payment_reached',{},'payment:'+order.id)},[step,order?.id,config,catalogLoading,linked]);
 const recordShippingFriction=useEffectEvent((reason:CheckoutFrictionReason)=>friction(reason));
 const paymentSection=useRef<HTMLElement|null>(null),revealPayment=useRef(false);
 const invalidFieldToFocus=useRef<string|null>(null);
 // Keep navigation within the expanded payment section; never reset the page to its top.
 useEffect(()=>{
  if(step===1||!revealPayment.current)return;
  revealPayment.current=false;
  const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  paymentSection.current?.focus({preventScroll:true});
  paymentSection.current?.scrollIntoView({block:'nearest',behavior:reduceMotion?'instant':'smooth'});
 },[step]);
 useEffect(()=>{
  const selector=invalidFieldToFocus.current;
  if(!selector)return;
  invalidFieldToFocus.current=null;
  // Wait until the field's error is present before moving focus to it.
  document.querySelector<HTMLElement>(selector)?.focus();
 },[fieldErrors]);
 const proofSequence=useRef(0);
 const quoteSequence=useRef(0);
 const [itemNames,setItemNames]=useState<string[]>([""]),[quotes,setQuotes]=useState<ShippingQuote[]>([]);
 const weight=String(orderShippingGrams(Math.max(1,itemNames.length))/1000);
 const goods=Number(form.itemAmount);
 const rewards=useRewardQuote(step===1&&!catalogLoading&&goods>0&&(linked||goods>=1000)?(linked&&catalogToken?{context:'checkout',catalogToken,choice:rewardChoice,phone:form.phone,...(quote?{quoteId:quote.id,postcode:form.postcode,shippingPayment}:{})}:!linked?{context:'manual',itemAmount:goods,choice:rewardChoice,phone:form.phone,...(quote?{quoteId:quote.id,postcode:form.postcode,shippingPayment}:{})}:null):null);

 useEffect(()=>{
  let active=true;const selectionController=new AbortController();
  async function init(){
   const params=new URLSearchParams(window.location.search),token=params.get('catalog')||'',newManual=!token&&params.get('manual')==='baru';
   const requested=params.get('reward');if(requested&&/^[a-zA-Z0-9_-]{1,100}$/.test(requested))setRewardChoice(requested);
   if(token){setLinked(true);setCatalogLoading(true)}else setCheckoutId(crypto.randomUUID());
   try{
    const accountInvoice=params.get('invoice'),reserveInvoice=params.get('reserveInvoice'),reserveCap=/^[a-f0-9]{64}$/.test(window.location.hash.slice(1))?window.location.hash.slice(1):'';if(reserveCap)setReserveAuthorization(reserveCap);if(accountInvoice)setRequestedInvoice(accountInvoice);
    // Start selection as soon as the existing invoice is known, without waiting for
    // configuration. Never issue an extra quote when resuming the same invoice.
    let selectionPreview:ReturnType<typeof prefetchCatalogSelection>|undefined;
    const invoiceRequest=(accountInvoice?resumeMemberInvoice(accountInvoice,request):fetch(reserveInvoice||reserveCap?'/api/reserve'+(reserveInvoice?'?invoice='+encodeURIComponent(reserveInvoice):''):'/api/order',{headers:reserveCap?{Authorization:'Bearer '+reserveCap}:{}}).then(r=>r.ok?r.json() as Promise<Order>:null)).then(o=>{
     if(active&&token&&(!o||o.catalog_token!==token)&&!accountInvoice&&!reserveInvoice&&!reserveCap)selectionPreview=prefetchCatalogSelection(token,request,selectionController.signal);
     return o;
    });
    const [c,o]=await Promise.all([request<{ready:boolean;shippingProtection?:boolean;payment:PaymentConfig;defaultGrams?:number}>("/api/config"),invoiceRequest]);
    if(!active)return;setConfig(c);setPaymentChoice(c.payment.defaultMethod??'bca_transfer');if(accountInvoice)window.history.replaceState(null,"","/order");
    if(newManual){discardDraft.current=true;await request("/api/order",{method:"DELETE"});return;}
    if(o){
     setReserveMode(o.order_type==='reserve');
     setRewardChoice(o.discount_voucher_id||(o.discount_amount?'first-purchase-5':'none'));
     setPaymentChoice(storedPaymentMethod(o.payment_method));setInvoiceId(o.status==='awaiting_proof'?o.id:'');setOrder(o);setLinked(!!o.catalog_checkout_id);setCatalogToken(o.catalog_token||'');setItemNames(orderItems(o));setQuotes(o.quote?[o.quote]:[]);
     setForm({name:o.name,phone:o.phone,address:o.address,postcode:o.postcode,item:o.item,itemAmount:o.item_subtotal!=null?String(o.item_subtotal):o.item_amount!=null?String(o.item_amount):""});
     if(o.quote){setShippingPayment(o.quote.paymentMode??'prepaid');setDestination(o.quote.destination);setQuery(o.quote.destination.label);setQuote(o.quote)}
     setPostStatus(progressStatus(o));setResumeReady(o.order_type==='reserve'||o.status!=='awaiting_proof');setConsent(true);setStep(o.status==='awaiting_proof'?2:3);
    }
    if(token&&(!o||o.catalog_token!==token)){
     const q=await resumeCatalogSelection(token,o,request,selectionPreview);
     if(!active)return;
     setRewardChoice(requested&&/^[a-zA-Z0-9_-]{1,100}$/.test(requested)?requested:'auto');setOrder(null);setStep(1);setLinked(true);setCatalogToken(token);setConsent(false);setShippingPayment('prepaid');setQuote(null);setQuotes([]);setExpired(false);
     setCheckoutId(q.id??'');setPreviewItems(q.preview??[]);setReserveMode(q.orderType==='reserve');if(q.orderType==='reserve'){setReserveLines(q.lines);setDeposit(null)}
     setItemNames(q.lines.flatMap(l=>Array.from({length:l.quantity},()=>l.name+' · '+l.label)));
     setForm(f=>({...f,itemAmount:String(q.amount)}));
    }
   }catch(e){if(active){setError((e as Error).message)}}
   finally{if(active){setCatalogLoading(false);setInitialized(true)}}
  }
  void init();return()=>{active=false;selectionController.abort()};
 },[]);
 useEffect(()=>{if(!file){setPreview("");return;}const u=URL.createObjectURL(file);setPreview(u);return()=>URL.revokeObjectURL(u);},[file]);
 useEffect(()=>()=>{proofSequence.current++;},[]);
 useEffect(()=>{
  if(step!==1||destination){setSearching(false);return;}
  const q=query.trim();if(q.length<3||(!/[\p{L}]/u.test(q)&&!/^\d{5}$/.test(q))){setLocations([]);setSearching(false);return;}
  let active=true;const controller=new AbortController();setSearching(true);setShippingError("");setShippingSlow(false);
  const hint=setTimeout(()=>{if(active)setShippingSlow(true)},SHIPPING_WAIT_HINT_MS);
  const timer=setTimeout(()=>{requestShipping<{locations:ShippingLocation[]}>({action:"search",query:q},controller.signal).then(v=>{if(active)setLocations(v.locations);}).catch(e=>{if(active){setLocations([]);setShippingError(e.message);if(e instanceof ShippingTimeoutError)recordShippingFriction('shipping_search_timeout');}}).finally(()=>{clearTimeout(hint);if(active){setSearching(false);setShippingSlow(false)}});},450);
  return()=>{active=false;clearTimeout(timer);clearTimeout(hint);controller.abort();};
 },[query,destination,step,refresh]);
 useEffect(()=>{
  if(step!==1||!destination)return;
  const seq=++quoteSequence.current,grams=Math.round(Number(weight)*1000);let active=true;
  setQuote(null);setQuotes([]);setExpired(false);setShippingError("");
  if(catalogLoading||!itemNames.length){setQuoting(false);return;}
  if(!Number.isFinite(grams)||grams<100||grams>30000){setQuoting(false);setShippingError("Isi berat paket antara 0,1 dan 30 kg.");return;}
  const controller=new AbortController();setQuoting(true);setShippingSlow(false);
  const hint=setTimeout(()=>{if(active&&seq===quoteSequence.current)setShippingSlow(true)},SHIPPING_WAIT_HINT_MS);
  const timer=setTimeout(()=>{requestShipping<{quotes:ShippingQuote[]}>({action:"rates",destinationId:destination.id,grams,quantity:itemNames.length,itemAmount:goods,rewardChoice:reserveMode?'none':rewardChoice,...(linked?{catalogToken}:{})},controller.signal).then(({quotes:list})=>{if(active&&seq===quoteSequence.current){setQuotes(list);setQuote(list[0]||null);if(!list.length)setShippingError('Layanan pengiriman belum tersedia untuk tujuan ini. Coba lagi atau hubungi ELITE.VTG.');}}).catch(e=>{if(active&&seq===quoteSequence.current){setShippingError(e.message);if(e instanceof ShippingTimeoutError)recordShippingFriction('shipping_quote_timeout');}}).finally(()=>{clearTimeout(hint);if(active&&seq===quoteSequence.current){setQuoting(false);setShippingSlow(false)}});},300);
  return()=>{active=false;clearTimeout(timer);clearTimeout(hint);controller.abort();};
 },[destination,weight,refresh,step,catalogLoading,catalogToken,linked,config?.shippingProtection?goods:0,config?.shippingProtection?rewardChoice:'',config?.shippingProtection?customer?.identity:'',config?.shippingProtection?reserveMode:false]);
 useEffect(()=>{if(!quote){setExpired(false);return;}const ms=quote.expiresAt-Date.now();if(ms<=0){setExpired(true);return;}setExpired(false);const timer=setTimeout(()=>setExpired(true),ms);return()=>clearTimeout(timer);},[quote]);
 useEffect(()=>{if(customer&&step===1)setForm(f=>({...f,name:f.name||customer.name,phone:f.phone||customer.phone||''}))},[customer,step]);
 const field=(k:keyof typeof form,v:string)=>{dirty.current.add(k);setFieldErrors(errors=>({...errors,[k]:undefined}));setForm(f=>({...f,[k]:v}))};
 function invalidate(){setShippingSlow(false);quoteSequence.current++;setQuote(null);setQuotes([]);setQuoting(false);setExpired(false);}
 function resizeItems(count:number){if(!Number.isSafeInteger(count)||count<1||count>MAX_ORDER_ITEMS)return;setItemNames(names=>Array.from({length:count},(_,index)=>names[index]||""));}
 function nameItem(index:number,value:string){setItemNames(names=>names.map((name,i)=>i===index?value:name));}
 const serviceSelect=(id:string)=>quotes.length===1?<p className="shipping-service-name">{quoteServiceName(quotes[0])}</p>:<label className="service-choice" htmlFor={id}>Layanan pengiriman<select id={id} value={quote?.id||""} onChange={e=>{setQuote(quotes.find(q=>q.id===e.target.value)||null);setError("");}}>{quotes.map(q=><option key={q.id} value={q.id}>{quoteServiceName(q)} — {rupiah(q.amount)}{q.etd?` · ${q.etd}`:""}</option>)}</select><small>{quotes.length===1?"Hanya layanan ini yang tersedia untuk tujuan dan berat paket Anda.":"Pilih layanan yang sesuai. Ongkir dan total mengikuti pilihan Anda."}</small></label>;
 function editQuery(v:string){setQuery(v);setDestination(null);setLocations([]);field("postcode","");setShippingError("");invalidate();}
 function selectLocation(l:ShippingLocation|null){dirty.current.add('destination');setFieldErrors(errors=>({...errors,destination:undefined}));if(!l){editQuery("");return;}invalidate();setDestination(l);setQuery(l.label);setLocations([l]);field("postcode",l.postalCode);}
 const actorIdentity=customer?.identity??'guest',actorName=customer?.name??'',actorPhone=customer?.phone??'',memberSession=!!customer;
 useEffect(()=>{
  if(!initialized||promotionLoading||step!==1)return;
  let active=true;
  void(async()=>{
   const actor=actorIdentity,selection=catalogToken||'manual',digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(selection+':'+actor))),b=>b.toString(16).padStart(2,'0')).join(''),key=draftKey(digest,memberSession?'member':'guest');if(!active)return;setDraftReady(false);
   if(actorScope.current!==null&&actorScope.current!==actor){try{sessionStorage.removeItem(draftScope.current)}catch{}dirty.current.clear();requestKey.current=newRequestKey();setForm(f=>({...f,name:actorName,phone:actorPhone,address:'',postcode:''}));setDestination(null);setQuery('');invalidate();setPrefilled(false)}
   actorScope.current=actor;draftScope.current=key;let saved=null;try{if(discardDraft.current)sessionStorage.removeItem(key);else saved=readDraft(sessionStorage,key)}catch{}discardDraft.current=false;
   requestKey.current=saved?.requestKey||requestKey.current||newRequestKey();
   if(saved&&(!order||saved.editingInvoice===order.id)){const recipient=saved.recipient;setForm(f=>({...f,...Object.fromEntries(Object.entries(recipient).filter(([key])=>!dirty.current.has(key)))}));if(!dirty.current.has('destination')){setDestination(saved.destination);setQuery(saved.destination?.label||recipient.postcode)}setShippingPayment(saved.shippingPayment);setPaymentChoice((saved.paymentMethod==='bca_transfer'?config?.payment.bca:config?.payment.qris)?saved.paymentMethod:config?.payment.defaultMethod??'bca_transfer');if(!linked&&saved.manual&&Array.isArray(saved.manual.items)&&saved.manual.items.length>=1&&saved.manual.items.length<=20&&saved.manual.items.every((name:unknown)=>typeof name==='string'&&name.length<=300)){setItemNames(saved.manual.items);setForm(f=>({...f,itemAmount:saved.manual!.amount}))}if(!linked&&saved.flowId&&/^[a-f0-9-]{36}$/.test(saved.flowId))setCheckoutId(saved.flowId);if(reserveMode&&saved.deposit)setDeposit(saved.deposit)}
   else if(memberSession&&!order){try{const value=await request<{recipient:(Recipient&{destination:ShippingLocation|null})|null}>('/api/customer/checkout');if(!active)return;const recipient=value.recipient;if(recipient){setForm(f=>({...f,...Object.fromEntries(['name','phone','address','postcode'].filter(key=>!dirty.current.has(key)).map(key=>[key,recipient[key as keyof Recipient]]))}));if(!dirty.current.has('destination')){setDestination(recipient.destination);setQuery(recipient.destination?.label||recipient.postcode)}setPrefilled(true)}}catch{/* Optional prefill must not prevent guest/member checkout. */}}
   if(active)setDraftReady(true);
  })().catch(()=>{if(active){if(!requestKey.current)requestKey.current=newRequestKey();setDraftReady(true)}});
  return()=>{active=false};
 },[initialized,promotionLoading,actorIdentity,actorName,actorPhone,memberSession,catalogToken,step,config,order,linked,reserveMode]);
 useEffect(()=>{if(!draftReady||step!==1||!draftScope.current)return;const timer=setTimeout(()=>{try{writeDraft(sessionStorage,draftScope.current,{recipient:{name:form.name,phone:form.phone,address:form.address,postcode:form.postcode},destination,shippingPayment,paymentMethod:paymentChoice,requestKey:requestKey.current,flowId:checkoutId,...(order?{editingInvoice:order.id}:{}),...(!linked?{manual:{items:itemNames,amount:form.itemAmount}}:{}),...(reserveMode&&deposit?{deposit}:{}),expiresAt:Date.now()+DRAFT_TTL})}catch{}},200);return()=>clearTimeout(timer)},[draftReady,step,form,destination,shippingPayment,paymentChoice,itemNames,deposit,checkoutId,linked,reserveMode,order]);
 useEffect(()=>{if(error)document.querySelector<HTMLElement>('.notice.error[role="alert"]')?.focus()},[error]);
 // An unfinished edit must not reveal the saved, outdated amount after refresh.
 useEffect(()=>{if(!initialized||promotionLoading||step!==2||!order||reserveMode)return;let active=true;void(async()=>{const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode((catalogToken||'manual')+':'+actorIdentity))),b=>b.toString(16).padStart(2,'0')).join('');let saved=null;try{saved=readDraft(sessionStorage,draftKey(digest,memberSession?'member':'guest'))}catch{}if(active){if(saved?.editingInvoice===order.id){setConsent(false);setStep(1)}setResumeReady(true)}})().catch(()=>{if(active)setResumeReady(true)});return()=>{active=false}},[initialized,promotionLoading,step,order,catalogToken,actorIdentity,memberSession,reserveMode]);
 function editOrder(){if(busy||preparingProof)return;proofSequence.current++;setPreparingProof(false);setFile(null);setProofNote('');setConsent(false);setInfo('');setError('');requestKey.current=newRequestKey();setStep(1)}
 const selectedQuote=quote?{...quote,paymentMode:shippingPayment}:null,shippingAmount=step>1&&order?(order.shipping_amount??0):rewards.quote?.shipping?.final??(selectedQuote?shippingPayable(selectedQuote):0);
 const campaignSnapshot=step>1?order?.campaign:null,shippingDiscount=campaignSnapshot?.shipping_discount_amount??rewards.quote?.shipping?.discount??0,shippingOriginal=campaignSnapshot?.shipping_original??rewards.quote?.shipping?.original??shippingAmount;
 const protectionFee=step>1&&order?(order.shipping_protection_fee??0):quote?.protection?.fee??0;
 const discount=step>1&&order?(order.discount_amount??0):rewards.quote?.discount??0;
 const rewardLabel=step>1&&order?order.discount_label||'ELITE Reward · Pembelian pertama 5%':rewards.quote?.selected?.label;
 const displaySubtotal=step>1&&order?(order.item_subtotal??goods):rewards.quote?.subtotal??goods;
 const netGoods=step>1&&order?(order.item_amount??goods):rewards.quote?.net??goods;
 const rewardPending=rewards.loading||!rewards.quote;
 const reserveBelowMinimum=reserveMode&&!rewardPending&&netGoods<50000&&goods>=50000;
 const depositMinimum=reserveMode&&netGoods>=50000&&netGoods<=10000000?minimumReserveDeposit(netGoods):null;
 const selectedDeposit=deposit??(depositMinimum==null?'':String(depositMinimum));
 const total=step>1&&order?order.total:quote&&!rewardPending?netGoods+shippingAmount+protectionFee:0;
 const protectedValue=protectionGoodsValue(rewards.quote?.protectionSubtotal??displaySubtotal,rewards.quote?.net??NaN,quote?.protection?.valueBasis);
 const protectionStale=!!quote?.protection&&quote.protection.declaredValue!==protectedValue;
 const lastProtectionRefresh=useRef('');
 useEffect(()=>{
  if(step!==1||!destination||!quote?.protection||quoting||rewards.loading||customer&&!rewards.quote)return;
  if(!protectionStale){lastProtectionRefresh.current='';return;}
  // Retry once per distinct mismatch; a persistent server mismatch keeps an explicit retry action.
  const key=[destination.id,goods,protectedValue,quote.protection.declaredValue,quote.protection.valueBasis].join(':');
  if(lastProtectionRefresh.current!==key){lastProtectionRefresh.current=key;setRefresh(n=>n+1);}
 },[step,destination,quote,quoting,rewards.loading,rewards.quote,customer,protectionStale,protectedValue,goods]);
 const choiceAvailable=paymentChoice==='bca_transfer'?!!config?.payment.bca:!!config?.payment.qris;
 const uxSteps=JSON.stringify(['checkout_viewed',...(destination&&Object.keys(recipientErrors(form)).length===0?['recipient_info_completed']:[]),...(quote&&!expired&&!protectionStale?['shipping_quote_success','shipping_option_selected']:[]),...(quote&&choiceAvailable?['payment_method_selected']:[])]);
 useEffect(()=>{if(step!==1||!draftReady||!checkoutId||catalogLoading)return;const entry=new URLSearchParams(window.location.search).get('entry');track('checkout_progress',{checkoutId,steps:JSON.parse(uxSteps),entry,manual:!linked,flow:reserveMode?'reserve':'normal'},'checkout-ux-v1:'+checkoutId+':'+uxSteps)},[step,draftReady,checkoutId,catalogLoading,reserveMode,uxSteps,linked]);
 const currentQuote=step>1?order?.quote:selectedQuote,collect=shippingCollect(currentQuote),shippingTitle=currentQuote?`Ongkir ${quoteServiceName(currentQuote)}`:'Ongkir J&T';
 const returnHref=order&&typeof window!=="undefined"?catalogReturnHref(order,window.location.search):"/";
 async function checkoutWithoutReserve(){
  if(submitFlight.current)return;
  submitFlight.current=true;setBusy(true);setError('');
  try{
   const lines=reserveLines.map(({productId,groupId,quantity})=>({productId,groupId,quantity}));
   const {url}=await request<{url:string}>('/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({lines})});
   const destination=new URL(url,window.location.origin);
   if(destination.origin!==window.location.origin||destination.pathname!=='/order')throw Error('Checkout belum tersedia. Kembali ke katalog.');
   destination.searchParams.set('reward',rewardChoice);
   window.location.assign(destination.pathname+destination.search);
  }catch(error){setError(checkoutMessage(error));}
  finally{submitFlight.current=false;setBusy(false);}
 }
 function friction(reason:CheckoutFrictionReason){if(checkoutId)track('checkout_friction',{checkoutId,flow:reserveMode?'reserve':'normal',reason},'checkout-friction:'+checkoutId+':'+reason)}
 function inspectRecipient(key:'name'|'phone'|'address'){if(form[key].trim()&&recipientErrors(form)[key])friction(('validation_'+key) as CheckoutFrictionReason)}
 async function next(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(submitFlight.current||rewardPending||reserveBelowMinimum)return;
  const invalid={...recipientErrors(form),...(!destination?{destination:'Pilih kecamatan atau kode pos dari hasil pencarian.'}:{})};
  const firstInvalid=Object.keys(invalid)[0];
  if(firstInvalid)invalidFieldToFocus.current=firstInvalid==='destination'?'#destination':`[name="${firstInvalid}"]`;
  setFieldErrors(invalid);
  if(firstInvalid){for(const key of Object.keys(invalid))friction(key==='destination'?'destination_not_selected':('validation_'+key) as CheckoutFrictionReason);return;}
  if(!e.currentTarget.reportValidity())return;
  if(!quote||expired||quoting||protectionStale||quote.grams!==orderShippingGrams(Math.max(1,itemNames.length))){setError('Pilih tujuan dan cek ulang ongkir sebelum melanjutkan.');return;}
  submitFlight.current=true;setBusy(true);setError('');if(!requestKey.current)requestKey.current=newRequestKey();
  const selectedReward=rewards.quote?.selected;
  const campaign=rewards.quote?.campaignSelection;
  const expectedCampaign=campaign?{id:campaign.id,revision:campaign.revision,productDiscount:campaign.productDiscount,shippingDiscount:campaign.shippingDiscount}:undefined;
  const expectedOrderReward=selectedReward&&selectedReward.discount>0?{discount:selectedReward.discount,voucherId:selectedReward.id}:undefined;
  try{const o=await request<Order>('/api/order',{method:'POST',headers:{'Content-Type':'application/json',...(!reserveMode?{'Idempotency-Key':requestKey.current,'X-Checkout-Flow':checkoutId}:{})},body:JSON.stringify({...form,...normalizeOrderItems({quantity:itemNames.length,items:itemNames}),itemAmount:goods,quoteId:quote.id,shippingPayment,consent,rewardChoice,expectedCampaign,...(reserveMode?{depositAmount:Number(selectedDeposit),expectedReserveDiscount:discount,expectedReserveVoucher:rewards.quote?.selected?.id??null}:{paymentMethod:paymentChoice,expectedOrderReward}),...(linked?{catalogToken}:{})})});
   setOrder(o);setInvoiceId(o.id);setPaymentChoice(storedPaymentMethod(o.payment_method));setPostStatus(progressStatus(o));revealPayment.current=true;setStep(o.status==='awaiting_proof'?2:3);try{sessionStorage.removeItem(draftScope.current)}catch{};
  }catch(error){const message=checkoutMessage(error);setError(message);if(/diskon berubah|reward sudah tidak berlaku/i.test(message)){if(reserveMode)setDeposit(null);invalidateCustomer();window.dispatchEvent(new Event('elite:customer-change'))}if(/Shipping Protection|tarif.*kedaluwarsa|perbarui ongkir/i.test(message)){setShippingError(message);setExpired(true)}}finally{submitFlight.current=false;setBusy(false)}
 }
 async function submit(e:FormEvent){e.preventDefault();if(submitFlight.current)return;if(preparingProof||!selectedAvailable||!order)return;if(!file){setError("Unggah bukti transfer terlebih dahulu.");return;}submitFlight.current=true;setBusy(true);setError("");try{const f=new FormData();f.set("file",file);f.set("paymentMethod",method);const o=await request<Order>("/api/order/proof",{method:"POST",body:f});setOrder(o);setPostStatus(progressStatus(o));revealPayment.current=true;setStep(3);setFile(null);setProofNote("");}catch(e){const saved=await recoverSubmittedOrder(order.id,request);if(saved){setOrder(saved);setPostStatus(progressStatus(saved));revealPayment.current=true;setStep(3);setFile(null);setProofNote("");setInfo("Bukti sudah tersimpan. Pesanan sedang menunggu verifikasi ELITE.VTG.");}else setError(checkoutMessage(e));}finally{submitFlight.current=false;setBusy(false);}}
 async function copy(){if(!order)return;try{await copyText(invoiceText(order,{includeCourier:true}));setInfo("Invoice berhasil disalin.");}catch{setError("Salin tidak tersedia. Gunakan Simpan invoice untuk menyimpan ringkasan.");}}
 async function selectPayment(paymentMethod:PaymentMethod){if(busy||preparingProof)return;setBusy(true);setError("");try{const o=await request<Order>("/api/order",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({paymentMethod})});setOrder(o);setPaymentAssetFailed(false);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function pick(f:File|undefined){if(!f||busy)return;const seq=++proofSequence.current;setError("");setFile(null);setProofNote("");setPreparingProof(true);try{const prepared=await preparePaymentProof(f);if(seq!==proofSequence.current)return;setFile(prepared);setProofNote("Bukti siap diunggah. Pastikan nominal dan detail transaksi terbaca pada pratinjau.");}catch(e){if(seq===proofSequence.current)setError((e as Error).message);}finally{if(seq===proofSequence.current)setPreparingProof(false);}}
 if(requestedInvoice&&error&&!order)return <><header className="site-header"><Link href="/" className="brand"><BrandLogo/></Link><CustomerAccount showOrdersLink={false}/></header><main className="shell tracking-shell"><h1>Pesanan belum dapat dibuka</h1><p className="notice error" role="alert">{error}</p><div className="action-row"><Link className="primary link-button" href="/pesanan">Buka Pesanan saya</Link><Link className="secondary link-button" href="/">Kembali ke katalog</Link></div></main></>;
 return <><header className="site-header"><Link href="/" className="brand"><BrandLogo/><small>CURATED VINTAGE</small></Link><div className="order-header-actions"><CustomerAccount/><span className="header-note"><LockKeyhole size={14}/> ORDER & PEMBAYARAN</span></div></header>
 <main className="shell"><div className="intro"><h1>Pesanan Anda.</h1><p>Lengkapi penerima, konfirmasi pesanan, lalu kirim bukti pembayaran di halaman ini.</p></div>
 {error&&<div className="notice error" tabIndex={-1} role="alert">{error}{linked&&/stok|barang.*(tidak|berubah|habis)|harga.*berubah|pilihan.*berakhir/i.test(error)&&<a className="error-recovery" href="/">Kembali ke katalog untuk memilih ulang</a>}</div>}{info&&<div className="notice success" role="status">{info}</div>}
 <div className="order-grid"><section className="panel main-panel" data-checkout-step={step}>
 {linked&&previewItems.length>0?<CheckoutProductSummary items={previewItems} loading={catalogLoading} editable={step===1}/>:linked&&step===1&&catalogLoading?<CheckoutProductSummary items={[]} loading/>:(linked||step>1&&order)&&<section className="checkout-products" aria-label="Barang pesanan"><h3>Barang pesanan · {itemNames.length}</h3><ol className="item-list">{itemNames.map((name,index)=><li key={index}>{name}</li>)}</ol></section>}
 {step>1&&order&&resumeReady&&<section className="checkout-saved" aria-label="Penerima dan pengiriman"><div className="checkout-saved-heading"><h2>Penerima & pengiriman</h2>{step===2&&!reserveMode&&<Button type="button" className="text-button" onClick={editOrder} disabled={busy||preparingProof}>Ubah</Button>}</div><p><b>{order.name}</b> · {order.phone}</p><p>{order.address}<br/>{order.quote?.destination.label} · {order.postcode}</p><p>{shippingTitle} · {shippingDescription(order.quote,order.shipping_amount||0)}</p></section>}
 {step===1&&<><div className="section-title"><span className="iconbox"><Package size={21}/></span><div><h2>Detail pesanan</h2></div></div>
 {!config?.ready&&<div className="notice setup" role="status">{config?"Pembayaran belum diaktifkan oleh ELITE.VTG. Hubungi penjual untuk melanjutkan.":"Memuat pengaturan pembayaran…"}</div>}
 <PurchaseBenefit promotion={promotion} currentOrderId={order?.id||invoiceId}/><form id="checkout-details" onSubmit={next} noValidate>{reserveMode&&<section className="reserve-checkout"><h2>Reserve {itemNames.length} barang</h2>
 <dl className="reserve-values"><dt>Harga barang</dt><dd>{rupiah(displaySubtotal)}</dd>
 {discount>0&&<><dt>{rewardLabel}</dt><dd>−{rupiah(discount)}</dd><dt>Harga setelah voucher</dt><dd>{rupiah(netGoods)}</dd></>}
 <dt>DP minimum</dt><dd>{depositMinimum!=null&&!rewardPending?rupiah(depositMinimum):"—"}</dd></dl>
 {reserveBelowMinimum?<div className="notice">
  <p>Harga setelah voucher di bawah Rp50.000. Lanjutkan dengan pembayaran penuh untuk memakai voucher.</p>
  <Button type="button" className="secondary" disabled={busy} onClick={()=>void checkoutWithoutReserve()}>Lanjutkan ke checkout reguler</Button>
 </div>:<>
  <label>DP yang dibayar sekarang<input type="number" min={depositMinimum??50000} max={netGoods} step={1} required
   disabled={rewardPending} value={selectedDeposit} onChange={e=>setDeposit(e.target.value)}/></label>
  <p>Sisa setelah DP: {rupiah(Math.max(0,netGoods+shippingAmount+protectionFee-Number(selectedDeposit)))}{!quote&&" · belum termasuk ongkir"}</p>
 </>}
 <p className="help-text">{shippingPayment==='collect'?'Ongkir dibayar ke kurir saat paket tiba.':'Ongkir dibayar saat pelunasan.'} Lunasi dalam {reserveDurationLabel(order?.reservation?.policyVersion??RESERVE_POLICY_VERSION)} setelah DP dikonfirmasi. Batas waktu WIB tampil setelah konfirmasi. {order?.reservation?.policy??RESERVE_TERMS}</p></section>}{prefilled&&<p className="field-help checkout-prefill">Alamat dari pesanan terakhir Anda. Semua isian dapat diubah.</p>}<div className="fields-two"><label>Nama lengkap<input name="name" aria-label="Nama lengkap" autoComplete="shipping name" aria-invalid={!!fieldErrors.name} aria-describedby={fieldErrors.name?"name-error":undefined} required minLength={2} maxLength={120} placeholder="Nama penerima" value={form.name} onBlur={()=>inspectRecipient('name')} onChange={e=>field("name",e.target.value)}/>{fieldErrors.name&&<small id="name-error" className="field-error">{fieldErrors.name}</small>}</label><label>Nomor telepon / WhatsApp<input name="phone" aria-label="Nomor telepon / WhatsApp" type="tel" inputMode="tel" autoComplete="shipping tel" aria-invalid={!!fieldErrors.phone} aria-describedby={fieldErrors.phone?"phone-error":undefined} required minLength={9} maxLength={20} placeholder="08xxxxxxxxxx" value={form.phone} onBlur={()=>inspectRecipient('phone')} onChange={e=>field("phone",e.target.value)}/>{fieldErrors.phone&&<small id="phone-error" className="field-error">{fieldErrors.phone}</small>}</label></div>
 <div className="destination-field"><label htmlFor="destination">Kecamatan / kota / kode pos</label><Combobox items={locations} value={destination} inputValue={query} filter={null} itemToStringLabel={l=>l.label} isItemEqualToValue={(a,b)=>a.id===b.id} onInputValueChange={(v,details)=>{if(details.reason==="input-change"||details.reason==="clear-press")editQuery(v);}} onValueChange={selectLocation}>
 <ComboboxInput id="destination" aria-invalid={!!fieldErrors.destination} autoComplete="off" placeholder="Cari kecamatan atau kode pos" showTrigger={false} showClear aria-describedby={fieldErrors.destination?'destination-error destination-help':'destination-help'} className="destination-input"/>
 <ComboboxContent className="destination-popup"><ComboboxEmpty>{searching?"Mencari wilayah…":shippingError?"Pencarian wilayah belum dapat dimuat. Coba lagi.":query.trim().length<3?"Ketik minimal 3 huruf atau kode pos 5 angka.":"Wilayah belum ditemukan. Coba nama kota atau kode pos."}</ComboboxEmpty><ComboboxList>{(l:ShippingLocation)=><ComboboxItem key={l.id} value={l}><span><b>{l.village}, {l.district}</b><small>{l.city}, {l.province} · {l.postalCode}</small></span></ComboboxItem>}</ComboboxList></ComboboxContent></Combobox><p id="destination-help" className="field-help">Pilih salah satu hasil pencarian agar ongkir dihitung otomatis.</p>{fieldErrors.destination&&<small id="destination-error" className="field-error">{fieldErrors.destination}</small>}</div>
 <label>Alamat lengkap<textarea name="address" aria-label="Alamat lengkap" autoComplete="shipping street-address" aria-invalid={!!fieldErrors.address} aria-describedby={fieldErrors.address?"address-error":undefined} required minLength={15} maxLength={650} rows={3} placeholder="Jalan, nomor rumah, RT/RW, kelurahan, dan patokan" value={form.address} onBlur={()=>inspectRecipient('address')} onChange={e=>field("address",e.target.value)}/>{fieldErrors.address&&<small id="address-error" className="field-error">{fieldErrors.address}</small>}</label>
 <p className="shipping-auto" aria-live="polite">{destination&&<>Kode pos <span>{form.postcode}</span><span aria-hidden="true"> · </span></>}Berat otomatis <span>{weight} kg</span>{itemNames.length>0&&<> · {itemNames.length} barang</>}</p>
 <div className="shipping-card" aria-live="polite"><div><Truck size={19}/><b>{shippingTitle}</b></div>{quoting?<p>{shippingSlow?"Ongkir masih diperiksa. Jika belum selesai, Anda bisa mencoba lagi.":"Memeriksa layanan dan ongkir…"}</p>:quote?<>{serviceSelect("shipping-service")}<label className="service-choice" htmlFor="shipping-payment">Pembayaran ongkir<select id="shipping-payment" value={shippingPayment} onChange={e=>setShippingPayment(e.target.value as ShippingPayment)}><option value="prepaid">Bayar bersama harga barang</option><option value="collect" disabled={quote.courier==='jne'}>Bayar ke kurir saat paket tiba</option></select></label><strong>{rupiah(quote.amount)}{collect&&<small> · estimasi ongkir di tempat</small>}</strong>{collect&&<p>Harga barang dibayar di website. Ongkir dibayar ke kurir saat paket tiba dan tidak masuk tagihan website. Tarif akhir mengikuti J&T.</p>}<p>{quote.grams/1000} kg{quote.etd?` · Estimasi ${quote.etd}`:""}{expired?" · Tarif perlu diperbarui":""}</p></>:!shippingError&&<p>{destination?"Menunggu tarif untuk tujuan Anda.":"Pilih tujuan untuk melihat layanan dan biaya ongkir."}</p>}{shippingError&&<p className="shipping-error" role="alert">{shippingError}</p>}{destination&&!quoting&&!rewards.loading&&protectionStale&&<p className="shipping-error" role="status">Total berubah. Perbarui ongkir sebelum melanjutkan.</p>}{destination&&(shippingSlow&&quoting||!quoting&&(expired||!!shippingError||protectionStale))&&<Button type="button" className="text-button" onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={15}/>Cek ulang ongkir</Button>}{!destination&&(shippingSlow&&searching||!searching&&!!shippingError)&&<Button type="button" className="text-button" onClick={()=>setRefresh(n=>n+1)}>Ulangi pencarian wilayah</Button>}{!quoting&&shippingError&&<p><a className="text-button" href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">Bantuan ongkir via WhatsApp</a></p>}</div>
 {!linked?<><p className="field-help"><a href="/">Pilih barang dan ukuran dari katalog stok</a></p><div className="items-field"><label htmlFor="quantity">Jumlah barang</label><div className="quantity-control"><Button type="button" className="secondary quantity-button" aria-label="Kurangi jumlah barang" disabled={itemNames.length===1} onClick={()=>resizeItems(itemNames.length-1)}><Minus size={17}/></Button><input id="quantity" name="quantity" type="number" inputMode="numeric" min={1} max={MAX_ORDER_ITEMS} step={1} value={itemNames.length} onChange={e=>resizeItems(Number(e.target.value))}/><Button type="button" className="secondary quantity-button" aria-label="Tambah jumlah barang" disabled={itemNames.length===MAX_ORDER_ITEMS} onClick={()=>resizeItems(itemNames.length+1)}><Plus size={17}/></Button></div><p className="field-help">Isi nama atau kode untuk setiap barang yang dibeli.</p></div>{itemNames.map((name,index)=><label key={index} htmlFor={`item-${index}`}>{itemNames.length===1?"Barang yang dibeli":`Nama barang ${index+1}`}<input id={`item-${index}`} name={`item-${index+1}`} required minLength={2} maxLength={300} placeholder="Contoh: Kemeja vintage / kode A12" value={name} onChange={e=>nameItem(index,e.target.value)}/></label>)}
 <label>{itemNames.length>1?"Harga total barang":"Harga barang"}<span className="money-input"><b>Rp</b><input name="itemAmount" type="number" inputMode="numeric" required min={1000} max={10000000} step={1} placeholder="Harga yang disepakati" value={form.itemAmount} onChange={e=>field("itemAmount",e.target.value)}/></span><small>{itemNames.length>1?`Masukkan harga total ${itemNames.length} barang yang disepakati dengan penjual.`:"Masukkan harga barang yang disepakati dengan penjual."} Ongkir ditambahkan otomatis.</small></label>
</>:null}
 {!reserveMode&&quote&&<PaymentMethodChoice method={paymentChoice} payment={config?.payment} disabled={busy} onSelect={setPaymentChoice}/>}
 {step===1&&promotion?.state==='guest'&&<p className="field-help">Punya voucher pembelian pertama? Masuk dengan akun Anda untuk mengecek diskonnya.</p>}
 <RewardSelection quote={rewards.quote} choice={rewardChoice} onChange={choice=>{setRewardChoice(choice);if(reserveMode)setDeposit(null)}} loading={rewards.loading} error={rewards.error} onRetry={rewards.refresh}/><div className="summary-line"><span>Subtotal barang</span><b>{displaySubtotal>0?rupiah(displaySubtotal):"—"}</b></div>
 {discount>0&&<div className="summary-line discount-line"><span>{rewardLabel}</span><b>−{rupiah(discount)}</b></div>}{quote&&<div className="summary-line"><span>{shippingTitle}</span><b>{collect?'Bayar di tempat':rupiah(shippingOriginal)}</b></div>}{shippingDiscount>0&&<><div className="summary-line discount-line"><span>{campaignSnapshot?.campaign_name??rewards.quote?.selected?.label??'ELITE Shipping Discount'}</span><b>−{rupiah(shippingDiscount)}</b></div><div className="summary-line"><span>Ongkir setelah diskon</span><b>{rupiah(shippingAmount)}</b></div></>}{quote?.protection&&<div className="summary-line"><span>Shipping Protection</span><b>{rupiah(protectionFee)}</b></div>}{quote?.protection&&<p className="field-help protection-copy">Perlindungan barang selama pengiriman.{discount>0&&quote.protection.valueBasis==='before_voucher'&&<> Nilai perlindungan mengikuti harga barang sebelum voucher.</>}</p>}<div className="checkout-total" aria-live="polite"><span>{collect?'Bayar di website':'Total pembayaran'}</span><strong>{quote&&!protectionStale&&(reserveMode||!customer||rewards.quote)?rupiah(total):"—"}</strong><small>{collect?protectionFee?'Harga barang + Shipping Protection · ongkir dibayar ke kurir':'Harga barang · ongkir dibayar ke kurir':`Harga barang ${discount>0?'setelah diskon + ongkir':'+ ongkir'}${protectionFee?' + Shipping Protection':''}`}</small></div>
 {linked&&!reserveMode&&<p className="field-help">Barang belum dikunci. Stok dipastikan saat pembayaran diverifikasi ELITE.VTG.</p>}<label className="consent"><input type="checkbox" required checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>Saya menyetujui data pesanan dan bukti pembayaran dikirim ke ELITE.VTG untuk memproses pembelian.</span></label>
 </form></>}
 <div className="checkout-confirmation"><Button className="primary full" form={step===1?"checkout-details":undefined} type={step===1?"submit":"button"} disabled={!resumeReady||step!==1||busy||!draftReady||!reserveMode&&!choiceAvailable||promotionLoading||rewardPending||reserveBelowMinimum||catalogLoading||!config?.ready||!quote||expired||quoting||protectionStale||(linked&&(!catalogToken||!goods))}>{!resumeReady?"Memulihkan pesanan…":step>1?"Pesanan tersimpan":busy?"Menyimpan…":quoting||!reserveMode&&rewards.loading?"Memperbarui total…":reserveMode?"RESERVE ORDER":"Konfirmasi Pesanan"}{step===1&&<ArrowRight size={18}/>}</Button>{step===1&&!reserveMode&&<p className="field-help">Setelah konfirmasi, lanjutkan pembayaran lalu kirim buktinya.</p>}{step===2&&!reserveMode&&<p className="field-help">Belum dibayar. Transfer sesuai instruksi di bawah, lalu kirim buktinya.</p>}</div>
 <section hidden={step===1||!order||!resumeReady} ref={paymentSection} tabIndex={-1} className="checkout-payment" aria-label={reserveMode?"Pembayaran Reserve":step===2?"Pembayaran pesanan":"Status pesanan"}>
 {step>1&&order?.order_type==='reserve'&&order.reservation&&<ReserveOrderPanel embedded member={!!customer} initial={order} payment={config?.payment} authorization={reserveAuthorization}/>}
 {step===2&&order&&!reserveMode&&<><div className="section-title"><span className="iconbox"><ReceiptText size={21}/></span><div><h2>Instruksi pembayaran</h2><p>{order.id} · Menunggu pembayaran</p></div></div><div className="pay-total">{order.item_amount!=null&&<dl className="payment-reward-breakdown"><div><dt>Subtotal barang</dt><dd>{rupiah(order.item_subtotal??order.item_amount+(order.discount_amount??0))}</dd></div>{!!order.discount_amount&&<div><dt>{order.discount_label||"ELITE Reward · Pembelian pertama 5%"}</dt><dd>−{rupiah(order.discount_amount)}</dd></div>}<div><dt>{shippingTitle}</dt><dd>{shippingDescription(order.quote,order.shipping_amount||0)}</dd></div>{order.campaign&&order.campaign.shipping_discount_amount>0&&<><div><dt>Ongkir awal</dt><dd>{rupiah(order.campaign.shipping_original)}</dd></div><div><dt>{order.campaign.campaign_name}</dt><dd>−{rupiah(order.campaign.shipping_discount_amount)}</dd></div></>}{order.shipping_protection_fee!=null&&<div><dt>Shipping Protection</dt><dd>{rupiah(order.shipping_protection_fee)}</dd></div>}</dl>}<span>{collect?'Bayar di website':'Total pembayaran'}</span><strong>{rupiah(order.total)}</strong></div>
 {!customer?<PaymentRecoveryLink key={order.id} invoice={order.id} disabled={busy||preparingProof}/>:<p className="payment-return-note">Setelah membayar, kembali ke halaman ini dan kirim bukti. Anda juga bisa melanjutkan melalui <Link href="/pesanan">Pesanan saya</Link>.</p>}
 <PaymentPanel compact key={method} order={order} payment={config?.payment} busy={busy||preparingProof} onSelect={selectPayment} onAssetError={()=>setPaymentAssetFailed(true)}/>
 <p className="payment-return-note"><b>Sudah membayar?</b> Pilih bukti di bawah, lalu tekan Kirim bukti pembayaran.</p>
 <form onSubmit={submit}><label className="upload" aria-busy={preparingProof}><Upload size={23}/><strong>{preparingProof?"Menyiapkan gambar…":file?file.name:"Unggah bukti transfer"}</strong><span>JPG, PNG, atau WebP · hingga 20 MB<br/>Gambar besar diperkecil otomatis.</span><input name="proof" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>void pick(e.target.files?.[0])}/></label>{preparingProof&&<p className="proof-status" role="status">Menyiapkan bukti pembayaran. Mohon tunggu sebentar…</p>}{preview&&<img className="proof-preview" src={preview} alt="Pratinjau bukti transfer yang dipilih"/>}{proofNote&&<p className="proof-status" role="status">{proofNote}</p>}<Button className="primary full" type="submit" disabled={busy||preparingProof||!file||!selectedAvailable}>{preparingProof?"Menyiapkan gambar…":busy?"Mengirim pesanan…":"Kirim bukti pembayaran"}<ArrowRight size={18}/></Button></form></>}
 {step===3&&order&&!reserveMode&&<><div className="invoice-heading"><CheckCircle2 size={37}/><h2>{progressLabels[postStatus]}</h2><p>{postStatus==='PAYMENT_RECEIVED'?"Bukti pembayaran sudah tersimpan. Dana akan diverifikasi ELITE.VTG sebelum pesanan diproses.":"Status terbaru pesanan Anda."}</p><a className="secondary link-button full" href={"/lacak?invoice="+encodeURIComponent(order.id)}>Lacak pesanan</a><a className="secondary link-button full" href={returnHref}>Lihat produk lainnya</a></div><div className="status-badge verified"><FileCheck2 size={15}/>{progressLabels[postStatus]}</div>
 <details className="checkout-invoice"><summary>Rincian & invoice · {order.id}</summary><div className="invoice-meta"><span>Nomor invoice<b>{order.id}</b></span><span>Tanggal<b>{dateLabel(order.created_at)}</b></span></div><dl className="invoice-details"><dt>Penerima</dt><dd>{order.name}<br/>{order.phone}</dd><dt>Alamat</dt><dd>{order.address}<br/>{order.quote?.destination.label}<br/>Kode pos {order.postcode}</dd><dt>Jumlah barang</dt><dd>{orderItems(order).length} barang</dd><dt>Barang</dt><dd><ol className="item-list">{orderItems(order).map((name,index)=><li key={index}>{name}</li>)}</ol></dd>{order.item_amount!=null&&<>{order.discount_amount? <><dt>Subtotal barang</dt><dd>{rupiah(order.item_subtotal??order.item_amount+order.discount_amount)}</dd><dt>{order.discount_label||"ELITE Reward · Pembelian pertama 5%"}</dt><dd>−{rupiah(order.discount_amount)}</dd></>:null}<dt>Harga barang{order.discount_amount?' setelah diskon':''}</dt><dd>{rupiah(order.item_amount)}</dd><dt>{shippingTitle}</dt><dd>{shippingDescription(order.quote,order.shipping_amount||0)}</dd>{order.campaign&&order.campaign.shipping_discount_amount>0&&<><dt>Ongkir awal</dt><dd>{rupiah(order.campaign.shipping_original)}</dd><dt>{order.campaign.campaign_name}</dt><dd>−{rupiah(order.campaign.shipping_discount_amount)}</dd></>}{order.shipping_protection_fee!=null&&<><dt>Shipping Protection</dt><dd>{rupiah(order.shipping_protection_fee)}</dd></>}</>}<dt>Pembayaran</dt><dd>{paymentMethodLabel(order.payment_method)}<br/><small>{paymentStatusLabel(order)}</small></dd></dl><div className="invoice-total"><span>{collect?'Bayar di website':'Total pembayaran'}</span><strong>{rupiah(order.total)}</strong></div>
 <div className="action-row"><a className="primary link-button" href="/api/order/invoice"><Download size={16}/>Simpan invoice</a><Button className="secondary" onClick={copy}><Copy size={16}/>Salin</Button></div><TrackingCard onStatusChange={setPostStatus}/></details></>}
 </section>
 {step<3&&!reserveMode&&(!!order?.discount_amount||!!order?.campaign)&&<div className="cancel-discount">{cancelPrompt?<div className="notice warning"><p>Batalkan hanya jika invoice ini belum Anda bayar.</p><button type="button" className="text-button" disabled={busy} onClick={async()=>{setBusy(true);try{await request('/api/order',{method:'DELETE'});window.location.assign('/');}catch(e){setError((e as Error).message);setBusy(false)}}}>Ya, batalkan invoice</button><button type="button" className="text-button" onClick={()=>setCancelPrompt(false)}>Kembali</button></div>:<button type="button" className="text-button" disabled={busy} onClick={()=>setCancelPrompt(true)}>Batalkan invoice yang belum dibayar</button>}</div>}</section><aside className="side-panel" hidden={!resumeReady}><div className="summary"><span className="eyebrow">PESANAN ELITE.VTG</span><h2>Ringkasan pesanan</h2><div className="summary-line"><span>Barang ({itemNames.length})</span><div className="summary-products">{itemNames.some(name=>name.trim())?<ol className="item-list">{itemNames.map((name,index)=><li key={index}>{name||`Barang ${index+1} belum diisi`}</li>)}</ol>:"Belum diisi"}</div></div><div className="summary-line"><span>Penerima</span><b>{form.name||"Belum diisi"}</b></div><div className="summary-line"><span>{discount>0?"Subtotal barang":"Harga barang"}</span><b>{displaySubtotal>0?rupiah(displaySubtotal):"—"}</b></div>{discount>0&&<div className="summary-line discount-line"><span>{rewardLabel}</span><b>−{rupiah(discount)}</b></div>}<div className="summary-line"><span>{shippingTitle}</span><b>{collect?'Bayar di tempat':currentQuote?rupiah(shippingAmount):step>1&&order?.shipping_amount!=null?rupiah(order.shipping_amount):"—"}</b></div>{shippingDiscount>0&&<div className="summary-line discount-line"><span>Subsidi ongkir · sudah termasuk</span><b>−{rupiah(shippingDiscount)}</b></div>}{(step>1?order?.shipping_protection_fee!=null:!!quote?.protection)&&<div className="summary-line"><span>Shipping Protection</span><b>{rupiah(protectionFee)}</b></div>}<div className="summary-line total"><span>{collect?'Bayar di website':'Total pembayaran'}</span><strong>{total>0?rupiah(total):"—"}</strong><small>{collect?protectionFee?'Harga barang + Shipping Protection · ongkir dibayar ke kurir':'Harga barang · ongkir dibayar ke kurir':`Harga barang ${discount>0?'setelah diskon + ongkir':'+ ongkir'}${protectionFee?' + Shipping Protection':''}`}</small></div></div></aside></div>
 </main><footer><span>© {new Date().getFullYear()} <BrandLogo className="brand-wordmark-footer"/></span><Link href="/lacak">Lacak pesanan</Link></footer>
 </>;
}
