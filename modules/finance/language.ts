import type {CashMovement,Expense,FinanceSale} from './types';
export const statusLabel=(value:string)=>({Draft:'Sementara','Needs Review':'Perlu diperiksa',Finalized:'Sudah ditutup'}[value]??value);
export const expenseKind=(value:Expense['kind'])=>value==='shared'?'Biaya bersama':'Biaya barang / pesanan tertentu';
export const saleChannel=(value:FinanceSale['source'])=>({website:'Website / DP lunas',manual_order:'Pesanan manual',instagram:'Instagram / DM'}[value]);
export const cashPurpose=(value:CashMovement['kind'])=>({capital:'Pengembalian modal',expense:'Penggantian uang biaya pribadi',profit:'Pembagian untung'}[value]);
export const partyLabel=(value:string)=>({KAKAK:'Kakak',ADIK:'Adik',BUSINESS:'Kas usaha',UNALLOCATED:'Belum ditentukan'}[value]??value);
export const categoryLabel=(value:string)=>({'Meta Ads / Marketing':'Iklan / pemasaran',Packaging:'Kemasan','Website / Vercel / Turso':'Website / Vercel / Turso'}[value]??value);
export const adjustmentLabel=(value:string)=>({revenue:'Perubahan uang penjualan',cogs:'Perubahan modal barang',exceptional:'Kejadian khusus'}[value]??value);
/** Also translates warnings retained in old, immutable monthly reports. */
export function explainFinanceIssue(value:string){
 if(/checksum/i.test(value))return 'Laporan tersimpan belum dapat diperiksa. Hubungi pemilik utama sebelum memakai angka ini.';
 if(/timed out|timeout|aborted/i.test(value))return 'Proses terlalu lama atau terputus. Periksa koneksi lalu coba lagi; angka yang Anda ketik tetap ada.';
 if(/unexpected token|json/i.test(value))return 'Data belum dapat dimuat. Coba lagi atau hubungi pemilik utama.';
 if(value==='Failed to fetch'||value==='Load failed')return 'Koneksi terputus. Angka yang Anda ketik tetap ada; coba simpan lagi.';
 return value.replace(/\bHPP\b/g,'modal barang').replace(/\bSKU\b/g,'ukuran / warna barang').replace(/\bSnapshot\b/g,'Catatan tersimpan').replace(/\bsnapshot\b/g,'catatan tersimpan').replace(/\bfinalisasi\b/gi,'tutup bulan').replace(/\brekonsiliasi\b/gi,'kecocokan jumlah').replace(/\bsinkronisasi\b/gi,'pembaruan penjualan').replace(/\bdisinkronkan\b/g,'diperbarui').replace(/\bdisinkron\b/g,'diperbarui').replace(/\bbackfill\b/g,'pengisian modal lama').replace(/\breview\b/gi,'pemeriksaan').replace(/\bReimburse\b/gi,'Penggantian biaya').replace(/\breimburse\b/g,'penggantian biaya').replace(/\bshared\b/gi,'bersama').replace(/\bdirect\b/gi,'khusus barang / pesanan').replace(/\blot\b/gi,'catatan modal').replace('Total harus 100%.','Jumlah pembagian harus 100%.');
}
