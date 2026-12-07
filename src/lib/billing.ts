import { jsPDF } from 'jspdf';
import type { CommunitySettings, PaymentMethod, Resident } from '../types.ts';
import { formatDateId, formatPeriodLabel, formatRupiah, type AppLang } from './format.ts';
import { translatePaymentMethod } from './i18n.ts';

export interface BillingPayload {
  kind: 'receipt' | 'invoice';
  receiptNo: string;
  resident: Resident;
  items: Array<{ period: string; amount: number }>;
  paidAt?: string;
  method?: PaymentMethod;
  note?: string;
  settings: CommunitySettings;
}

export function normalizeWhatsAppPhone(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

export function buildBillingText(payload: BillingPayload, lang: AppLang = 'id'): string {
  const { kind, receiptNo, resident, items, paidAt, method, note, settings } = payload;
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  const ownerLabel = lang === 'en' ? 'Owner' : 'Pemilik';
  const residentName = resident.namaPengontrak
    ? `${resident.namaPengontrak} (${ownerLabel}: ${resident.namaKonsumen})`
    : resident.namaKonsumen;

  const lines: string[] = [];

  if (lang === 'en') {
    if (kind === 'receipt') {
      lines.push(`*MONTHLY DUES PAYMENT RECEIPT*`);
      lines.push(`*${settings.communityName.toUpperCase()}*`);
      lines.push(`Receipt No: ${receiptNo}`);
      lines.push(`Payment Date: ${formatDateId(paidAt ?? '', 'en')}`);
      lines.push(`--------------------------------`);
      lines.push(`Unit: *Block ${resident.blok} No. ${resident.noRumah}* (${resident.id})`);
      lines.push(`Resident: ${residentName}`);
      lines.push(`Method: ${translatePaymentMethod(method ?? 'Transfer', 'en')}`);
      lines.push(`--------------------------------`);
      lines.push(`*Month Breakdown:*`);
      for (const item of items) {
        lines.push(`• ${formatPeriodLabel(item.period, 'en')} : ${formatRupiah(item.amount)}`);
      }
      lines.push(`--------------------------------`);
      lines.push(`*Total Paid: ${formatRupiah(total)}*`);
      lines.push(`Status: *PAID*`);
      if (note) {
        lines.push(`Note: ${note}`);
      }
      lines.push(``);
      lines.push(`Thank you for your contribution.`);
      lines.push(`Treasurer: ${settings.treasurerName}`);
    } else {
      lines.push(`*MONTHLY DUES BILLING INVOICE*`);
      lines.push(`*${settings.communityName.toUpperCase()}*`);
      lines.push(`Invoice No: ${receiptNo}`);
      lines.push(`--------------------------------`);
      lines.push(`Dear Mr./Ms.:`);
      lines.push(`*${residentName}*`);
      lines.push(`Unit: *Block ${resident.blok} No. ${resident.noRumah}* (${resident.id})`);
      lines.push(`--------------------------------`);
      lines.push(
        items.length > 1
          ? `*Arrears Breakdown (${items.length} Months):*`
          : `*Unpaid Monthly Dues:*`,
      );
      for (const item of items) {
        lines.push(`• ${formatPeriodLabel(item.period, 'en')} : ${formatRupiah(item.amount)}`);
      }
      lines.push(`--------------------------------`);
      lines.push(`*Total Due: ${formatRupiah(total)}*`);
      if (settings.bankInfo) {
        lines.push(``);
        lines.push(`Payment can be transferred to:`);
        lines.push(`${settings.bankInfo}`);
      }
      lines.push(``);
      lines.push(`Please confirm after making your payment. Thank you.`);
      lines.push(`Treasurer: ${settings.treasurerName}`);
    }
    return lines.join('\n');
  }

  if (kind === 'receipt') {
    lines.push(`*BUKTI PEMBAYARAN IURAN KAS*`);
    lines.push(`*${settings.communityName.toUpperCase()}*`);
    lines.push(`No. Bukti: ${receiptNo}`);
    lines.push(`Tanggal Bayar: ${formatDateId(paidAt ?? '', 'id')}`);
    lines.push(`--------------------------------`);
    lines.push(`Unit: *Blok ${resident.blok} No. ${resident.noRumah}* (${resident.id})`);
    lines.push(`Warga: ${residentName}`);
    lines.push(`Metode: ${method ?? 'Transfer'}`);
    lines.push(`--------------------------------`);
    lines.push(`*Rincian Bulan:*`);
    for (const item of items) {
      lines.push(`• ${formatPeriodLabel(item.period, 'id')} : ${formatRupiah(item.amount)}`);
    }
    lines.push(`--------------------------------`);
    lines.push(`*Total Dibayar: ${formatRupiah(total)}*`);
    lines.push(`Status: *LUNAS*`);
    if (note) {
      lines.push(`Catatan: ${note}`);
    }
    lines.push(``);
    lines.push(`Terima kasih atas partisipasi Anda.`);
    lines.push(`Bendahara: ${settings.treasurerName}`);
  } else {
    lines.push(`*BILLING TAGIHAN IURAN KAS*`);
    lines.push(`*${settings.communityName.toUpperCase()}*`);
    lines.push(`No. Tagihan: ${receiptNo}`);
    lines.push(`--------------------------------`);
    lines.push(`Kepada Yth. Bapak/Ibu:`);
    lines.push(`*${residentName}*`);
    lines.push(`Unit: *Blok ${resident.blok} No. ${resident.noRumah}* (${resident.id})`);
    lines.push(`--------------------------------`);
    lines.push(
      items.length > 1
        ? `*Rincian Tunggakan (${items.length} Bulan):*`
        : `*Rincian Iuran Belum Dibayar:*`,
    );
    for (const item of items) {
      lines.push(`• ${formatPeriodLabel(item.period, 'id')} : ${formatRupiah(item.amount)}`);
    }
    lines.push(`--------------------------------`);
    lines.push(`*Total Tagihan: ${formatRupiah(total)}*`);
    if (settings.bankInfo) {
      lines.push(``);
      lines.push(`Pembayaran dapat ditransfer ke:`);
      lines.push(`${settings.bankInfo}`);
    }
    lines.push(``);
    lines.push(`Mohon konfirmasi setelah melakukan pembayaran. Terima kasih.`);
    lines.push(`Bendahara: ${settings.treasurerName}`);
  }

  return lines.join('\n');
}

export function buildWhatsAppUrl(payload: BillingPayload, lang: AppLang = 'id'): string {
  const rawPhone =
    payload.resident.noHpPengontrak ||
    payload.resident.noHp ||
    payload.resident.noHpPasangan;
  const phone = normalizeWhatsAppPhone(rawPhone);
  const text = encodeURIComponent(buildBillingText(payload, lang));
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}

export function downloadBillingPdf(payload: BillingPayload, lang: AppLang = 'id'): void {
  const { kind, receiptNo, resident, items, paidAt, method, note, settings } = payload;
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  const ownerLabel = lang === 'en' ? 'Owner' : 'Pemilik';
  const residentName = resident.namaPengontrak
    ? `${resident.namaPengontrak} (${ownerLabel}: ${resident.namaKonsumen})`
    : resident.namaKonsumen;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a5',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 14;

  // Forest header banner matching Dinaya Garden City brand
  doc.setFillColor(18, 35, 32);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setTextColor(198, 165, 98);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(settings.communityName.toUpperCase(), 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(226, 232, 240);
  doc.text(
    lang === 'en'
      ? kind === 'receipt'
        ? 'RESIDENT DUES PAYMENT RECEIPT'
        : 'RESIDENT DUES BILLING INVOICE'
      : kind === 'receipt'
        ? 'BUKTI PEMBAYARAN IURAN KAS WARGA'
        : 'SURAT TAGIHAN IURAN KAS WARGA',
    14,
    19,
  );

  doc.setFontSize(8);
  doc.text(receiptNo, pageWidth - 14, 19, { align: 'right' });

  y = 38;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(
    lang === 'en'
      ? `Unit: Block ${resident.blok} No. ${resident.noRumah} (${resident.id})`
      : `Unit: Blok ${resident.blok} No. ${resident.noRumah} (${resident.id})`,
    14,
    y,
  );

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    lang === 'en' ? `Resident: ${residentName}` : `Warga: ${residentName}`,
    14,
    y,
    { maxWidth: pageWidth - 28 },
  );

  y += 6;
  if (kind === 'receipt') {
    doc.text(
      lang === 'en'
        ? `Payment Date: ${formatDateId(paidAt ?? '', 'en')}   |   Method: ${translatePaymentMethod(method ?? 'Transfer', 'en')}`
        : `Tanggal Bayar: ${formatDateId(paidAt ?? '', 'id')}   |   Metode: ${method ?? 'Transfer'}`,
      14,
      y,
    );
  } else {
    doc.text(
      lang === 'en'
        ? `Status: Unpaid (${items.length} ${items.length > 1 ? 'months' : 'month'})`
        : `Status: Belum Lunas (${items.length} bulan)`,
      14,
      y,
    );
  }

  y += 7;
  doc.setDrawColor(203, 213, 225);
  doc.line(14, y, pageWidth - 14, y);
  y += 7;

  // Table header
  doc.setFillColor(241, 245, 249);
  doc.rect(14, y - 4.5, pageWidth - 28, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(lang === 'en' ? 'Billing Period' : 'Periode Iuran', 17, y);
  doc.text(lang === 'en' ? 'Amount' : 'Nominal', pageWidth - 17, y, { align: 'right' });
  y += 6.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  for (const item of items) {
    if (y > 165) {
      doc.addPage();
      y = 18;
    }
    doc.text(formatPeriodLabel(item.period, lang), 17, y);
    doc.text(formatRupiah(item.amount), pageWidth - 17, y, { align: 'right' });
    doc.setDrawColor(226, 232, 240);
    doc.line(14, y + 2, pageWidth - 14, y + 2);
    y += 7;
  }

  y += 3;
  doc.setFillColor(240, 253, 250);
  doc.rect(14, y - 4.5, pageWidth - 28, 9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 118, 110);
  doc.text(
    lang === 'en'
      ? kind === 'receipt'
        ? 'TOTAL PAID'
        : 'TOTAL DUE'
      : kind === 'receipt'
        ? 'TOTAL LUNAS'
        : 'TOTAL TAGIHAN',
    17,
    y + 1,
  );
  doc.text(formatRupiah(total), pageWidth - 17, y + 1, { align: 'right' });

  y += 12;
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  if (note) {
    doc.text(`${lang === 'en' ? 'Note' : 'Catatan'}: ${note}`, 14, y, {
      maxWidth: pageWidth - 28,
    });
    y += 6;
  }
  if (kind === 'invoice' && settings.bankInfo) {
    doc.text(
      `${lang === 'en' ? 'Payment Account' : 'Rekening Pembayaran'}: ${settings.bankInfo}`,
      14,
      y,
      {
        maxWidth: pageWidth - 28,
      },
    );
    y += 6;
  }

  y += 6;
  doc.setTextColor(15, 23, 42);
  doc.text(
    lang === 'en' ? 'Community Treasurer' : 'Bendahara Paguyuban',
    pageWidth - 14,
    y,
    { align: 'right' },
  );
  y += 5;
  doc.setFont('helvetica', 'bold');
  doc.text(settings.treasurerName, pageWidth - 14, y, { align: 'right' });

  const filePrefix =
    lang === 'en'
      ? kind === 'receipt'
        ? 'Payment_Receipt'
        : 'Dues_Invoice'
      : kind === 'receipt'
        ? 'Bukti_Bayar'
        : 'Tagihan_Iuran';
  const periodTag = items[0]?.period ?? 'iuran';
  doc.save(`${filePrefix}_${resident.id}_${periodTag}.pdf`);
}
