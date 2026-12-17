import {cookies} from 'next/headers';
import {LOCALE_COOKIE,localeValue} from './locale';
export async function readLocale(){return localeValue((await cookies()).get(LOCALE_COOKIE)?.value)}
