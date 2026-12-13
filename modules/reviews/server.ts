import {randomBytes, createHash} from 'node:crypto';
import type {Client, Transaction} from '@libsql/client';
import {db, AppError} from '@/modules/order/order-server';
import {siteOrigin} from '@/lib/env';
import {getOwnerUser} from '@/lib/auth/owner';
import {displayName, invoiceId, publicSafe, reviewDate, reviewId, reviewRating, reviewText} from './validation';
import type {AdminReview, PublicReview, ReviewOrder, ReviewSource, ReviewStatus} from './types';

type Reader = Pick<Client, 'execute'>;
type Row = Record<string, unknown>;
const TOKEN_LIFE = 30 * 86400000;
const paidSql = (o: string) => `${o}.status='submitted' AND ${o}.payment_state='payment_confirmed' AND ${o}.proof_key IS NOT NULL AND ${o}.confirmed_at IS NOT NULL AND ${o}.total>0 AND (COALESCE(${o}.order_type,'normal')!='reserve' OR ${o}.reservation_status='PAID') AND (${o}.catalog_checkout_id IS NULL OR ${o}.stock_sync_state='applied')`;
const verifiedSql = `CASE WHEN o.id IS NOT NULL AND ${paidSql('o')} THEN 1 ELSE 0 END`;
const publicWhere = `r.status='published' AND r.publication_consent=1 AND (r.source!='order' OR (${paidSql('o')}))`;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const rows = async (reader: Reader, sql: string, args: (string | number | null)[] = []) => (await reader.execute({sql, args})).rows as unknown as Row[];
async function transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
 const tx = await db().client.transaction('write');
 try {const value = await work(tx); await tx.commit(); return value;} catch (error) {await tx.rollback(); throw error;} finally {tx.close();}
}
async function audit(reader: Reader, action: string, actor: string, reason: string, review: string | null, order: string | null) {
 await reader.execute({sql: 'INSERT INTO customer_review_audit(id,review_id,order_id,action,actor,reason,created_at) VALUES(?,?,?,?,?,?,?)', args: [crypto.randomUUID(), review, order, action, actor, reason, Date.now()]});
}
export async function reviewsOwner(request?: Request) {
 const actor = await getOwnerUser(request);
 if (!actor) throw new AppError(401, 'Masuk sebagai pengelola untuk mengelola Customer Reviews.');
 return actor;
}
function publicRow(r: Row): PublicReview {
 return {id: String(r.id), displayName: String(r.display_name), comment: String(r.comment), rating: r.rating == null ? null : Number(r.rating), reviewedAt: Number(r.reviewed_at), verifiedPurchase: !!r.verified, reply: String(r.reply)};
}
function adminRow(r: Row): AdminReview {
 return {...publicRow(r), orderId: r.order_id == null ? null : String(r.order_id), source: r.source as ReviewSource, status: r.status as ReviewStatus, publicationConsent: !!r.publication_consent, consentBasis: String(r.consent_basis), consentAt: r.consent_at == null ? null : Number(r.consent_at), featuredPosition: r.featured_position == null ? null : Number(r.featured_position), hasEvidence: !!r.evidence_key, revision: Number(r.revision)};
}
export async function publicReviews(page = 1, home = false) {
 const size = home ? 4 : 20;
 try {
  const result = await rows(db().client, `SELECT r.id,r.display_name,r.comment,r.rating,r.reviewed_at,r.reply,${verifiedSql} verified FROM customer_reviews r LEFT JOIN orders o ON o.id=r.order_id WHERE ${publicWhere} ORDER BY ${home ? 'r.featured_position IS NULL,r.featured_position,' : ''}r.reviewed_at DESC,r.id DESC LIMIT ? OFFSET ?`, [size + (home ? 0 : 1), home ? 0 : (page - 1) * size]);
  return {reviews: result.slice(0, size).map(publicRow), hasMore: result.length > size};
 } catch (error) {
  // A staged release can precede its migration; never take shopping down for reviews.
  if (error instanceof Error && /no such table.*customer_reviews/i.test(error.message)) return {reviews: [], hasMore: false};
  throw error;
 }
}
export async function reviewHomepage() {
 try {return (await publicReviews(1, true)).reviews;} catch {console.error('Customer Reviews homepage unavailable'); return [];}
}
export async function adminReviews(status: string, page: number) {
 if (!['all', 'pending', 'private', 'published', 'unpublished', 'rejected'].includes(status)) throw new AppError(400, 'Filter ulasan tidak valid.');
 const result = await rows(db().client, `SELECT r.*,${verifiedSql} verified FROM customer_reviews r LEFT JOIN orders o ON o.id=r.order_id ${status === 'all' ? '' : 'WHERE r.status=?'} ORDER BY r.created_at DESC,r.id DESC LIMIT 21 OFFSET ?`, status === 'all' ? [(page - 1) * 20] : [status, (page - 1) * 20]);
 return {reviews: result.slice(0, 20).map(adminRow), hasMore: result.length > 20, page};
}
async function orderContext(reader: Reader, id: string) {
 const [o] = await rows(reader, `SELECT o.id,o.phone,o.tracking_number,${verifiedSql} valid_purchase,t.awb cache_awb,t.payload,t.checked_at,s.awb shipment_awb,s.environment,s.state shipment_state,q.contact_consent,q.contact_basis,q.delivered_at,q.delivery_basis,q.requested_at,q.expires_at,q.revoked_at,(SELECT id FROM customer_reviews WHERE order_id=o.id) review_id FROM orders o LEFT JOIN shipment_tracking t ON t.order_id=o.id LEFT JOIN shipments s ON s.order_id=o.id LEFT JOIN customer_review_requests q ON q.order_id=o.id WHERE o.id=?`, [id]);
 if (!o) throw new AppError(404, 'Order tidak ditemukan.');
 let courierDelivered = false;
 try {
  const payload = JSON.parse(String(o.payload ?? 'null'));
  courierDelivered = payload?.stage === 'delivered' && !!o.checked_at && o.environment === 'production' && o.shipment_state !== 'cancelled' && !!o.cache_awb && o.cache_awb === o.shipment_awb && (!o.tracking_number || o.tracking_number === o.cache_awb);
 } catch {/* Missing/malformed tracking never proves delivery. */}
 const valid = !!o.valid_purchase, manual = !!o.delivered_at && !!o.delivery_basis;
 return {raw: o, summary: {id, validPurchase: valid, delivered: valid && (courierDelivered || manual), deliverySource: courierDelivered ? 'tracking kurir' : manual ? 'konfirmasi admin' : '', contactConsent: !!o.contact_consent, contactBasis: String(o.contact_basis ?? ''), deliveryBasis: String(o.delivery_basis ?? ''), deliveryRecordedAt: o.delivered_at == null ? null : Number(o.delivered_at), requestedAt: o.requested_at == null ? null : Number(o.requested_at), expiresAt: o.expires_at == null ? null : Number(o.expires_at), revoked: !!o.revoked_at, hasReview: !!o.review_id} satisfies ReviewOrder};
}
export async function reviewOrder(id: unknown) {return (await orderContext(db().client, invoiceId(id))).summary;}
export async function recordReviewPermission(input: Record<string, unknown>, actor: string) {
 const id = invoiceId(input.orderId), granted = input.contactConsent === true;
 const basis = reviewText(input.contactBasis ?? '', 'Dasar izin komunikasi', granted ? 8 : 0, 500);
 const delivered = input.delivered === true;
 const deliveryBasis = reviewText(input.deliveryBasis ?? '', 'Dasar konfirmasi penerimaan', delivered ? 8 : 0, 500);
 const deliveredAt = delivered ? reviewDate(input.deliveredAt) : null;
 return transaction(async tx => {
  const context = await orderContext(tx, id);
  if (!context.summary.validPurchase) throw new AppError(409, 'Order harus lunas dan valid sebelum permintaan review.');
  await tx.execute({sql: `INSERT INTO customer_review_requests(order_id,contact_consent,contact_basis,contact_recorded_at,contact_recorded_by,delivered_at,delivery_basis,delivery_recorded_by) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET contact_consent=excluded.contact_consent,contact_basis=excluded.contact_basis,contact_recorded_at=excluded.contact_recorded_at,contact_recorded_by=excluded.contact_recorded_by,delivered_at=excluded.delivered_at,delivery_basis=excluded.delivery_basis,delivery_recorded_by=excluded.delivery_recorded_by,revoked_at=CASE WHEN excluded.contact_consent=0 AND customer_review_requests.requested_at IS NOT NULL THEN ? ELSE customer_review_requests.revoked_at END,revision=customer_review_requests.revision+1`, args: [id, Number(granted), basis, Date.now(), actor, deliveredAt, deliveryBasis, delivered ? actor : null, Date.now()]});
  await audit(tx, 'permission', actor, granted ? 'Izin komunikasi review dicatat: ' + basis : 'Izin komunikasi review dicabut', null, id);
  if (delivered) await audit(tx, 'delivery_confirmation', actor, deliveryBasis, null, id);
  return (await orderContext(tx, id)).summary;
 });
}
export async function requestReview(order: unknown, actor: string) {
 const id = invoiceId(order), token = randomBytes(32).toString('hex'), now = Date.now(), origin = siteOrigin();
 return transaction(async tx => {
  const {raw, summary} = await orderContext(tx, id);
  if (!summary.validPurchase || !summary.delivered) throw new AppError(409, 'Review hanya diminta setelah pembayaran valid dan barang diterima.');
  if (!summary.contactConsent) throw new AppError(409, 'Belum ada izin pelanggan untuk komunikasi terkait review.');
  if (summary.requestedAt || summary.hasReview || summary.revoked) throw new AppError(409, 'Permintaan sudah pernah disiapkan atau dicabut. Sistem tidak mengirim undangan berulang.');
  const phone = String(raw.phone).replace(/[\s()+-]/g, '').replace(/^0/, '62');
  if (!/^62\d{8,13}$/.test(phone)) throw new AppError(409, 'Nomor WhatsApp order tidak valid.');
  const result = await tx.execute({sql: 'UPDATE customer_review_requests SET token_hash=?,requested_at=?,expires_at=?,revision=revision+1 WHERE order_id=? AND contact_consent=1 AND requested_at IS NULL AND revoked_at IS NULL', args: [digest(token), now, now + TOKEN_LIFE, id]});
  if (result.rowsAffected !== 1) throw new AppError(409, 'Permintaan review sudah disiapkan dari perangkat lain.');
  await audit(tx, 'request_prepared', actor, 'Draft WhatsApp disiapkan sekali; bukan bukti pesan terkirim.', null, id);
  const url = origin + '/review#' + token;
  const message = `Terima kasih sudah berbelanja di ELITE.VTG. Jika berkenan, ceritakan pengalaman Anda melalui tautan berikut: ${url}\nRating jujur apa pun membantu kami. Feedback dapat dikirim privat, dan izin tampil di website bersifat opsional. Tautan berlaku 30 hari.`;
  return {url, whatsappUrl: 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message), expiresAt: now + TOKEN_LIFE};
 });
}
export async function revokeReviewRequest(order: unknown, actor: string, reason: unknown) {
 const id = invoiceId(order), note = reviewText(reason, 'Alasan pencabutan', 5, 500);
 await transaction(async tx => {await orderContext(tx, id); await tx.execute({sql: 'UPDATE customer_review_requests SET revoked_at=?,revision=revision+1 WHERE order_id=?', args: [Date.now(), id]}); await audit(tx, 'request_revoked', actor, note, null, id);});
 return {ok: true};
}
function tokenFrom(request: Request) {
 const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
 if (!/^[a-f0-9]{64}$/.test(token)) throw new AppError(404, 'Tautan review tidak berlaku atau sudah kedaluwarsa.');
 return token;
}
async function reviewAccess(reader: Reader, token: string) {
 const [request] = await rows(reader, 'SELECT order_id FROM customer_review_requests WHERE token_hash=? AND expires_at>? AND revoked_at IS NULL AND contact_consent=1', [digest(token), Date.now()]);
 if (!request) throw new AppError(404, 'Tautan review tidak berlaku atau sudah kedaluwarsa.');
 const {summary} = await orderContext(reader, String(request.order_id));
 if (!summary.validPurchase || !summary.delivered) throw new AppError(404, 'Tautan review tidak berlaku atau sudah kedaluwarsa.');
 return summary.id;
}
export async function customerReviewState(request: Request) {
 const id = await reviewAccess(db().client, tokenFrom(request));
 const [r] = await rows(db().client, 'SELECT rating,comment,display_name,publication_consent FROM customer_reviews WHERE order_id=?', [id]);
 return {submitted: !!r, review: r ? {rating: Number(r.rating), comment: String(r.comment), displayName: String(r.display_name), publicationConsent: !!r.publication_consent} : null};
}
export async function submitCustomerReview(request: Request, input: Record<string, unknown>) {
 const token = tokenFrom(request), rating = reviewRating(input.rating), comment = reviewText(input.comment ?? '', 'Komentar'), name = displayName(input.displayName || 'Customer ELITE'), consent = input.publicationConsent === true;
 return transaction(async tx => {
  const id = await reviewAccess(tx, token);
  if ((await rows(tx, 'SELECT id FROM customer_reviews WHERE order_id=?', [id])).length) throw new AppError(409, 'Review untuk pesanan ini sudah diterima. Terima kasih.');
  const review = crypto.randomUUID(), now = Date.now();
  await tx.execute({sql: `INSERT INTO customer_reviews(id,order_id,source,display_name,comment,rating,reviewed_at,publication_consent,consent_at,consent_basis,status,created_at,updated_at) VALUES(?,?,'order',?,?,?,?,?,?,?, ?,?,?)`, args: [review, id, name, comment, rating, now, Number(consent), consent ? now : null, consent ? 'customer-checkbox-v1' : '', consent ? 'pending' : 'private', now, now]});
  await audit(tx, 'submitted', 'customer', consent ? 'Izin publikasi opsional diberikan pelanggan (v1).' : 'Feedback privat; tanpa izin publikasi.', review, id);
  return {ok: true, publicationConsent: consent};
 });
}
export async function withdrawReviewConsent(request: Request) {
 return transaction(async tx => {
  const order = await reviewAccess(tx, tokenFrom(request));
  const [r] = await rows(tx, 'SELECT id FROM customer_reviews WHERE order_id=?', [order]);
  if (!r) throw new AppError(404, 'Review belum dikirim.');
  await tx.execute({sql: "UPDATE customer_reviews SET publication_consent=0,status='private',featured_position=NULL,updated_at=?,revision=revision+1 WHERE id=?", args: [Date.now(), String(r.id)]});
  await audit(tx, 'consent_withdrawn', 'customer', 'Izin publikasi dicabut pelanggan.', String(r.id), order);
  return {ok: true};
 });
}
export async function addHistoricalReview(input: Record<string, unknown>, actor: string) {
 const source = input.source;
 if (source !== 'whatsapp' && source !== 'instagram') throw new AppError(400, 'Pilih sumber WhatsApp atau Instagram DM.');
 const name = displayName(input.displayName), comment = reviewText(input.comment, 'Testimoni asli', 1), rating = reviewRating(input.rating, true), date = reviewDate(input.reviewedAt), consent = input.publicationConsent === true;
 const basis = reviewText(input.consentBasis ?? '', 'Bukti izin publikasi', consent ? 8 : 0, 500);
 return transaction(async tx => {
  const id = crypto.randomUUID(), now = Date.now();
  await tx.execute({sql: `INSERT INTO customer_reviews(id,source,display_name,comment,rating,reviewed_at,publication_consent,consent_at,consent_basis,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, args: [id, source, name, comment, rating, date, Number(consent), consent ? now : null, basis, consent ? 'pending' : 'private', now, now]});
  await audit(tx, 'historical_added', actor, 'Salinan testimoni asli; sumber ' + source, id, null);
  return {id};
 });
}
export async function moderateReview(value: unknown, input: Record<string, unknown>, actor: string) {
 const id = reviewId(value), reason = reviewText(input.reason, 'Alasan moderasi', 5, 500);
 return transaction(async tx => {
  const [r] = await rows(tx, `SELECT r.*,${verifiedSql} verified FROM customer_reviews r LEFT JOIN orders o ON o.id=r.order_id WHERE r.id=?`, [id]);
  if (!r) throw new AppError(404, 'Ulasan tidak ditemukan.');
  if (input.revision !== r.revision) throw new AppError(409, 'Ulasan berubah dari perangkat lain. Muat ulang sebelum melanjutkan.');
  const now = Date.now();
  switch (input.action) {
   case 'publish':
    if (!r.publication_consent) throw new AppError(409, 'Pelanggan belum memberi izin publikasi. Feedback harus tetap privat.');
    if (r.source === 'order' && !r.verified) throw new AppError(409, 'Order sudah tidak memenuhi verifikasi pembelian.');
    if (input.privacyChecked !== true) throw new AppError(400, 'Periksa data pribadi sebelum publikasi.');
    publicSafe(String(r.comment)); publicSafe(String(r.reply)); publicSafe(String(r.display_name));
    await tx.execute({sql: "UPDATE customer_reviews SET status='published',updated_at=?,revision=revision+1 WHERE id=?", args: [now, id]}); break;
   case 'unpublish': case 'reject': {
    if (!['privacy', 'spam', 'duplicate', 'customer_request', 'irrelevant'].includes(String(input.category))) throw new AppError(400, 'Pilih alasan yang sah. Rating rendah bukan alasan moderasi.');
    await tx.execute({sql: 'UPDATE customer_reviews SET status=?,featured_position=NULL,updated_at=?,revision=revision+1 WHERE id=?', args: [input.action === 'reject' ? 'rejected' : 'unpublished', now, id]}); break;
   }
   case 'reply': {
    const reply = reviewText(input.reply ?? '', 'Balasan', 0, 1000); publicSafe(reply);
    await tx.execute({sql: 'UPDATE customer_reviews SET reply=?,updated_at=?,revision=revision+1 WHERE id=?', args: [reply, now, id]}); break;
   }
   case 'feature': {
    const position = input.position;
    if (position !== null && (!Number.isInteger(position) || Number(position) < 1 || Number(position) > 4)) throw new AppError(400, 'Posisi homepage harus 1–4.');
    if (r.status !== 'published' || !r.publication_consent) throw new AppError(409, 'Publikasikan review berizin terlebih dahulu.');
    if (position !== null) await tx.execute({sql: 'UPDATE customer_reviews SET featured_position=NULL,revision=revision+1,updated_at=? WHERE featured_position=?', args: [now, Number(position)]});
    await tx.execute({sql: 'UPDATE customer_reviews SET featured_position=?,updated_at=?,revision=revision+1 WHERE id=?', args: [position as number | null, now, id]}); break;
   }
   case 'revoke_consent':
    await tx.execute({sql: "UPDATE customer_reviews SET publication_consent=0,status='private',featured_position=NULL,updated_at=?,revision=revision+1 WHERE id=?", args: [now, id]}); break;
   case 'historical_consent': {
    if (r.source === 'order') throw new AppError(403, 'Izin review baru hanya dapat diberikan oleh pelanggan sendiri.');
    const basis = reviewText(input.consentBasis, 'Bukti izin publikasi', 8, 500);
    await tx.execute({sql: "UPDATE customer_reviews SET publication_consent=1,consent_at=?,consent_basis=?,status='pending',featured_position=NULL,updated_at=?,revision=revision+1 WHERE id=?", args: [now, basis, now, id]}); break;
   }
   default: throw new AppError(400, 'Tindakan moderasi tidak dikenal.');
  }
  await audit(tx, String(input.action), actor, (input.category ? String(input.category) + ': ' : '') + reason, id, r.order_id == null ? null : String(r.order_id));
  return {ok: true};
 });
}
export async function reviewAudit(id: unknown) {
 return rows(db().client, 'SELECT action,reason,created_at FROM customer_review_audit WHERE review_id=? ORDER BY created_at DESC LIMIT 30', [reviewId(id)]);
}
