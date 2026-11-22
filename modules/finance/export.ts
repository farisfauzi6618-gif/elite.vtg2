import {statusLabel,expenseKind,categoryLabel,cashPurpose,partyLabel,adjustmentLabel,explainFinanceIssue} from './language';
import {overview} from './report';
function cell(value:unknown){const v=typeof value==='number'?String(value):String(value??'').replace(/^[=+\-@\t\r]/,"'$&");return '"'+v.replaceAll('"','""')+'"'}
export function csvCell(value:unknown){return cell(value)}
export async function financeCsv(month:string){
 const d=await overview(month),rows:unknown[][]=[['ELITE Finance',month,statusLabel(d.status),d.report.policy],['Jenis','ID','Nama / kategori','Uang penjualan barang','Modal barang','Biaya khusus','Biaya bersama','Untung / rugi barang','Kakak','Adik','Belum ditentukan bagiannya']];
 for(const u of d.report.units)rows.push(['unit',u.id,u.name,u.revenue,u.cogs??'BELUM DIISI',u.direct,u.shared,u.net??'Belum dapat dihitung',u.kakak,u.adik,u.unallocated??'Belum dapat dihitung']);
 rows.push([],['Biaya','ID','Kategori','Nominal','Pembayar','Jenis','Status']);for(const e of d.expenses)rows.push(['biaya',e.id,categoryLabel(e.category),e.amount,partyLabel(e.paid_by),expenseKind(e.kind),e.voided?'Dibatalkan':'Dicatat']);
 rows.push([],['Koreksi','ID','Jenis','Nominal','Pihak','Koreksi modal','Referensi','Alasan']);for(const a of d.adjustments)rows.push(['koreksi',a.id,adjustmentLabel(a.kind),a.amount,partyLabel(a.party),a.capital_delta,a.reference,a.reason]);
 rows.push([],['Transfer tercatat','ID','Jenis','Nominal','Pihak','Arah','Tanggal','Referensi']);for(const c of d.cash)rows.push(['kas',c.id,cashPurpose(c.kind),c.amount,partyLabel(c.party),c.direction==='out'?'Usaha ke pihak':'Pihak ke usaha',c.paid_on,c.reference]);
 rows.push([],['Untung / rugi usaha',d.report.businessResult??'Belum dapat dihitung'],['Untung / rugi Kakak',d.report.parties.KAKAK.netResult],['Untung / rugi Adik',d.report.parties.ADIK.netResult],['Belum ditentukan bagiannya',d.report.unallocatedResult??'Belum dapat dihitung'],['Jumlah cocok',d.report.reconciled?'Ya':'Belum'],['Perlu diperiksa',d.report.blockers.map(explainFinanceIssue).join('; ')],['Perubahan setelah bulan ditutup',d.extraWarnings.map(explainFinanceIssue).join('; ')]);
 return new Response('\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename=elite-finance-${month}.csv`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
