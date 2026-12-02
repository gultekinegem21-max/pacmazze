import React, { useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'lobby' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [isDownloading, setIsDownloading] = useState(false);

  if (isInstalled) {
    return null;
  }

  const triggerDirectDownload = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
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
    } finally {
      setIsDownloading(false);
    }
  };

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    await triggerDirectDownload();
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
