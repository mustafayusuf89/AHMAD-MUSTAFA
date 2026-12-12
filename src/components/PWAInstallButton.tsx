import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
      >
        {isInstallable ? <Download className="w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}
        <span>Pasang Apps</span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Ikon Miles"
                  className="w-11 h-11 rounded-xl border border-[#800020]/20 shrink-0"
                />
                <div>
                  <h3 id="pwa-install-title" className="text-base font-semibold text-slate-900">
                    Pasang Miles di Telefon / Komputer
                  </h3>
                  <p className="text-xs text-slate-500">Ikon skrin utama &amp; mod aplikasi penuh</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Tutup panduan"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="text-sm text-slate-700 space-y-2.5">
                <p>Untuk pengguna <strong>iPhone / iPad (Safari)</strong>:</p>
                <ol className="list-decimal pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
                  <li>Buka pautan aplikasi ini terus dalam pelayar <strong>Safari</strong>.</li>
                  <li>Tekan ikon <strong>Kongsi (Share)</strong> di bar bawah atau atas Safari.</li>
                  <li>Tatal ke bawah dan pilih <strong>Tambah ke Skrin Utama (Add to Home Screen)</strong>.</li>
                  <li>Tekan <strong>Tambah (Add)</strong> — ikon Miles akan muncul seperti aplikasi biasa.</li>
                </ol>
              </div>
            ) : (
              <div className="text-sm text-slate-700 space-y-3">
                <p className="text-xs text-slate-600">
                  Miles telah sedia dipasang terus ke skrin utama telefon atau komputer tanpa perlu Play Store / App Store:
                </p>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2 text-xs text-slate-700">
                  <div>
                    <strong className="text-slate-900">Android (Google Chrome):</strong>
                    <p className="mt-0.5 text-slate-600">
                      Buka pautan aplikasi di Chrome → tekan menu <strong>⋮</strong> di kanan atas → pilih{' '}
                      <strong>Pasang aplikasi (Install app)</strong> atau <strong>Tambah ke skrin utama</strong>.
                    </p>
                  </div>
                  <div className="border-t border-slate-200 pt-2">
                    <strong className="text-slate-900">iPhone / iPad (Safari):</strong>
                    <p className="mt-0.5 text-slate-600">
                      Buka pautan aplikasi di Safari → tekan ikon <strong>Kongsi (Share)</strong> → pilih{' '}
                      <strong>Tambah ke Skrin Utama (Add to Home Screen)</strong>.
                    </p>
                  </div>
                  <div className="border-t border-slate-200 pt-2">
                    <strong className="text-slate-900">Komputer (Chrome / Edge):</strong>
                    <p className="mt-0.5 text-slate-600">
                      Klik ikon <strong>Pasang / Install</strong> di hujung kanan bar alamat pelayar.
                    </p>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full min-h-[44px] py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg transition-colors"
            >
              Faham, Tutup
            </button>
          </div>
        </div>
      )}
    </>
  );
}
