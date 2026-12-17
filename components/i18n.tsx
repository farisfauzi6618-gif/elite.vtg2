'use client';
import {createContext,useContext,useEffect,useMemo,useState,type ReactNode} from 'react';
import {LOCALE_COOKIE,localeValue,type Locale} from '@/modules/i18n/locale';
import {translate} from '@/modules/i18n/translate';
const LanguageContext=createContext<{locale:Locale;setLocale:(locale:Locale)=>void}>({locale:'id',setLocale:()=>{}});
export function LanguageProvider({initialLocale,children}:{initialLocale:Locale;children:ReactNode}){
 const [locale,setLocale]=useState(initialLocale);
 useEffect(()=>{document.documentElement.lang=locale},[locale]);
 const value=useMemo(()=>({locale,setLocale:(next:Locale)=>{const language=localeValue(next);setLocale(language);try{document.cookie=LOCALE_COOKIE+'='+language+'; Path=/; Max-Age=31536000; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');localStorage.setItem(LOCALE_COOKIE,language)}catch{/* Language still works for this page if browser storage is unavailable. */}}}),[locale]);
 return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
export function useI18n(){const {locale,setLocale}=useContext(LanguageContext);return {locale,setLocale,t:(value:string)=>translate(locale,value)}}
export function L({text}:{text:string}){const {t}=useI18n();return <>{t(text)}</>}
export function LanguageSwitcher(){const {locale,setLocale}=useI18n();return <div className="language-switcher" role="group" aria-label={locale==='en'?'Website language':'Bahasa website'}>{(['id','en'] as const).map(language=><button key={language} type="button" lang={language} aria-pressed={locale===language} onClick={()=>setLocale(language)}>{language.toUpperCase()}</button>)}</div>}
