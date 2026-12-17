'use client';
import {useI18n} from '@/components/i18n';

import type { SizeGroup } from '@/modules/catalog/catalog-types';
import { fitValue } from '@/modules/catalog/catalog-types';
export function SizeInfo({group,showStock=true,compact=false}:{group:SizeGroup;showStock?:boolean;compact?:boolean}){const {t}=useI18n();
  return <div className="size-info">
    {showStock&&<p className="size-stock">{t("Stok: ")}<strong>{group.qty??'—'} {t("pcs")}</strong></p>}
    <dl className="size-spec-row">
      {(!compact||group.tagSize?.trim())&&<div><dt>{t("Size on tag")}</dt><dd>{group.tagSize?.trim() || t('Belum tercantum')}</dd></div>}
      <div><dt>{t("Size fit to")}</dt><dd>{fitValue(group)}</dd></div>
      {(!compact||group.lengthCm!=null||group.widthCm!=null)&&<div className="size-measurements"><dt>{t("Details size")}</dt><dd>
        {(!compact||group.lengthCm!=null)&&<span>{t("Panjang: ")}{group.lengthCm==null?t('Belum diukur'):group.lengthCm+t(' cm')}</span>}
        {(!compact||group.widthCm!=null)&&<span>{t("Lebar: ")}{group.widthCm==null?t('Belum diukur'):group.widthCm+t(' cm')}</span>}
      </dd></div>}
    </dl>
  </div>;
}
