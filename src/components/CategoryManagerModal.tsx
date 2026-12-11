import { Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AppLang } from '../lib/format.ts';
import { translateCategory } from '../lib/i18n.ts';
import type { TransactionType } from '../types.ts';

interface CategoryManagerModalProps {
  open: boolean;
  initialType: TransactionType;
  kasMasukCategories: string[];
  kasKeluarCategories: string[];
  canDelete?: boolean;
  lang: AppLang;
  onClose: () => void;
  onSaveCategories: (
    nextMasuk: string[],
    nextKeluar: string[],
  ) => void;
}

export function CategoryManagerModal({
  open,
  initialType,
  kasMasukCategories,
  kasKeluarCategories,
  canDelete = true,
  lang,
  onClose,
  onSaveCategories,
}: CategoryManagerModalProps) {
  const isEn = lang === 'en';
  const [tab, setTab] = useState<TransactionType>(initialType);
  const [masukList, setMasukList] = useState<string[]>(kasMasukCategories);
  const [keluarList, setKeluarList] = useState<string[]>(kasKeluarCategories);
  const [newName, setNewName] = useState('');

  useEffect(() => {
    if (open) {
      setTab(initialType);
      setMasukList(kasMasukCategories);
      setKeluarList(kasKeluarCategories);
      setNewName('');
    }
  }, [open, initialType, kasMasukCategories, kasKeluarCategories]);

  if (!open) return null;

  const activeList = tab === 'masuk' ? masukList : keluarList;
  const setActiveList = (next: string[]) => {
    if (tab === 'masuk') setMasukList(next);
    else setKeluarList(next);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newName.trim().slice(0, 80);
    if (!cleaned) return;
    if (activeList.some((c) => c.toLowerCase() === cleaned.toLowerCase())) {
      setNewName('');
      return;
    }
    setActiveList([...activeList, cleaned]);
    setNewName('');
  };

  const handleRemove = (cat: string) => {
    if (activeList.length <= 1) return;
    setActiveList(activeList.filter((c) => c !== cat));
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-[58px] sm:top-[62px] z-40 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cat-modal-title"
    >
      <div className="max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-md overflow-y-auto overflow-x-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 shadow-xl">
        <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-4">
          <div className="min-w-0">
            <h2 id="cat-modal-title" className="font-display text-lg font-bold text-slate-900">
              {isEn ? 'Manage Cash Categories' : 'Kelola Kategori Kas'}
            </h2>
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

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab('masuk')}
            className={`min-h-[40px] rounded-md px-2 sm:px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'masuk' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            {isEn ? 'Inflow Categories' : 'Kategori Kas Masuk'}
          </button>
          <button
            type="button"
            onClick={() => setTab('keluar')}
            className={`min-h-[40px] rounded-md px-2 sm:px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'keluar' ? 'bg-white text-red-700 shadow-xs' : 'text-slate-600'
            }`}
          >
            {isEn ? 'Outflow Categories' : 'Kategori Kas Keluar'}
          </button>
        </div>

        <form onSubmit={handleAdd} className="mt-4 flex items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={isEn ? 'Enter new category name...' : 'Ketik nama kategori baru...'}
            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3.5 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>{isEn ? 'Add' : 'Tambah'}</span>
          </button>
        </form>

        <div className="mt-4 max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {activeList.map((cat) => (
            <div key={cat} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
              <span className="min-w-0 break-words text-slate-800">{translateCategory(cat, lang)}</span>
              {canDelete && (
                <button
                  type="button"
                  onClick={() => handleRemove(cat)}
                  disabled={activeList.length <= 1}
                  aria-label={isEn ? `Delete category ${cat}` : `Hapus kategori ${cat}`}
                  className="min-h-[36px] min-w-[36px] shrink-0 flex items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 sm:flex-initial min-h-[44px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {isEn ? 'Cancel' : 'Batal'}
          </button>
          <button
            type="button"
            onClick={() => onSaveCategories(masukList, keluarList)}
            className="flex-1 sm:flex-initial min-h-[44px] rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 cursor-pointer"
          >
            {isEn ? 'Save Category List' : 'Simpan Daftar Kategori'}
          </button>
        </div>
      </div>
    </div>
  );
}
