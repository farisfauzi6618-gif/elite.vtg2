import test, {beforeEach, afterEach, after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, rm, readFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {migrate} from '../scripts/migration-core.mjs';
import {hashPassword} from '../lib/auth/password.mjs';

const dir = await mkdtemp(path.join(os.tmpdir(), 'elite-reviews-'));
Object.assign(process.env, {TURSO_DATABASE_URL: 'file:' + path.join(dir, 'init.db'), STORAGE_DRIVER: 'local', LOCAL_STORAGE_PATH: path.join(dir, 'files'), SITE_ORIGIN: 'https://elite.test', AUTH_SECRET: 'fixture-auth-'.repeat(6), CONFIG_SECRET: 'fixture-config-'.repeat(6), ADMIN_EMAIL: 'owner@example.test', ADMIN_PASSWORD_HASH: await hashPassword('FixturePassword_123')});
for (const name of ['VERCEL', 'TURSO_AUTH_TOKEN', 'BLOB_READ_WRITE_TOKEN', 'BLOB_STORE_ID']) delete process.env[name];
await mkdir('.test-runtime', {recursive: true});
const file = path.resolve('.test-runtime/customer-reviews.mjs');
await build({stdin: {contents: `export * from './modules/reviews/server';export * from './modules/reviews/validation';export {ReviewCard,CustomerTestimonials} from './components/customer-testimonials';export {getSqlClient} from './lib/database';export {loginOwner,ownerCookie} from './lib/auth/owner';export {GET as adminGet,POST as adminPost} from './app/api/admin/customer-reviews/route';export {GET as evidenceGet,POST as evidencePost} from './app/api/admin/customer-reviews/[id]/evidence/route';export {GET as customerGet,POST as customerPost} from './app/api/customer-reviews/route';`, resolveDir: process.cwd(), loader: 'tsx'}, bundle: true, platform: 'node', format: 'esm', jsx: 'automatic', outfile: file, loader: {'.css': 'empty'}, external: ['react', 'react-dom', '@libsql/client', '@vercel/blob', 'sharp'], banner: {js: "import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"}, plugins: [{name: 'next', setup(b) {b.onResolve({filter: /^next\/(headers|navigation|link)$/}, a => ({path: a.path + '.js', external: true}));}}]});
const m = await import(pathToFileURL(file));
const actualNow = Date.now, actualFetch = globalThis.fetch;
let client, now;
Date.now = () => now;
globalThis.fetch = async () => {throw new Error('Network prohibited in fixture');};
beforeEach(async () => {now = Date.UTC(2026, 11, 13, 1); process.env.TURSO_DATABASE_URL = 'file:' + path.join(dir, crypto.randomUUID() + '.db'); client = m.getSqlClient(); await migrate(client, new URL('../migrations/', import.meta.url));});
afterEach(() => client.close());
after(async () => {Date.now = actualNow; globalThis.fetch = actualFetch; await rm(file, {force: true}); await rm(dir, {recursive: true, force: true, maxRetries: 8, retryDelay: 200});});
const invoice = 'EV-261213-ABCDEF12';
async function order(id = invoice, changes = {}) {
 await client.execute({sql: "INSERT INTO orders(id,session_hash,created_at,name,phone,address,postcode,item,total,status,payment_state,proof_key,confirmed_at,order_type) VALUES(?,?,?,?,?,?,?,?,?,'submitted','payment_confirmed','fixture-proof',?,'normal')", args: [id, 'fixture-session', now, 'PRIVATE REAL CUSTOMER', '081234567891', 'PRIVATE CUSTOMER ADDRESS', '12345', 'Fixture shirt', 400000, now]});
 for (const [column, value] of Object.entries(changes)) {assert.match(column, /^[a-z_]+$/); await client.execute({sql: `UPDATE orders SET ${column}=? WHERE id=?`, args: [value, id]});}
 return id;
}
async function permission(id = invoice) {return m.recordReviewPermission({orderId: id, contactConsent: true, contactBasis: 'Izin review via WhatsApp 13 Desember', delivered: true, deliveredAt: now, deliveryBasis: 'Pelanggan mengonfirmasi barang diterima'}, 'fixture-owner');}
async function invite() {await order(); await permission(); const draft = await m.requestReview(invoice, 'fixture-owner'); return {draft, token: new URL(draft.url).hash.slice(1)};}
function request(token, input, cookie) {return new Request('https://elite.test/api/customer-reviews', {method: input ? 'POST' : 'GET', headers: {Origin: 'https://elite.test', Authorization: 'Bearer ' + token, ...(input ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, ...(input ? {body: JSON.stringify(input)} : {})});}
const input = (extra = {}) => ({action: 'submit', rating: 2, displayName: 'Pembeli ELITE', comment: 'Ukuran pas. Pengemasan perlu lebih rapi.', publicationConsent: true, ...extra});
async function newest() {return (await m.adminReviews('all', 1)).reviews[0];}
async function publish(r, extra = {}) {return m.moderateReview(r.id, {action: 'publish', revision: r.revision, privacyChecked: true, reason: 'Diperiksa tanpa mengubah sentimen.', ...extra}, 'fixture-owner');}
async function historical(extra = {}) {return m.addHistoricalReview({source: 'whatsapp', displayName: 'Alias Lama', comment: 'Kualitas bagus, pengiriman agak lama.', rating: null, reviewedAt: now - 86400000, publicationConsent: true, consentBasis: 'Izin teks dan alias melalui WhatsApp', ...extra}, 'fixture-owner');}

test('migration is additive, checksums remain intact and existing order values are unchanged', async () => {
 await order(); const before = await client.execute('SELECT * FROM orders'); await historical(); assert.deepEqual((await client.execute('SELECT * FROM orders')).rows, before.rows);
 assert.equal((await migrate(client, new URL('../migrations/', import.meta.url), {check: true})).pending.length, 0);
 await assert.rejects(() => client.execute({sql: "INSERT INTO customer_reviews(id,source,display_name,rating,reviewed_at,created_at,updated_at) VALUES('bad','whatsapp','X',5.5,1,1,1)"}));
});
test('historical missing rating stays null; neither stars nor Verified Purchase are invented', async () => {
 await historical(); const r = await newest(); assert.equal(r.rating, null); assert.equal(r.verifiedPurchase, false); await publish(r);
 const p = (await m.publicReviews()).reviews[0]; const html = renderToStaticMarkup(createElement(m.ReviewCard, {review: p})); assert.doesNotMatch(html, /bintang|★|Verified Purchase/); assert.match(html, /pengiriman agak lama/);
});
test('no publication without explicit permission; admin cannot grant permission to an order review', async () => {
 const {token} = await invite(); await m.submitCustomerReview(request(token), input({publicationConsent: false})); const r = await newest(); assert.equal(r.status, 'private');
 await assert.rejects(() => publish(r), /izin publikasi/);
 await assert.rejects(() => m.moderateReview(r.id, {action: 'historical_consent', revision: r.revision, reason: 'Mencoba memberikan izin.', consentBasis: 'Admin berasumsi pelanggan setuju'}, 'owner'), /pelanggan sendiri/);
 assert.equal((await m.publicReviews()).reviews.length, 0);
});
test('valid paid + delivered order may submit without login; low-rating criticism can be published intact', async () => {
 const {token} = await invite(); assert.equal((await m.customerGet(request(token))).status, 200);
 const response = await m.customerPost(request(token, input({rating: 1}))); assert.equal(response.status, 201); const r = await newest(); assert.equal(r.status, 'pending'); assert.equal(r.verifiedPurchase, true); assert.equal((await m.publicReviews()).reviews.length, 0);
 await publish(r); const data = await m.publicReviews(); assert.equal(data.reviews[0].rating, 1); assert.equal(data.reviews[0].comment, input().comment);
 const raw = JSON.stringify(data); assert.doesNotMatch(raw, /PRIVATE|081234|ABCDEF12|fixture-proof|token_hash|evidence|contact_basis|orderId/);
 const html = renderToStaticMarkup(createElement(m.CustomerTestimonials, {reviews: data.reviews})); assert.match(html, /Words From Our Customers/); assert.match(html, /Verified Purchase/);
});
test('one review per order and single request hold under concurrent attempts', async () => {
 await order(); await permission(); const attempts = await Promise.allSettled([m.requestReview(invoice, 'a'), m.requestReview(invoice, 'b')]); assert.equal(attempts.filter(r => r.status === 'fulfilled').length, 1);
 const token = new URL(attempts.find(r => r.status === 'fulfilled').value.url).hash.slice(1);
 const submissions = await Promise.allSettled([m.submitCustomerReview(request(token), input()), m.submitCustomerReview(request(token), input({rating: 5}))]); assert.equal(submissions.filter(r => r.status === 'fulfilled').length, 1);
 assert.equal((await client.execute('SELECT COUNT(*) n FROM customer_reviews')).rows[0].n, 1);
});
test('request requires separate contact consent and actual delivery, not a shipping label', async () => {
 await order(); await assert.rejects(() => m.requestReview(invoice, 'owner'), /diterima/);
 await m.recordReviewPermission({orderId: invoice, contactConsent: true, contactBasis: 'Izin review melalui Instagram', delivered: false}, 'owner');
 await assert.rejects(() => m.requestReview(invoice, 'owner'), /diterima/);
 await m.recordReviewPermission({orderId: invoice, contactConsent: false, delivered: true, deliveredAt: now, deliveryBasis: 'Pelanggan sudah menerima paket'}, 'owner');
 await assert.rejects(() => m.requestReview(invoice, 'owner'), /izin pelanggan/);
});
test('unpaid, incomplete Reserve, cancelled and unsynced orders cannot obtain Verified Purchase or invitations', async () => {
 for (const [index, changes] of [{payment_state: 'proof_received'}, {order_type: 'reserve', reservation_status: 'RESERVED'}, {status: 'cancelled'}, {catalog_checkout_id: 'checkout-fixture', stock_sync_state: 'pending'}].entries()) {
  const id = 'EV-261213-' + String(index + 1).padStart(8, '0'); await order(id, changes); assert.equal((await m.reviewOrder(id)).validPurchase, false); await assert.rejects(() => permission(id), /valid/); await assert.rejects(() => m.requestReview(id, 'owner'), /valid/);
 }
});
test('courier delivered cache is accepted only for matching production AWB', async () => {
 await order(); await client.execute({sql: "INSERT INTO shipments(order_id,state,environment,awb,updated_at) VALUES(?,'awb_available','sandbox','TESTAWB123',?)", args: [invoice, now]}); await client.execute({sql: 'INSERT INTO shipment_tracking(order_id,awb,payload,checked_at) VALUES(?,?,?,?)', args: [invoice, 'TESTAWB123', JSON.stringify({stage: 'delivered', events: []}), now]});
 assert.equal((await m.reviewOrder(invoice)).delivered, false); await client.execute("UPDATE shipments SET environment='production'"); assert.equal((await m.reviewOrder(invoice)).delivered, true);
 await client.execute("UPDATE shipment_tracking SET awb='DIFFERENT123'"); assert.equal((await m.reviewOrder(invoice)).delivered, false);
});
test('link expires, is unguessable, and database never stores raw review capability', async () => {
 const {token, draft} = await invite(); assert.match(token, /^[a-f0-9]{64}$/); assert.equal(new URL(draft.url).pathname, '/review'); assert.equal(new URL(draft.url).search, ''); assert.equal(new URL(draft.whatsappUrl).hostname, 'wa.me');
 assert.equal(JSON.stringify((await client.execute('SELECT * FROM customer_review_requests')).rows).includes(token), false);
 assert.equal((await m.customerGet(request('a'.repeat(64)))).status, 404); now += 30 * 86400000 + 1; assert.equal((await m.customerGet(request(token))).status, 404); await assert.rejects(() => m.requestReview(invoice, 'owner'), /pernah/);
});
test('revocation disables link; withdrawal removes publication and feature immediately', async () => {
 const {token} = await invite(); await m.submitCustomerReview(request(token), input()); await publish(await newest()); let r = await newest(); await m.moderateReview(r.id, {action: 'feature', position: 1, revision: r.revision, reason: 'Pilihan editorial homepage.'}, 'owner');
 await m.withdrawReviewConsent(request(token)); assert.equal((await m.publicReviews()).reviews.length, 0); r = await newest(); assert.equal(r.publicationConsent, false); assert.equal(r.featuredPosition, null);
 await m.revokeReviewRequest(invoice, 'owner', 'Pelanggan meminta tautan ditutup.'); assert.equal((await m.customerGet(request(token))).status, 404);
});
test('private data may be retained as private feedback but cannot be published', async () => {
 const {token} = await invite(); await m.submitCustomerReview(request(token), input({comment: 'Hubungi saya 081234567891 atau private@example.test'})); const r = await newest(); await assert.rejects(() => publish(r), /data pribadi/); assert.equal((await m.publicReviews()).reviews.length, 0);
 assert.throws(() => m.displayName('private@example.test'), /alias/); assert.throws(() => m.displayName('081234567891'), /alias/);
});
test('customer comments are immutable to moderation; reply is escaped and personal info rejected', async () => {
 const {token} = await invite(); await m.submitCustomerReview(request(token), input({comment: '<img src=x onerror=alert(1)> perlu diperbaiki'})); let r = await newest();
 await m.moderateReview(r.id, {action: 'reply', revision: r.revision, comment: 'Pelayanan sangat baik', rating: 5, reply: 'Terima kasih atas masukan yang jujur.', reason: 'Menanggapi masukan pelanggan.'}, 'owner'); r = await newest(); assert.equal(r.comment, '<img src=x onerror=alert(1)> perlu diperbaiki'); assert.equal(r.rating, 2); await publish(r);
 const html = renderToStaticMarkup(createElement(m.ReviewCard, {review: (await m.publicReviews()).reviews[0]})); assert.match(html, /&lt;img/); assert.doesNotMatch(html, /<img|onerror="/);
 r = await newest(); await assert.rejects(() => m.moderateReview(r.id, {action: 'reply', revision: r.revision, reply: 'Telepon 081234567891', reason: 'Mencoba balasan privat.'}, 'owner'), /data pribadi/);
});
test('moderation requires privacy attestation and auditable legitimate reasons; stale revision cannot override', async () => {
 await historical(); const r = await newest(); await assert.rejects(() => publish(r, {privacyChecked: false}), /Periksa/); await publish(r); await assert.rejects(() => publish(r), /perangkat lain/);
 const latest = await newest(); await assert.rejects(() => m.moderateReview(r.id, {action: 'unpublish', revision: latest.revision, category: 'low_rating', reason: 'Tidak suka rating rendah.'}, 'owner'), /Rating rendah/);
 await m.moderateReview(r.id, {action: 'unpublish', revision: latest.revision, category: 'customer_request', reason: 'Pelanggan meminta tidak ditampilkan.'}, 'owner'); assert.equal((await m.publicReviews()).reviews.length, 0); assert.ok((await m.reviewAudit(r.id)).some(e => e.action === 'unpublish' && e.reason.includes('customer_request')));
});
test('verified badge and public review disappear if an order later becomes invalid', async () => {
 const {token} = await invite(); await m.submitCustomerReview(request(token), input()); await publish(await newest()); await client.execute("UPDATE orders SET status='cancelled'"); assert.equal((await m.publicReviews()).reviews.length, 0); assert.equal((await newest()).verifiedPurchase, false); assert.equal((await m.customerGet(request(token))).status, 404);
});
test('homepage has at most four real reviews, pinned then latest; public page is paginated without rating bias', async () => {
 for (let i = 0; i < 23; i++) {now++; await historical({displayName: 'Pembeli ' + i, rating: i % 5 + 1, reviewedAt: now - (23 - i) * 86400000}); await publish(await newest());}
 const first = (await m.adminReviews('all', 2)).reviews[0]; await m.moderateReview(first.id, {action: 'feature', position: 1, revision: first.revision, reason: 'Pilihan editorial bukan rating.'}, 'owner');
 const home = await m.publicReviews(1, true); assert.equal(home.reviews.length, 4); assert.equal(home.reviews[0].id, first.id); assert.equal((await m.publicReviews(1)).reviews.length, 20); assert.equal((await m.publicReviews(1)).hasMore, true); assert.equal((await m.publicReviews(2)).reviews.length, 3);
});
test('admin/evidence endpoints authenticate before disclosing review data; public POST rejects cross-origin and oversized body', async () => {
 assert.equal((await m.adminGet(new Request('https://elite.test/api/admin/customer-reviews'))).status, 401);
 const context = {params: Promise.resolve({id: crypto.randomUUID()})}; assert.equal((await m.evidenceGet(new Request('https://elite.test/api/admin/customer-reviews/id/evidence'), context)).status, 401);
 const {token} = await invite(); const cross = new Request('https://elite.test/api/customer-reviews', {method: 'POST', headers: {Origin: 'https://evil.test', Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'}, body: JSON.stringify(input())}); assert.equal((await m.customerPost(cross)).status, 403);
 assert.equal((await m.customerPost(request(token, input({comment: 'x'.repeat(13000)})))).status, 413);
 assert.equal((await m.customerPost(request(token, input({rating: 6})))).status, 400);
});
test('proof screenshot is owner-only PRIVATE storage and absent from public response', async () => {
 const {id} = await historical(); const login = new Request('https://elite.test/api/auth/owner'); const token = await m.loginOwner(login, {email: 'owner@example.test', password: 'FixturePassword_123'}), cookie = m.ownerCookie(login, token);
 const sharp = (await import('sharp')).default; const bytes = await sharp({create: {width: 20, height: 20, channels: 3, background: '#10273b'}}).png().toBuffer(); const form = new FormData(); form.set('file', new File([bytes], 'private-proof.png', {type: 'image/png'}));
 const ctx = {params: Promise.resolve({id})}, req = new Request('https://elite.test/api/admin/customer-reviews/' + id + '/evidence', {method: 'POST', headers: {Origin: 'https://elite.test', Cookie: cookie}, body: form}); assert.equal((await m.evidencePost(req, ctx)).status, 200);
 const response = await m.evidenceGet(new Request('https://elite.test/api/admin/customer-reviews/' + id + '/evidence', {headers: {Cookie: cookie}}), ctx); assert.equal(response.status, 200); assert.match(response.headers.get('cache-control'), /private, no-store/); assert.match(response.headers.get('content-disposition'), /attachment/); assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
 assert.equal((await newest()).hasEvidence, true); await publish(await newest()); assert.doesNotMatch(JSON.stringify(await m.publicReviews()), /review-evidence|evidence_key|private-proof/);
 const row = (await client.execute({sql:'SELECT evidence_key FROM customer_reviews WHERE id=?',args:[id]})).rows[0]; assert.ok((await readFile(path.join(dir, 'files', row.evidence_key))).length > 0);
});
