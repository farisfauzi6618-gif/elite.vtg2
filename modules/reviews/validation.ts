import {AppError, text} from '@/modules/order/order-server';

export function reviewRating(value: unknown, optional = false): number | null {
 if (optional && (value === null || value === undefined || value === '')) return null;
 if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) throw new AppError(400, 'Pilih rating 1–5 bintang.');
 return value;
}
export const reviewText = (value: unknown, label: string, min = 0, max = 2000) => text(value, label, min, max);
// Publication still requires a human privacy check; this blocks common accidental disclosures.
export function containsPrivateDetails(value: string) {
 return /[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d[\s().-]*){8,}|https?:\/\/|www\./i.test(value);
}
export function displayName(value: unknown) {
 const name = reviewText(value, 'Nama tampilan', 1, 40);
 if (containsPrivateDetails(name) || /[<>\r\n]/.test(name)) throw new AppError(400, 'Gunakan nama singkat atau alias, tanpa nomor HP, email, atau tautan.');
 return name;
}
export function publicSafe(value: string) {
 if (containsPrivateDetails(value)) throw new AppError(400, 'Ada nomor, email, atau tautan dalam teks. Simpan privat dan minta pelanggan menulis versi tanpa data pribadi.');
}
export function reviewDate(value: unknown) {
 if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < Date.UTC(2000, 0, 1) || value > Date.now()) throw new AppError(400, 'Tanggal ulasan tidak valid atau masih di masa depan.');
 return value;
}
export function invoiceId(value: unknown) {
 if (typeof value !== 'string' || !/^EV-\d{6}-[A-F0-9]{8}$/.test(value)) throw new AppError(400, 'Masukkan nomor invoice EV yang valid.');
 return value;
}
export function reviewId(value: unknown) {
 if (typeof value !== 'string' || !/^[a-f0-9-]{36}$/.test(value)) throw new AppError(404, 'Ulasan tidak ditemukan.');
 return value;
}
