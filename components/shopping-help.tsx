'use client';
import {useI18n} from '@/components/i18n';

import {Ruler,ChevronDown} from 'lucide-react';
import {useId,useState} from 'react';
import {Dialog,DialogContent,DialogTitle,DialogDescription,DialogTrigger} from './ui/dialog';
import {WHATSAPP_URL} from '@/modules/catalog/customer-support';
import {RESERVE_DAYS} from '@/modules/order/reserve-types';

export function SizeGuideContent(){const {t}=useI18n();
  const id='size-guide-'+useId().replace(/[^a-zA-Z0-9_-]/g,''),[dimension,setDimension]=useState<'width'|'length'>('width');
  return <div className="size-guide-content size-guide-visual">
    <div className="size-guide-brand" aria-hidden="true">{t("elite.vtg")}</div>
    <p className="shopping-help-kicker">{t("Panduan ukuran · Atasan")}</p>
    <h3>{t("Temukan ukuran yang pas.")}</h3>
    <p className="size-guide-intro">{t("Bandingkan dengan baju yang nyaman Anda pakai. Ukur bajunya, bukan tubuh Anda.")}</p>
    <p className="size-guide-step"><span>{t("01")}</span> {t("Bentangkan di permukaan rata")}</p>
    <p className="size-guide-flat-note">{t("Rapikan baju tanpa ditarik.")}</p>
    <svg className={'size-guide-drawing focus-'+dimension} viewBox="40 18 320 267" role="img" aria-label={t("Baju dibentangkan: A adalah lebar dari ketiak ke ketiak; B adalah panjang dari bahu dekat kerah ke ujung bawah.")}>
      <defs><marker id={id+'-arrow'} markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto-start-reverse"><path d="M5 3 1 1 1 5Z" fill="currentColor"/></marker></defs>
      <path className="size-guide-cloth" d="M148 43 113 58 67 104 96 137 115 119 115 265Q184 278 253 265L253 119 272 137 301 104 255 58 220 43Q184 71 148 43Z"/>
      <path className="size-guide-seam" d="M148 43Q156 85 184 85Q212 85 220 43M149 48 170 67 184 62 198 67 219 48M184 65V117M177 115H191M72 106 99 131M296 106 269 131M119 258Q184 270 249 258"/>
      <g className="size-guide-measure size-guide-width"><path d="M118 137H250" markerStart={'url(#'+id+'-arrow)'} markerEnd={'url(#'+id+'-arrow)'}/><path d="M89 137H111" className="size-guide-reference"/><circle cx="73" cy="137" r="13" className="size-guide-letter-circle"/><text x="73" y="137" className="size-guide-letter">{t("A")}</text></g>
      <g className="size-guide-measure size-guide-length"><path d="M220 43H324M253 267H324" className="size-guide-reference"/><path d="M316 46V264" markerStart={'url(#'+id+'-arrow)'} markerEnd={'url(#'+id+'-arrow)'}/><circle cx="338" cy="155" r="13" className="size-guide-letter-circle"/><text x="338" y="155" className="size-guide-letter">{t("B")}</text></g>
    </svg>
    <p className="size-guide-step"><span>{t("02")}</span> {t("Ukur dalam sentimeter")}</p>
    <div className="size-guide-measure-buttons" role="group" aria-label={t("Bagian baju yang diukur")}>
      <button type="button" aria-pressed={dimension==='width'} aria-controls={id+'-tip'} onClick={()=>setDimension('width')}><span>{t("A")}</span> {t("Lebar")}</button>
      <button type="button" aria-pressed={dimension==='length'} aria-controls={id+'-tip'} onClick={()=>setDimension('length')}><span>{t("B")}</span> {t("Panjang")}</button>
    </div>
    <div className="size-guide-tip" id={id+'-tip'} aria-live="polite" aria-atomic="true">
      <strong>{dimension==='width'?t('Dari ketiak ke ketiak.'):t('Dari bahu dekat kerah ke ujung bawah.')}</strong>
      <p>{dimension==='width'?t('Ukur lurus dari sisi kiri ke kanan. Ini lebar baju saat dibentangkan, bukan lingkar dada.'):t('Mulai dari titik bahu teratas di dekat kerah. Ukur lurus sampai ujung bawah baju.')}</p>
    </div>
    <section className="size-guide-compare" aria-label={t("Membandingkan ukuran")}>
      <p className="size-guide-step"><span>{t("03")}</span> {t("Cocokkan")}</p>
      <p>{t("Bandingkan hasilnya dengan ")}<span className="size-guide-details-label">{t("Details size")}</span> {t("pada produk.")}</p>
      <dl className="size-guide-definitions"><div><dt>{t("Size on tag")}</dt><dd>{t("Ukuran pada label baju.")}</dd></div><div><dt>{t("Size fit to")}</dt><dd>{t("Acuan fit dari ELITE.VTG.")}</dd></div></dl>
      <p className="size-guide-actual">{t("Utamakan ukuran aktual, bukan label. Potongan setiap brand bisa berbeda.")}</p>
    </section>
    <p className="shopping-help-note">{t("Untuk celana, topi, dan aksesori, ikuti ukuran pada detail produk. Jika belum lengkap, tanyakan kepada kami sebelum membeli.")}</p>
  </div>;
}

export function SizeGuide({compact=false}:{compact?:boolean}){const {t}=useI18n();
  return <Dialog><DialogTrigger asChild><button type="button" className={'shopping-help-link'+(compact?' size-guide-inline':'')}><Ruler size={16} strokeWidth={1.5} aria-hidden="true"/>{t("Panduan ukuran")}</button></DialogTrigger><DialogContent className="shopping-help-dialog size-guide-dialog"><DialogTitle className="sr-only">{t("Panduan ukuran")}</DialogTitle><DialogDescription className="sr-only">{t("Cara membandingkan ukuran pakaian dengan ukuran aktual produk ELITE.VTG.")}</DialogDescription><SizeGuideContent/><a className="shopping-help-contact" href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">{t("Tanya ukuran lewat WhatsApp")}</a></DialogContent></Dialog>;
}

export const SHOPPING_FAQ=[
  {question:'Bagaimana cara membeli?',answer:'Pilih barang, cek ukuran dan kondisi, lalu pilih Beli sekarang atau tambahkan ke keranjang. Isi data penerima, pilih opsi pengiriman, lalu ikuti pembayaran dan unggah bukti di halaman pesanan.'},
  {question:'Apakah harus membuat akun?',answer:'Anda bisa checkout tanpa akun. Dengan akun, Anda dapat membuka Pesanan saya untuk melihat pesanan dan resi. Untuk checkout tanpa akun, simpan tautan invoice agar mudah kembali ke pesanan.'},
  {question:'Apakah wishlist atau keranjang menahan stok?',answer:'Tidak. Wishlist menyimpan pilihan di browser ini dan tidak tersinkron ke perangkat lain. Barang di wishlist atau keranjang tetap dapat dibeli pelanggan lain. Status pembayaran dan Reserve mengikuti konfirmasi ELITE.VTG.'},
  {question:'Apa pilihan pembayaran dan pengirimannya?',answer:'Pilihan rekening, QRIS, tarif, dan opsi pengiriman yang tersedia ditampilkan saat checkout. Jika memilih ongkir di tempat, harga barang tetap dibayar melalui website dan ongkir dibayar kepada kurir saat paket tiba.'},
  {question:'Bagaimana cara Reserve dengan DP?',answer:`Pilih Pesan dengan DP pada detail produk jika tersedia, lalu ikuti petunjuk pembayaran. Barang di-reserve ${RESERVE_DAYS} hari setelah DP dikonfirmasi. Voucher yang memenuhi syarat otomatis dipakai. Ikuti nominal dan batas pelunasan pada halaman pesanan.`},
  {question:'Di mana saya melihat resi?',answer:'Jika memiliki akun, buka Pesanan saya / lacak pesanan. Jika membeli tanpa akun, buka kembali tautan invoice yang Anda simpan. Resi akan tampil setelah ditambahkan oleh ELITE.VTG. Jika tautan tidak ditemukan, hubungi kami dengan informasi pesanan Anda.'},
  {question:'Bagaimana memastikan kondisi dan ukurannya?',answer:'Periksa foto detail, kondisi, minus, Size on tag, Size fit to, dan ukuran aktual pada produk. Gunakan Panduan ukuran untuk membandingkan dengan pakaian Anda. Tanyakan detail yang belum jelas melalui WhatsApp atau DM.'},
  {question:'Apakah bisa kirim ke Malaysia?',answer:'Pilih Malaysia saat checkout jika tersedia. Maksimal 3 barang / 1 kg per pesanan. Ongkir tetap per pesanan ditampilkan dalam MYR dan dikonversi ke IDR dengan kurs toko. Pembayaran memakai Touch n go Via QRIS dan tetap diverifikasi ELITE. Nominal MYR di eWallet mengikuti kurs eWallet. Reserve/DP dan promo ongkir domestik tidak berlaku.'},
];

export function FaqContent(){const {t}=useI18n();
  return <div className="shopping-faq">{SHOPPING_FAQ.map(item=><details key={item.question}><summary>{t(item.question)}<ChevronDown size={16} aria-hidden="true"/></summary><p>{t(item.answer)}</p></details>)}</div>;
}

export function ShoppingFaq(){const {t}=useI18n();
  return <Dialog><DialogTrigger asChild><button type="button" className="shopping-help-link">{t("Bantuan belanja / FAQ")}</button></DialogTrigger><DialogContent className="shopping-help-dialog shopping-faq-dialog"><DialogTitle>{t("Bantuan belanja")}</DialogTitle><DialogDescription>{t("Jawaban singkat, sebelum Anda memilih.")}</DialogDescription><FaqContent/><a className="shopping-help-contact" href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">{t("Masih ada pertanyaan? Hubungi ELITE.VTG")}</a></DialogContent></Dialog>;
}
