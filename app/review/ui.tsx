'use client';
import {useI18n} from '@/components/i18n';

import Link from 'next/link';
import {useEffect, useState, useSyncExternalStore, type FormEvent} from 'react';

type State = {submitted: boolean; review: {publicationConsent: boolean} | null};
const subscribeHash = (notify: () => void) => {window.addEventListener('hashchange', notify); return () => window.removeEventListener('hashchange', notify);};
const readHash = () => window.location.hash.slice(1);
export default function ReviewForm() {
 const token = useSyncExternalStore(subscribeHash, readHash, () => '');
 return <ReviewContent key={token} token={token}/>;
}
function ReviewContent({token}: {token: string}) {const {t}=useI18n();
 const [state, setState] = useState<State | null>(null), [rating, setRating] = useState(0), [name, setName] = useState(''), [comment, setComment] = useState(''), [consent, setConsent] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true);
 useEffect(() => {
  const controller = new AbortController();
  async function load() {
   const value = token;
   if (!/^[a-f0-9]{64}$/.test(value)) throw new Error('Buka tautan review pribadi yang diberikan tim ELITE.VTG.');
   const r = await fetch('/api/customer-reviews', {headers: {Authorization: 'Bearer ' + value}, cache: 'no-store', credentials: 'omit', signal: controller.signal});
   const data = await r.json(); if (!r.ok) throw new Error(data.error);
   if (!controller.signal.aborted) {setState(data);}
  }
  void load().catch(e => {if (!controller.signal.aborted && e.name !== 'AbortError') setError(e.message || 'Tautan belum dapat dibuka.');}).finally(() => {if (!controller.signal.aborted) setLoading(false);});
  return () => controller.abort();
 }, [token]);
 async function submit(event: FormEvent) {
  event.preventDefault(); if (busy) return; setBusy(true); setError('');
  try {const r = await fetch('/api/customer-reviews', {method: 'POST', credentials: 'omit', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token}, body: JSON.stringify({action: 'submit', rating, displayName: name || 'Customer ELITE', comment, publicationConsent: consent})}); const data = await r.json(); if (!r.ok) throw new Error(data.error); setState({submitted: true, review: {publicationConsent: data.publicationConsent}});} catch (e) {setError(e instanceof Error ? e.message : 'Review belum terkirim. Isian tetap tersimpan; coba lagi.');} finally {setBusy(false);}
 }
 async function withdraw() {
  setBusy(true); setError('');
  try {const r = await fetch('/api/customer-reviews', {method: 'POST', credentials: 'omit', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token}, body: JSON.stringify({action: 'withdraw'})}); const d = await r.json(); if (!r.ok) throw new Error(d.error); setState({submitted: true, review: {publicationConsent: false}});} catch (e) {setError(e instanceof Error ? e.message : 'Belum dapat mencabut izin. Coba lagi.');} finally {setBusy(false);}
 }
 return <main className="customer-review-form-page"><Link className="customer-reviews-brand" href="/">{t("elite.vtg")}</Link><section className="customer-review-form-panel"><p className="customer-review-eyebrow">{t("YOUR ELITE EXPERIENCE")}</p><h1>{t("Ceritakan pengalaman Anda.")}</h1>{loading ? <p role="status">{t("Memeriksa tautan review…")}</p> : state?.submitted ? <div><p className="customer-review-success" role="status">{t("Terima kasih. Feedback Anda sudah diterima.")}</p><p>{state.review?.publicationConsent ? t('Review akan diperiksa tim ELITE sebelum ditampilkan di website.') : t('Feedback Anda bersifat privat dan tidak ditampilkan di website.')}</p>{state.review?.publicationConsent && <button type="button" className="customer-review-link-button" onClick={() => void withdraw()} disabled={busy}>{t("Tarik izin publikasi")}</button>}<br/><Link className="customer-reviews-back" href="/">{t("Kembali ke koleksi")}</Link></div> : state ? <><p>{t("Rating jujur Anda membantu kami. Nama asli, foto, alamat, dan nomor HP tidak diperlukan.")}</p><form onSubmit={submit}><fieldset><legend>{t("Pengalaman belanja Anda")}</legend><div className="customer-review-stars" aria-label={t("Rating")}><>{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" aria-label={`${n} bintang`} aria-pressed={rating === n} onClick={() => setRating(n)}>{n <= rating ? t('★') : t('☆')}</button>)}</></div><p className="review-private-note">{rating ? `${rating} dari 5 bintang` : t('Pilih 1–5 bintang.')}</p></fieldset><div><label htmlFor="review-name">{t("Nama tampilan (opsional)")}</label><input id="review-name" maxLength={40} autoComplete="off" placeholder={t("Nama singkat atau alias")} value={name} onChange={e => setName(e.target.value)}/></div><div><label htmlFor="review-comment">{t("Cerita Anda (opsional)")}</label><textarea id="review-comment" maxLength={2000} placeholder={t("Bagaimana pengalaman Anda bersama ELITE? Hindari menulis data pribadi.")} value={comment} onChange={e => setComment(e.target.value)}/></div><label className="review-consent"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/><span>{t("Saya mengizinkan nama tampilan, rating, dan komentar ini dipublikasikan di website ELITE.VTG. ")}<small>{t("Opsional. Tanpa centang, feedback tetap dikirim secara privat.")}</small></span></label><button className="customer-review-submit" disabled={busy || !rating}>{busy ? t('Mengirim…') : t('Kirim review')}</button><p className="review-private-note">{t("Semua rating diterima. Izin publikasi dapat ditarik melalui tautan ini selama berlaku, atau dengan menghubungi tim ELITE.")}</p></form></> : null}{error && <p className="customer-review-alert" role="alert">{t(error)}</p>}</section></main>;
}
