import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';
import type { AppLang } from '../lib/format.ts';

export function PWAInstallButton({ lang = 'id' }: { lang?: AppLang }) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const isEn = lang === 'en';

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
      >
        {isInstallable ? (
          <Download className="h-3.5 w-3.5 text-teal-700" />
        ) : (
          <Smartphone className="h-3.5 w-3.5 text-teal-700" />
        )}
        <span>{isEn ? 'Install App' : 'Install di HP'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-x-0 bottom-0 top-[58px] sm:top-[62px] z-40 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-md overflow-y-auto overflow-x-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/logo-dinaya.png"
                  alt="Logo Dinaya Garden City"
                  className="h-11 w-11 shrink-0 rounded-xl object-cover"
                />
                <div className="min-w-0">
                  <h3 id="pwa-guide-title" className="font-display text-base font-bold text-slate-900">
                    {isEn ? 'Install Dinaya Kas on Mobile' : 'Install Dinaya Kas di HP'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {isEn
                      ? 'Quick app-like access from your Android or iPhone home screen.'
                      : 'Akses cepat seperti aplikasi dari layar utama Android & iPhone.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={isEn ? 'Close' : 'Tutup'}
                className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm text-slate-700">
              {(!isAndroid || isIOS) && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="font-display text-xs font-bold text-slate-900">
                    {isEn ? 'For iPhone / iPad (Safari)' : 'Untuk iPhone / iPad (Safari)'}
                  </div>
                  {isEn ? (
                    <ol className="mt-2 list-decimal pl-4 space-y-1.5 text-xs leading-relaxed text-slate-600">
                      <li>Open this page in the <strong>Safari</strong> browser.</li>
                      <li>Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</li>
                      <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                      <li>Tap <strong>Add</strong> — the Dinaya Garden City icon will appear on your home screen.</li>
                    </ol>
                  ) : (
                    <ol className="mt-2 list-decimal pl-4 space-y-1.5 text-xs leading-relaxed text-slate-600">
                      <li>Buka halaman ini menggunakan browser <strong>Safari</strong>.</li>
                      <li>Ketuk ikon <strong>Bagikan (Share)</strong> di bilah bawah/atas Safari.</li>
                      <li>Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.</li>
                      <li>Ketuk <strong>Tambah</strong>, ikon Dinaya Garden City akan muncul di layar utama.</li>
                    </ol>
                  )}
                </div>
              )}

              {(!isIOS || isAndroid) && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="font-display text-xs font-bold text-slate-900">
                    {isEn ? 'For Android (Chrome)' : 'Untuk Android (Chrome)'}
                  </div>
                  {isEn ? (
                    <ol className="mt-2 list-decimal pl-4 space-y-1.5 text-xs leading-relaxed text-slate-600">
                      <li>Open this page using <strong>Google Chrome</strong>.</li>
                      <li>Tap the three-dots menu <strong>⋮</strong> at the top-right corner.</li>
                      <li>Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                    </ol>
                  ) : (
                    <ol className="mt-2 list-decimal pl-4 space-y-1.5 text-xs leading-relaxed text-slate-600">
                      <li>Buka halaman ini menggunakan browser <strong>Google Chrome</strong>.</li>
                      <li>Ketuk menu titik tiga <strong>⋮</strong> di pojok kanan atas Chrome.</li>
                      <li>Pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.</li>
                    </ol>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 min-h-[46px] w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              {isEn ? 'Got It' : 'Mengerti'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator({ lang = 'id' }: { lang?: AppLang }) {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-18 left-4 right-4 z-50 flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg sm:bottom-4 sm:right-auto">
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>
        {lang === 'en'
          ? 'Offline Mode — Showing last saved data'
          : 'Mode Offline — Menampilkan data terakhir yang tersimpan'}
      </span>
    </div>
  );
}
