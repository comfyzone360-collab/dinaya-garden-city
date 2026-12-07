import fs from 'node:fs';
import path from 'node:path';
import type { Resident } from '../src/types.ts';

function cleanPhone(raw: string | undefined): string {
  if (!raw) return '';
  const cleaned = raw.replace(/^'+/, '').trim();
  if (!cleaned || cleaned === '-') return '';
  return cleaned;
}

function cleanText(raw: string | undefined): string {
  if (!raw) return '';
  const cleaned = raw.replace(/^'+/, '').trim();
  if (!cleaned || cleaned === '-') return '';
  return cleaned;
}

export function loadResidentsFromCsv(): Resident[] {
  const csvPath = path.resolve(
    process.cwd(),
    'public',
    'assets',
    'aistudio',
    'Data_Warga_Dinaya_Garden_City_de72e015.csv',
  );

  if (!fs.existsSync(csvPath)) {
    return [];
  }

  const raw = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r\n|\r|\n/).filter((line) => line.trim().length > 0);

  const residents: Resident[] = [];
  const seenIds = new Set<string>();

  for (const line of lines) {
    const cols = line.split(';');
    if (cols.length < 4) continue;

    const noVal = Number.parseInt((cols[0] ?? '').trim(), 10);
    const blok = cleanText(cols[1]).toUpperCase();
    const noRumah = cleanText(cols[2]);
    const namaKonsumen = cleanText(cols[3]);

    if (!Number.isFinite(noVal) || !blok || !noRumah || !namaKonsumen) {
      continue;
    }

    const noHp = cleanPhone(cols[4]);
    const namaPasangan = cleanText(cols[5]);
    const noHpPasangan = cleanPhone(cols[6]);
    const bidangPekerjaan = cleanText(cols[7]);
    let statusRumah = cleanText(cols[8]);
    let namaPengontrak = cleanText(cols[9]);
    const masaKontrak = cleanText(cols[10]);
    const noHpPengontrak = cleanPhone(cols[11]);

    // Handle CSV row where tenant name was entered in statusRumah column while phone is in col 11
    if (
      statusRumah &&
      !['dikontrakan', 'kontrak', 'milik sendiri', 'dihuni pemilik', 'kosong'].includes(
        statusRumah.toLowerCase(),
      ) &&
      !namaPengontrak &&
      noHpPengontrak
    ) {
      namaPengontrak = statusRumah;
      statusRumah = 'Kontrak';
    }

    if (!statusRumah) {
      statusRumah = namaPengontrak ? 'Kontrak' : 'Dihuni Pemilik';
    } else if (statusRumah.toLowerCase() === 'dikontrakan' || statusRumah.toLowerCase() === 'kontrak') {
      statusRumah = 'Kontrak';
    }

    const paddedNum = /^\d+$/.test(noRumah) ? noRumah.padStart(2, '0') : noRumah;
    let id = `${blok}-${paddedNum}`;
    if (seenIds.has(id)) {
      id = `${blok}-${paddedNum}-${noVal}`;
    }
    seenIds.add(id);

    residents.push({
      id,
      no: noVal,
      blok,
      noRumah,
      namaKonsumen,
      noHp,
      namaPasangan,
      noHpPasangan,
      bidangPekerjaan,
      statusRumah,
      namaPengontrak,
      masaKontrak,
      noHpPengontrak,
      isActive: true,
    });
  }

  return residents;
}
