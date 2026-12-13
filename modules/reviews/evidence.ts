import sharp from 'sharp';
import {db, bucket, AppError, image} from '@/modules/order/order-server';
import {reviewId} from './validation';

export async function saveReviewEvidence(value: unknown, request: Request) {
 const id = reviewId(value);
 const exists = await db().prepare('SELECT id,source FROM customer_reviews WHERE id=?').bind(id).first<{id: string; source: string}>();
 if (!exists || exists.source === 'order') throw new AppError(404, 'Bukti hanya untuk testimoni historis.');
 const {bytes, mime, form} = await image(request);
 if ([...form.keys()].some(key => key !== 'file')) throw new AppError(400, 'Unggahan bukti tidak valid.');
 try {const metadata = await sharp(Buffer.from(bytes), {limitInputPixels: 16000000}).metadata(); if (!metadata.width || !metadata.height || metadata.width * metadata.height > 16000000 || !['jpeg', 'png', 'webp'].includes(metadata.format ?? '')) throw new Error();} catch {throw new AppError(400, 'Gambar tidak dapat dibaca atau terlalu besar.');}
 // Immutable original in the existing PRIVATE store. Never a public product photo.
 const key = 'review-evidence/' + crypto.randomUUID();
 await bucket().put(key, bytes, {httpMetadata: {contentType: mime}});
 try {
  await db().prepare('UPDATE customer_reviews SET evidence_key=?,evidence_mime=?,updated_at=?,revision=revision+1 WHERE id=?').bind(key, mime, Date.now(), id).run();
 } catch (error) {await bucket().delete(key); throw error;}
 // Replaced originals are deliberately not auto-deleted; retention/deletion needs owner review.
 return {ok: true};
}
export async function readReviewEvidence(value: unknown) {
 const r = await db().prepare('SELECT evidence_key,evidence_mime FROM customer_reviews WHERE id=?').bind(reviewId(value)).first<{evidence_key: string | null; evidence_mime: string | null}>();
 if (!r?.evidence_key) throw new AppError(404, 'Bukti belum tersedia.');
 const object = await bucket().get(r.evidence_key);
 if (!object) throw new AppError(404, 'Bukti belum tersedia.');
 return new Response(object.body as BodyInit, {headers: {'Content-Type': r.evidence_mime ?? 'application/octet-stream', 'Content-Disposition': 'attachment; filename="testimonial-evidence"', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer'}});
}
