import React, { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

async function downloadStandaloneGame() {
  try {
    const res = await fetch('/api/download-game');
    if (!res.ok) {
      throw new Error('Download failed');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'PACMAZZE.html';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    const link = document.createElement('a');
    link.href = '/api/download-game';
    link.download = 'PACMAZZE.html';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'lobby' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [isDownloading, setIsDownloading] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isDownloading) return;
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setIsDownloading(true);
    try {
      await downloadStandaloneGame();
    } finally {
      setIsDownloading(false);
    }
  };

  if (isInstallable) {
    return (
      <button
        onClick={handleClick}
        disabled={isDownloading}
        className={
          variant === 'lobby'
            ? 'w-full py-3 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-bold rounded-2xl text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60'
            : 'flex items-center gap-1.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 px-3 py-1.5 text-xs font-bold text-emerald-300 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60'
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{isDownloading ? 'Downloading...' : 'Get game'}</span>
      </button>
    );
  }

  return (
    <button
      onClick={handleClick}
      disabled={isDownloading}
      className={
        variant === 'lobby'
          ? 'w-full py-3 bg-stone-800/80 hover:bg-stone-800 border border-stone-700 text-stone-200 font-semibold rounded-2xl text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-60'
          : 'flex items-center gap-1.5 rounded-full bg-stone-800 hover:bg-stone-700 border border-stone-700 px-3 py-1.5 text-xs font-semibold text-stone-200 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60'
      }
    >
      <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
      <span>{isDownloading ? 'Downloading...' : 'Get game'}</span>
    </button>
  );
};

export const DownloadAppBanner: React.FC<{ hidden?: boolean }> = ({ hidden = false }) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const [visible, setVisible] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [nextDelayMs, setNextDelayMs] = useState(() => 8000 + Math.floor(Math.random() * 10000));

  useEffect(() => {
    if (isInstalled || visible) return;
    const timer = window.setTimeout(() => {
      setVisible(true);
    }, nextDelayMs);
    return () => window.clearTimeout(timer);
  }, [isInstalled, visible, nextDelayMs]);

  if (isInstalled || hidden || !visible || (!isOnline && !isInstallable)) {
    return null;
  }

  const scheduleLater = (minMs: number, spreadMs: number) => {
    setVisible(false);
    setNextDelayMs(minMs + Math.floor(Math.random() * spreadMs));
  };

  const handleDownload = async () => {
    if (isDownloading) return;
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        setVisible(false);
        return;
      }
    }
    setIsDownloading(true);
    try {
      await downloadStandaloneGame();
    } finally {
      setIsDownloading(false);
      scheduleLater(300000, 120000);
    }
  };

  return (
    <div
      role="region"
      aria-label="Download app prompt"
      className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-sm flex items-center justify-between gap-3 rounded-2xl bg-stone-900/95 backdrop-blur-md border border-emerald-500/35 px-4 py-3 shadow-2xl shadow-black/60"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
          <Smartphone className="w-4 h-4 text-emerald-400" />
        </div>
        <span className="text-sm font-bold text-stone-100 truncate">Download App?</span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={handleDownload}
          disabled={isDownloading}
          className="flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 px-3.5 py-2 text-xs font-extrabold text-stone-950 transition-all disabled:opacity-60"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{isDownloading ? 'Saving...' : 'Download'}</span>
        </button>
        <button
          onClick={() => scheduleLater(120000, 120000)}
          aria-label="Close download prompt"
          className="p-1.5 rounded-xl text-stone-400 hover:text-stone-100 hover:bg-stone-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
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
