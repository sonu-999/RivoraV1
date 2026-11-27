import React, { useState } from 'react';
import { Close, Pause, PlayArrow, Settings, Trash2, Download, Plus, Globe } from './Icons';
import { DownloadItem, SpeedUnit } from '../types/rivora';
import { formatBytes, formatEta, formatProgress, formatSpeed } from '../utils/byteFormatter';
import { FileTile, NetworkDot, RivoraCard } from './RivoraUI';
import { CancelDownloadConfirmDialog } from './Modals';

interface QueueScreenProps {
  activeItem: DownloadItem | null;
  queue: DownloadItem[];
  finished: DownloadItem[];
  wifiSpeedMBps: number;
  cellularSpeedMBps: number;
  isWifiActive: boolean;
  isCellularActive: boolean;
  isWifiConnected: boolean;
  isCellularConnected: boolean;
  isPaused: boolean;
  etaSeconds: number;
  statusMessage: string | null;
  unit: SpeedUnit;
  onOpenDetail: () => void;
  onNavigateToAdd: () => void;
  onNavigateToBrowser: () => void;
  onOpenNetworks: () => void;
  onOpenSettings: () => void;
  onTogglePause: () => void;
  onCancelActive: () => void;
  onStartQueued: (id: string) => void;
  onRemoveQueued: (id: string) => void;
  onOpenFile: (item: DownloadItem) => void;
  onDeleteFinished: (item: DownloadItem) => void;
}

export const QueueScreen: React.FC<QueueScreenProps> = ({
  activeItem,
  queue,
  finished,
  wifiSpeedMBps,
  cellularSpeedMBps,
  isWifiActive,
  isCellularActive,
  isWifiConnected,
  isCellularConnected,
  isPaused,
  etaSeconds,
  statusMessage,
  unit,
  onOpenDetail,
  onNavigateToAdd,
  onNavigateToBrowser,
  onOpenNetworks,
  onOpenSettings,
  onTogglePause,
  onCancelActive,
  onStartQueued,
  onRemoveQueued,
  onOpenFile,
  onDeleteFinished,
}) => {
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const activeCount =
    activeItem && (activeItem.status === 'ACTIVE' || activeItem.status === 'PAUSED') ? 1 : 0;
  const queueCount = queue.length;
  const activeNetworks =
    (isWifiActive && isWifiConnected ? 1 : 0) +
    (isCellularActive && isCellularConnected ? 1 : 0);

  const totalSpeed = isPaused ? 0 : wifiSpeedMBps + cellularSpeedMBps;
  const formattedTotal = formatSpeed(totalSpeed, unit);
  const etaText = isPaused
    ? 'Paused'
    : statusMessage || (etaSeconds > 0 ? formatEta(etaSeconds) : 'Downloading...');

  const progress =
    activeItem && activeItem.totalBytes > 0
      ? Math.max(0, Math.min(1, activeItem.downloadedBytes / activeItem.totalBytes))
      : 0;
  const progressPct = Math.round(progress * 100);

  const isEmpty = activeCount === 0 && queue.length === 0 && finished.length === 0;

  return (
    <div className="relative flex min-h-screen w-full flex-col bg-[#0A0A0B]">
      {/* 1. Top Bar: Rivora Logo & Brand with Network Status Pill & Settings */}
      <header className="flex w-full items-center justify-between px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <img
            src="/logo.png"
            alt="Rivora Logo"
            className="h-7 w-7 rounded-[7px] object-cover"
          />
          <span className="text-[20px] font-bold tracking-tight text-[#EDEDEF]">
            Rivora
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenNetworks}
            className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#17171A] border border-[#343437] px-2.5 py-1.5 text-[11px] font-medium text-[#EDEDEF] hover:border-[#4A4A50] transition-colors cursor-pointer"
          >
            <NetworkDot
              color={
                isWifiConnected && isWifiActive
                  ? '#F36712'
                  : isCellularConnected && isCellularActive
                  ? '#C5C5CB'
                  : '#69696E'
              }
              size={8}
            />
            <span>
              {activeNetworks === 2
                ? '2 networks ▾'
                : activeNetworks === 1
                ? '1 network ▾'
                : 'Offline ▾'}
            </span>
          </button>

          <button
            type="button"
            onClick={onNavigateToBrowser}
            title="Open Rivora Browser with Adblocker"
            className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[#17171A] border border-[#343437] px-2.5 text-[11px] font-medium text-[#EDEDEF] hover:border-[#F36712]/60 transition-colors cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 text-[#FF7A29]" />
            <span>Browser</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-[#17171A] border border-[#343437] text-[#A0A0A7] hover:text-[#EDEDEF] hover:border-[#4A4A50] transition-colors cursor-pointer"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* 2. Queue Content List */}
      <main className="flex flex-1 flex-col gap-3.5 px-4 pb-24">
        {/* Section Header: Downloads */}
        <div className="flex items-center justify-between pt-1 pb-0.5">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#EDEDEF]">
            Downloads
          </h1>
          {(activeCount > 0 || queueCount > 0) && (
            <span
              className="font-mono-rivora text-[10.5px] font-medium tracking-[0.08em]"
              style={{
                color:
                  activeCount > 0 && isPaused
                    ? '#F36712'
                    : activeCount > 0
                    ? '#FF7A29'
                    : '#A0A0A7',
              }}
            >
              {activeCount > 0 && isPaused
                ? '1 PAUSED'
                : activeCount > 0
                ? `${activeCount} DOWNLOADING`
                : `${queueCount} QUEUED`}
            </span>
          )}
        </div>

        {/* CARD 1: Active Multi-Stream Download */}
        {activeItem && (activeItem.status === 'ACTIVE' || activeItem.status === 'PAUSED') && (
          <RivoraCard hasAura onClick={onOpenDetail}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <FileTile extension={activeItem.fileExtension} size="sm" />
                <span className="truncate text-[14.5px] font-semibold text-[#EDEDEF]">
                  {activeItem.fileName}
                </span>
              </div>

              <div
                className="flex shrink-0 items-center gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                <span
                  className="font-mono-rivora text-[12px] font-semibold"
                  style={{ color: isPaused ? '#F36712' : '#FF7A29' }}
                >
                  {progressPct}%
                </span>
                <button
                  type="button"
                  onClick={onTogglePause}
                  aria-label={isPaused ? 'Resume' : 'Pause'}
                  className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-[#222225] border border-[#27272A] text-[#EDEDEF] hover:border-[#343437] cursor-pointer"
                >
                  {isPaused ? (
                    <PlayArrow className="h-4 w-4 text-[#FF7A29]" />
                  ) : (
                    <Pause className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCancelConfirm(true)}
                  aria-label="Cancel"
                  className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-[#222225] border border-[#27272A] text-[#A0A0A7] hover:text-[#FF6B6E] hover:border-[#5C2629] cursor-pointer"
                >
                  <Close className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-mono-rivora text-[11.5px] text-[#A0A0A7]">
                {activeItem.totalBytes > 0
                  ? formatProgress(activeItem.downloadedBytes, activeItem.totalBytes)
                  : formatBytes(activeItem.downloadedBytes)}{' '}
                · {etaText}
              </span>
              <span
                className="shrink-0 font-mono-rivora text-[12.5px] font-bold"
                style={{ color: isPaused ? '#F36712' : '#F36712' }}
              >
                {isPaused ? 'PAUSED' : formattedTotal.text}
              </span>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#333336]">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: isPaused ? '#9F4814' : '#F36712',
                }}
              />
            </div>

            <div className="flex items-center justify-between pt-0.5 text-[11px] font-mono-rivora text-[#85858D]">
              <span>
                {activeItem.completedChunks}/{activeItem.totalChunks} chunks · Tap for telemetry
              </span>
              <span className="text-[#FF7A29]">Inspect ›</span>
            </div>
          </RivoraCard>
        )}

        {/* CARDS 2: Queued Items */}
        {queue.map((item) => (
          <RivoraCard key={item.id}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <FileTile extension={item.fileExtension} size="sm" />
                <span className="truncate text-[13.5px] font-medium text-[#A0A0A7]">
                  {item.fileName}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onStartQueued(item.id)}
                  className="rounded-[6px] bg-[#222225] border border-[#F36712]/50 px-2.5 py-1 text-[11px] font-semibold text-[#FF7A29] hover:bg-[#F36712]/10 cursor-pointer"
                >
                  Start
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveQueued(item.id)}
                  aria-label="Remove queued"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#222225] border border-[#27272A] text-[#A0A0A7] hover:text-[#FF6B6E] cursor-pointer"
                >
                  <Close className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <p className="font-mono-rivora text-[11.5px] text-[#85858D]">
              {item.totalBytes > 0 ? formatBytes(item.totalBytes) : 'Stream'} · Queued (waiting
              for slot)
            </p>
            <div className="h-1.5 w-full rounded-full bg-[#333336]" />
          </RivoraCard>
        ))}

        {/* CARDS 3: Completed Items */}
        {finished.map((item) => (
          <RivoraCard key={item.id} onClick={() => onOpenFile(item)}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <FileTile extension={item.fileExtension} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold text-[#EDEDEF]">
                    {item.fileName}
                  </div>
                  <div className="font-mono-rivora text-[11px] text-[#85858D]">
                    {item.totalBytes > 0 ? formatBytes(item.totalBytes) : 'Completed'} ·{' '}
                    <span className="text-[#FF7A29]">Completed</span> · {item.timeAgo}
                  </div>
                </div>
              </div>

              <div
                className="flex shrink-0 items-center gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => onOpenFile(item)}
                  title="Save file"
                  className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[#222225] border border-[#343437] px-2.5 text-[11.5px] font-medium text-[#EDEDEF] hover:border-[#F36712]/60 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[#FF7A29]" />
                  <span>Save</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteFinished(item)}
                  aria-label="Delete"
                  className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-[#222225] border border-[#27272A] text-[#A0A0A7] hover:text-[#FF6B6E] hover:border-[#5C2629] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </RivoraCard>
        ))}

        {/* Empty State */}
        {isEmpty && (
          <div className="flex flex-1 flex-col items-center justify-center py-20 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#17171A] border border-[#27272A]">
              <Download className="h-7 w-7 text-[#F36712]" />
            </div>
            <p className="text-[16px] font-semibold text-[#EDEDEF]">No active downloads</p>
            <p className="mt-1.5 max-w-[290px] text-[13px] text-[#85858D]">
              Click <span className="font-semibold text-[#FF7A29]">+</span> to paste a URL or
              use the built-in ad-blocked browser to sniff links.
            </p>
            <button
              type="button"
              onClick={onNavigateToBrowser}
              className="mt-4 inline-flex items-center gap-2 rounded-[10px] bg-[#17171A] border border-[#343437] px-4 py-2 text-[12.5px] font-semibold text-[#EDEDEF] hover:border-[#F36712]/60 transition-colors cursor-pointer"
            >
              <Globe className="h-4 w-4 text-[#FF7A29]" />
              <span>Browse & Sniff Links</span>
            </button>
          </div>
        )}
      </main>

      {/* Bottom-Right Floating + Button */}
      <div className="fixed bottom-6 right-5 sm:right-[max(20px,calc(50%-250px))] z-20">
        <button
          type="button"
          onClick={onNavigateToAdd}
          aria-label="Add download"
          className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#F36712] to-[#FF7A29] text-[#0A0A0B] shadow-[0_10px_30px_rgba(243,103,18,0.4)] hover:scale-105 active:scale-95 transition-transform cursor-pointer"
        >
          <Plus className="h-6 w-6 stroke-[2.5]" />
        </button>
      </div>

      {showCancelConfirm && activeItem && (
        <CancelDownloadConfirmDialog
          fileName={activeItem.fileName}
          onConfirmCancel={() => {
            setShowCancelConfirm(false);
            onCancelActive();
          }}
          onDismiss={() => setShowCancelConfirm(false)}
        />
      )}
    </div>
  );
};
