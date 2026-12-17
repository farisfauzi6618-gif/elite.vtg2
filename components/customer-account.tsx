'use client';
import {useI18n} from '@/components/i18n';

import { useEffect, useState, type FormEvent } from 'react';
import {readCustomer,invalidateCustomer} from '@/modules/catalog/customer-request';
import {visibleRefresh} from '@/modules/catalog/visible-refresh';
import type {PurchasePromotion} from '@/modules/order/first-purchase';
import { UserRound, LockKeyhole, Eye, EyeOff, LogOut } from 'lucide-react';
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import type { CustomerProfile } from '@/modules/catalog/customer-types';
import {LoyaltyCard} from '@/components/loyalty-card';
import {MemberInvite} from '@/components/member-invite';
import {CustomerBirthday} from '@/components/customer-birthday';
import {CustomerPasswordRecovery} from '@/components/customer-password-recovery';

export function CustomerAccount({inviteMembers=false,showOrdersLink=true,signedOutLabel='Masuk'}:{inviteMembers?:boolean;showOrdersLink?:boolean;signedOutLabel?:string}={}) {const {t}=useI18n();
  const [promotion,setPromotion]=useState<PurchasePromotion|null>(null);
  const promotionMessage=promotion?.state==='available'?'Diskon pembelian pertama 5% tersedia, maksimal Rp50.000 dan diterapkan otomatis saat memenuhi syarat.':
    promotion?.state==='reserved'?'Voucher pembelian pertama masih terikat ke invoice '+(promotion.orderType==='reserve'?'Reserve.':'sebelumnya.')+' Cek statusnya di Pesanan saya.':
    promotion?.state==='redeemed'?'Promo pembelian pertama sudah terpakai.':
    promotion?.state==='ineligible'?'Pembelian pertama di akun ini sudah dikonfirmasi. Promo 5% hanya berlaku pada pembelian pertama.':null;
  const [customer, setCustomer] = useState<CustomerProfile | null>(null), [open, setOpen] = useState(false), [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [name, setName] = useState(''), [identity, setIdentity] = useState(''), [password, setPassword] = useState(''), [showPassword, setShowPassword] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    async function load() {
      try { const value = await readCustomer(); if (active) { setCustomer(value.customer);setPromotion(value.promotion); setError(''); } }
      catch { if (active) setError('Akun belum dapat dimuat. Tutup dan buka lagi untuk mencoba.'); }
      finally { if (active) setLoading(false); }
    }
    void load();
    const focus = () => { void load(); };
    const stop=visibleRefresh(focus);window.addEventListener('elite:customer-change',focus);
    return () => { active = false; stop();window.removeEventListener('elite:customer-change',focus); };
  }, [open]);
  function changeMode(value: 'login' | 'register' | 'forgot') { setMode(value); setError(''); setPassword(''); setShowPassword(false); }
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    setBusy(true);
    try {
      const reply = await fetch('/api/customer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: mode, identity, password, ...(mode === 'register' ? { name, consent } : {}) }) });
      const value = await reply.json() as {customer:CustomerProfile;error?:string};
      if (!reply.ok) throw new Error(value.error || 'Akun belum dapat dibuka. Coba lagi.');
      setCustomer(value.customer); setPassword(''); setShowPassword(false); setOpen(false);invalidateCustomer();window.dispatchEvent(new Event('elite:customer-change'));
    } catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true); setError('');
    try {
      const reply = await fetch('/api/customer', { method: 'DELETE' });
      if (!reply.ok) throw new Error((await reply.json() as {error?:string}).error || 'Belum berhasil keluar. Coba lagi.');
      setCustomer(null); setPassword(''); setOpen(false);invalidateCustomer();window.dispatchEvent(new Event('elite:customer-change'));
    } catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  }
  return <><div className="account-navigation">{showOrdersLink&&<a className="quiet-link account-orders-link" href={customer?'/pesanan':'/lacak'}>{customer?t('Pesanan saya'):t('Lacak pesanan')}</a>}<Dialog open={open} onOpenChange={value => { setOpen(value); if (!value) { setPassword(''); setShowPassword(false); } }}>
    <DialogTrigger asChild><button type="button" className="quiet-link account-trigger" aria-label={customer ? t('Buka akun pelanggan') : t('Masuk atau daftar pelanggan')}><UserRound size={19} aria-hidden="true"/><span>{customer ? t('Akun saya') : t(signedOutLabel)}</span></button></DialogTrigger>
    <DialogContent className="customer-account-dialog">
      <DialogHeader><DialogTitle>{customer ? t('Akun saya') : mode === 'forgot' ? t('Lupa kata sandi?') : mode === 'register' ? t('Daftar') : t('Masuk')}</DialogTitle><DialogDescription>{customer ? t('Lihat pesanan, nomor resi, dan data penerima Anda.') : mode === 'forgot' ? t('Pulihkan akses menggunakan email atau nomor HP terdaftar.') : mode === 'register' ? t('Daftar untuk diskon 5% harga barang pada pembelian pertama, maksimal Rp50.000. Diskon otomatis saat Anda login.') : t('Masuk dengan email atau nomor HP yang Anda gunakan saat mendaftar.')}</DialogDescription></DialogHeader>
      {error && <p className="notice error" role="alert">{t(error)}</p>}
      {loading ? <p role="status">{t("Memuat akun…")}</p> : customer ? <div className="customer-profile">{promotionMessage&&<p className="account-benefit">{t(promotionMessage)}</p>}<dl><div><dt>{t("Nama lengkap")}</dt><dd>{customer.name}</dd></div><div><dt>{customer.email ? t('Email') : t('Nomor HP')}</dt><dd>{customer.identity}</dd></div>{customer.birthday && <div><dt>{t("Ulang tahun")}</dt><dd>{new Date(customer.birthday + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</dd></div>}</dl><CustomerBirthday key={customer.identity} customer={customer} onChange={setCustomer}/><a className="button secondary" href="/pesanan">{t("Pesanan saya")}</a>{open&&<LoyaltyCard/>}<button type="button" className="button secondary" disabled={busy} onClick={() => void logout()}><LogOut size={17}/>{busy ? t('Keluar…') : t('Keluar dari akun')}</button></div> : mode === 'forgot' ? <CustomerPasswordRecovery initialIdentity={identity} onBack={()=>changeMode('login')}/> : <form onSubmit={submit} className="customer-account-form">
        {mode === 'register' && <label htmlFor="customer-name">{t("Nama lengkap")}<input id="customer-name" name="name" autoComplete="name" required minLength={2} maxLength={120} value={name} onChange={e => setName(e.target.value)} placeholder={t("Nama lengkap Anda")}/></label>}
        <label htmlFor="customer-identity">{t("Email / nomor HP")}<div className="account-input-icon"><UserRound size={18} aria-hidden="true"/><input id="customer-identity" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={254} value={identity} onChange={e => setIdentity(e.target.value)} placeholder={t("nama@email.com / 08xxxxxxxxxx")}/></div></label>
        <label htmlFor="customer-password">{t("Kata sandi")}<div className="account-input-icon"><LockKeyhole size={18} aria-hidden="true"/><input id="customer-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required minLength={mode === 'register' ? 12 : 1} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} placeholder={mode === 'register' ? t('Minimal 12 karakter') : t('Kata sandi Anda')}/><button type="button" className="account-password-toggle" aria-label={showPassword ? t('Sembunyikan kata sandi') : t('Tampilkan kata sandi')} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={18}/> : <Eye size={18}/>}</button></div></label>
        {mode === 'login'&&<button type="button" className="text-button account-forgot" onClick={()=>changeMode('forgot')}>{t("Lupa kata sandi?")}</button>}
        {mode === 'register' && <><label className="account-consent"><input type="checkbox" checked={consent} required onChange={e => setConsent(e.target.checked)}/><span>{t("Saya setuju data ini disimpan untuk akun dan proses belanja ELITE.VTG.")}</span></label></>}
        <button className="button primary account-submit" disabled={busy || (mode === 'register' && !consent)}>{busy ? t('Memproses…') : mode === 'register' ? t('Buat akun baru') : t('Masuk')}</button>
        <p className="account-switch">{mode === 'register' ? t('Sudah punya akun?') : t('Belum punya akun?')} <button type="button" className="text-button" onClick={() => changeMode(mode === 'register' ? 'login' : 'register')}>{mode === 'register' ? t('Login di sini') : t('Daftar di sini')}</button></p>
        <p className="account-guest-note">{t("Anda tetap bisa belanja tanpa membuat akun.")}</p>
      </form>}
    </DialogContent>
  </Dialog></div>{inviteMembers&&<MemberInvite eligible={!loading&&!error&&customer===null} blocked={open} onJoin={()=>{changeMode('register');setOpen(true)}}/>}</>;
}
