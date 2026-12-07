import fs from 'node:fs';
import path from 'node:path';
import { parseResidentsCsv } from '../shared/csvParser.ts';
import type { Resident } from '../src/types.ts';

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

  const raw = fs.readFileSync(csvPath, 'utf8');
  return parseResidentsCsv(raw);
}
