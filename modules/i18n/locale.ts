export type Locale='id'|'en';
export const LOCALE_COOKIE='elite_language';
export function localeValue(value:unknown):Locale{return value==='en'?'en':'id'}
