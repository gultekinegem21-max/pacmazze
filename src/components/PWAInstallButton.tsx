import React, { useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'lobby' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [activeTab, setActiveTab] = useState<'ios' | 'android'>(isIOS ? 'ios' : 'android');

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        onClick={install}
        className={
          variant === 'lobby'
            ? 'w-full py-3 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-bold rounded-2xl text-sm flex items-center justify-center gap-2 transition-colors'
            : 'flex items-center gap-1.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 px-3 py-1.5 text-xs font-bold text-emerald-300 transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Get game</span>
      </button>
    );
  }

  return (
    <>
      <button
        onClick={() => setShowGuide(true)}
        className={
          variant === 'lobby'
            ? 'w-full py-3 bg-stone-800/80 hover:bg-stone-800 border border-stone-700 text-stone-200 font-semibold rounded-2xl text-xs flex items-center justify-center gap-2 transition-colors'
            : 'flex items-center gap-1.5 rounded-full bg-stone-800 hover:bg-stone-700 border border-stone-700 px-3 py-1.5 text-xs font-semibold text-stone-200 transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>Get game</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-stone-900 border border-stone-800 p-6 shadow-2xl space-y-4 text-left">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 flex items-center justify-center">
                <Smartphone className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h3 className="text-lg font-black text-stone-100">Get PACMAZZE</h3>
                <p className="text-xs text-stone-400">Play full-screen & offline on mobile</p>
              </div>
            </div>

            {/* Platform Tabs */}
            <div className="grid grid-cols-2 gap-1 bg-stone-950 p-1 rounded-xl border border-stone-800">
              <button
                type="button"
                onClick={() => setActiveTab('android')}
                className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                  activeTab === 'android'
                    ? 'bg-yellow-400 text-stone-950'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                Android / Web
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ios')}
                className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                  activeTab === 'ios'
                    ? 'bg-yellow-400 text-stone-950'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                iOS / iPhone
              </button>
            </div>

            {activeTab === 'ios' ? (
              <ol className="text-sm text-stone-300 space-y-2 list-decimal list-inside bg-stone-950/60 p-3.5 rounded-2xl border border-stone-800">
                <li>
                  Open PACMAZZE in <strong className="text-stone-100">Safari</strong> on your iPhone or iPad.
                </li>
                <li>
                  Tap the <strong className="text-stone-100">Share</strong> button in the Safari toolbar.
                </li>
                <li>
                  Scroll down and tap <strong className="text-stone-100">Add to Home Screen</strong>.
                </li>
              </ol>
            ) : (
              <ol className="text-sm text-stone-300 space-y-2 list-decimal list-inside bg-stone-950/60 p-3.5 rounded-2xl border border-stone-800">
                <li>
                  Open this page in <strong className="text-stone-100">Chrome on Android</strong>.
                </li>
                <li>
                  Tap the <strong className="text-stone-100">Menu (⋮)</strong> and choose{' '}
                  <strong className="text-stone-100">Install app</strong> or{' '}
                  <strong className="text-stone-100">Add to Home screen</strong>.
                </li>
                <li>
                  Or open the bundled <code className="text-yellow-400">android/</code> Capacitor project in Android Studio to build a native APK.
                </li>
              </ol>
            )}

            <button
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-stone-950 text-sm font-bold transition-colors"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-16 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-stone-950 shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      <span>Offline Mode — Playing with cached game data</span>
    </div>
  );
};
