import { CheckCircle2, Clock, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDateId, formatRupiah, getShortMonthLabel, type AppLang } from '../lib/format.ts';
import { translateHouseStatus } from '../lib/i18n.ts';
import type { DuesPayment, Resident } from '../types.ts';

interface ResidentModalProps {
  open: boolean;
  mode: 'view' | 'edit' | 'create';
  resident: Resident | null;
  duesPayments: DuesPayment[];
  year: number;
  isPengurus: boolean;
  lang: AppLang;
  onClose: () => void;
  onSaveResident: (
    mode: 'edit' | 'create',
    payload: Partial<Resident> & { blok: string; noRumah: string; namaKonsumen: string },
  ) => void;
}

export function ResidentModal({
  open,
  mode: initialMode,
  resident,
  duesPayments,
  year,
  isPengurus,
  lang,
  onClose,
  onSaveResident,
}: ResidentModalProps) {
  const isEn = lang === 'en';
  const [mode, setMode] = useState<'view' | 'edit' | 'create'>(initialMode);
  const [blok, setBlok] = useState('');
  const [noRumah, setNoRumah] = useState('');
  const [namaKonsumen, setNamaKonsumen] = useState('');
  const [noHp, setNoHp] = useState('');
  const [namaPasangan, setNamaPasangan] = useState('');
  const [statusRumah, setStatusRumah] = useState('Dihuni Pemilik');
  const [namaPengontrak, setNamaPengontrak] = useState('');
  const [noHpPengontrak, setNoHpPengontrak] = useState('');
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setBlok(resident?.blok ?? 'A');
      setNoRumah(resident?.noRumah ?? '');
      setNamaKonsumen(resident?.namaKonsumen ?? '');
      setNoHp(resident?.noHp ?? '');
      setNamaPasangan(resident?.namaPasangan ?? '');
      setStatusRumah(resident?.statusRumah ?? 'Dihuni Pemilik');
      setNamaPengontrak(resident?.namaPengontrak ?? '');
      setNoHpPengontrak(resident?.noHpPengontrak ?? '');
      setIsActive(resident?.isActive ?? true);
    }
  }, [open, initialMode, resident]);

  if (!open) return null;

  const residentDues = resident
    ? duesPayments.filter((d) => d.residentId === resident.id)
    : [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!blok.trim() || !noRumah.trim() || !namaKonsumen.trim()) return;
    onSaveResident(mode === 'create' ? 'create' : 'edit', {
      id: resident?.id,
      blok: blok.trim().toUpperCase(),
      noRumah: noRumah.trim(),
      namaKonsumen: namaKonsumen.trim(),
      noHp: noHp.trim(),
      namaPasangan: namaPasangan.trim(),
      statusRumah,
      namaPengontrak: namaPengontrak.trim(),
      noHpPengontrak: noHpPengontrak.trim(),
      isActive,
    });
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-[58px] sm:top-[62px] z-40 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resident-modal-title"
    >
      <div className="max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-xl overflow-y-auto overflow-x-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 shadow-xl">
        <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-4">
          <div className="min-w-0">
            <h2 id="resident-modal-title" className="font-display text-lg font-bold text-slate-900">
              {mode === 'create'
                ? isEn
                  ? 'Add New Resident'
                  : 'Tambah Data Warga Baru'
                : mode === 'edit'
                  ? isEn
                    ? `Edit Unit ${resident?.id ?? ''}`
                    : `Edit Unit ${resident?.id ?? ''}`
                  : isEn
                    ? `Unit ${resident?.id ?? ''} Dues Card`
                    : `Kartu Iuran Unit ${resident?.id ?? ''}`}
            </h2>
            {resident && mode !== 'create' && (
              <p className="mt-1 text-xs text-slate-500 break-words">
                {isEn ? 'Owner' : 'Pemilik'}: {resident.namaKonsumen}
                {resident.namaPasangan
                  ? ` · ${isEn ? 'Spouse' : 'Pasangan'}: ${resident.namaPasangan}`
                  : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Tutup'}
            className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {mode === 'view' && resident ? (
          <div className="mt-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="min-w-0">
                <div className="text-slate-500">
                  {isEn ? 'Occupancy Status' : 'Status Hunian'}
                </div>
                <div className="mt-0.5 font-semibold text-slate-900 break-words">
                  {translateHouseStatus(resident.statusRumah, lang)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">
                  {isEn ? 'Occupant / Tenant' : 'Penghuni / Pengontrak'}
                </div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {resident.namaPengontrak || resident.namaKonsumen}
                </div>
              </div>
              {isPengurus && (
                <>
                  <div>
                    <div className="text-slate-500">
                      {isEn ? 'Owner Phone' : 'No. HP Pemilik'}
                    </div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-slate-900">
                      {resident.noHp || '-'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">
                      {isEn ? 'Spouse / Tenant Phone' : 'No. HP Pasangan / Pengontrak'}
                    </div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-slate-900">
                      {resident.noHpPengontrak || resident.noHpPasangan || '-'}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                {isEn ? `Dues History ${year}` : `Riwayat Iuran Tahun ${year}`}
              </h3>
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {Array.from({ length: 12 }, (_, idx) => {
                  const m = idx + 1;
                  const period = `${year}-${String(m).padStart(2, '0')}`;
                  const payment = residentDues.find((d) => d.period === period);
                  return (
                    <div
                      key={period}
                      className={`rounded-lg border p-2.5 text-xs ${
                        payment
                          ? 'border-teal-200 bg-teal-50/60 text-teal-900'
                          : 'border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{getShortMonthLabel(m, lang)}</span>
                        {payment ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-teal-700" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                        )}
                      </div>
                      <div className="mt-1 font-mono-tabular text-[11px]">
                        {payment ? formatRupiah(payment.amount) : isEn ? 'Unpaid' : 'Belum'}
                      </div>
                      {payment && (
                        <div className="mt-0.5 text-[10px] text-teal-700">
                          {formatDateId(payment.paidAt, lang)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
              {isPengurus ? (
                <button
                  type="button"
                  onClick={() => setMode('edit')}
                  className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  {isEn ? 'Edit Resident' : 'Edit Data Warga'}
                </button>
              ) : (
                <div />
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                {isEn ? 'Close' : 'Tutup'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {isEn ? 'Block' : 'Blok'}
                </label>
                <input
                  type="text"
                  value={blok}
                  onChange={(e) => setBlok(e.target.value)}
                  disabled={mode === 'edit'}
                  required
                  placeholder={isEn ? 'Example: A' : 'Contoh: A'}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase text-slate-900 disabled:bg-slate-100 focus:border-teal-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {isEn ? 'House No.' : 'No. Rumah'}
                </label>
                <input
                  type="text"
                  value={noRumah}
                  onChange={(e) => setNoRumah(e.target.value)}
                  disabled={mode === 'edit'}
                  required
                  placeholder={isEn ? 'Example: 12' : 'Contoh: 12'}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900 disabled:bg-slate-100 focus:border-teal-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {isEn ? 'Owner Name' : 'Nama Pemilik / Konsumen'}
                </label>
                <input
                  type="text"
                  value={namaKonsumen}
                  onChange={(e) => setNamaKonsumen(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {isEn ? 'Owner Phone' : 'No. HP Pemilik'}
                </label>
                <input
                  type="text"
                  value={noHp}
                  onChange={(e) => setNoHp(e.target.value)}
                  placeholder="08..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {isEn ? 'Spouse Name' : 'Nama Pasangan'}
                </label>
                <input
                  type="text"
                  value={namaPasangan}
                  onChange={(e) => setNamaPasangan(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {isEn ? 'Occupancy Status' : 'Status Rumah'}
                </label>
                <select
                  value={statusRumah}
                  onChange={(e) => setStatusRumah(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                >
                  <option value="Dihuni Pemilik">{isEn ? 'Owner Occupied' : 'Dihuni Pemilik'}</option>
                  <option value="Kontrak">{isEn ? 'Rented' : 'Kontrak'}</option>
                  <option value="Kosong">{isEn ? 'Vacant' : 'Kosong'}</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {isEn ? 'Tenant Name (If Any)' : 'Nama Pengontrak (Jika Ada)'}
                </label>
                <input
                  type="text"
                  value={namaPengontrak}
                  onChange={(e) => setNamaPengontrak(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {isEn ? 'Tenant Phone' : 'No. HP Pengontrak'}
                </label>
                <input
                  type="text"
                  value={noHpPengontrak}
                  onChange={(e) => setNoHpPengontrak(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
              />
              <span>
                {isEn
                  ? 'Active resident subject to monthly dues'
                  : 'Warga aktif wajib iuran bulanan'}
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 sm:flex-initial min-h-[44px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {isEn ? 'Cancel' : 'Batal'}
              </button>
              <button
                type="submit"
                className="flex-1 sm:flex-initial min-h-[44px] rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 cursor-pointer"
              >
                {isEn ? 'Save Resident' : 'Simpan Data Warga'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
