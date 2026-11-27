import React, { useEffect, useRef, useState } from 'react';
import { ProbeResult } from '../types/rivora';
import { formatBytes } from '../utils/byteFormatter';
import { Globe } from './Icons';
import {
  FileTile,
  FolderOutlineIcon,
  NetworkDot,
  RivoraButton,
  RivoraCard,
} from './RivoraUI';

interface AddDownloadScreenProps {
  queueCount: number;
  isWifiConnected: boolean;
  isCellularConnected: boolean;
  isWifiActive: boolean;
  isCellularActive: boolean;
  onNavigateToQueue: () => void;
  onNavigateToBrowser: () => void;
  onStartDownload: (params: {
    url: string;
    fileName: string;
    fileExtension: string;
    totalBytes: number;
    isResumable: boolean;
    destinationPath: string;
  }) => void;
}

const SAMPLE_LINKS = [
  {
    label: 'Rivora Suite (32 MB .zip)',
    url: '/api/sample-file/rivora-suite-32mb.zip',
  },
  {
    label: 'Linux Netboot (64 MB .iso)',
    url: '/api/sample-file/linux-kernel-64mb.iso',
  },
  {
    label: 'Studio Master (16 MB .flac)',
    url: '/api/sample-file/studio-master-16mb.flac',
  },
];

export const AddDownloadScreen: React.FC<AddDownloadScreenProps> = ({
  queueCount,
  isWifiConnected,
  isCellularConnected,
  isWifiActive,
  isCellularActive,
  onNavigateToQueue,
  onNavigateToBrowser,
  onStartDownload,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [validationWarning, setValidationWarning] = useState<string | null>(null);
  const [savePath] = useState('Downloads/Rivora/');
  const [selectedTorrentName, setSelectedTorrentName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setIsChecking(false);
      setProbe(null);
      setProbeError(null);
      setValidationWarning(null);
      return;
    }

    // Local .torrent file picked via browser file input
    if (trimmed.startsWith('local-torrent://')) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsChecking(true);
      setProbe(null);
      setProbeError(null);
      setValidationWarning(null);

      try {
        const res = await fetch('/api/probe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: trimmed }),
        });
        const data = (await res.json()) as ProbeResult;
        if (cancelled) return;

        setIsChecking(false);
        if (!data.isSuccess) {
          setProbe(null);
          setProbeError(data.errorMessage || 'Link is unreachable or invalid');
        } else if (!data.isDownloadable) {
          setProbe(null);
          setValidationWarning(
            data.validationWarning ||
              'This link points to an HTML web page rather than a downloadable file.'
          );
        } else {
          setProbe(data);
        }
      } catch {
        if (cancelled) return;
        setIsChecking(false);
        setProbeError('Failed to reach probe service');
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [urlInput]);

  const handleTorrentPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedTorrentName(file.name);
    setUrlInput(`local-torrent://${file.name}`);
    setIsChecking(false);
    setProbeError(null);
    setValidationWarning(null);
    setProbe({
      url: `magnet:?xt=urn:btih:${file.name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)}&dn=${encodeURIComponent(file.name)}`,
      fileName: file.name,
      fileExtension: 'TORRENT',
      totalBytes: Math.max(file.size * 512, 96 * 1024 * 1024),
      isResumable: true,
      isDownloadable: true,
      isSuccess: true,
    });
  };

  const isDownloadReady =
    probe !== null && !isChecking && probeError === null && validationWarning === null;

  const sizeLabel = probe
    ? probe.totalBytes > 0
      ? formatBytes(probe.totalBytes)
      : probe.fileExtension === 'TORRENT'
      ? 'Torrent'
      : 'Stream'
    : '';

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#0A0A0B] px-4 pb-8">
      {/* 1. Top Bar with Queue Shortcut Pill */}
      <header className="flex w-full items-center justify-between py-3.5">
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
            onClick={onNavigateToBrowser}
            className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#17171A] border border-[#343437] px-2.5 py-1.5 text-[12px] font-medium text-[#EDEDEF] hover:border-[#F36712]/60 cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 text-[#FF7A29]" />
            <span>Browser</span>
          </button>

          <button
            type="button"
            onClick={onNavigateToQueue}
            className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#17171A] border border-[#343437] px-3 py-1.5 text-[12px] font-medium text-[#EDEDEF] hover:border-[#4A4A50] cursor-pointer"
          >
            <span>Queue{queueCount > 0 ? ` (${queueCount})` : ''}</span>
            <span className="text-[#A0A0A7]">›</span>
          </button>
        </div>
      </header>

      {/* 2. Hero Add Download Card */}
      <div className="mt-2">
        <RivoraCard>
          <div>
            <h1 className="text-[18px] font-semibold text-[#EDEDEF]">Add download</h1>
            <p className="mt-0.5 font-mono-rivora text-[10px] tracking-[0.08em] text-[#85858D]">
              URL · MAGNET · TORRENT
            </p>
          </div>

          {/* URL Input Field */}
          <div className="flex items-center gap-2 rounded-[12px] bg-[#202022] border border-[#343437] px-3.5 py-3 focus-within:border-[#F36712]">
            <input
              type="text"
              value={urlInput}
              onChange={(e) => {
                setSelectedTorrentName(null);
                setUrlInput(e.target.value);
              }}
              placeholder="Paste direct file URL, magnet link, or pick a sample below..."
              className="w-full bg-transparent font-mono-rivora text-[12.5px] text-[#EDEDEF] placeholder-[#69696E] focus:outline-none"
            />
            {urlInput && (
              <button
                type="button"
                onClick={() => {
                  setUrlInput('');
                  setSelectedTorrentName(null);
                }}
                className="shrink-0 font-mono-rivora text-[11px] text-[#85858D] hover:text-[#EDEDEF] cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          {/* Quick-Test Bonded Sample Payloads */}
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_LINKS.map((s) => (
              <button
                key={s.url}
                type="button"
                onClick={() => {
                  setSelectedTorrentName(null);
                  setUrlInput(s.url);
                }}
                className={`rounded-[7px] border px-2.5 py-1 font-mono-rivora text-[10.5px] transition-colors cursor-pointer ${
                  urlInput === s.url
                    ? 'bg-[#F36712]/20 border-[#F36712]/60 text-[#FF7A29]'
                    : 'bg-[#222225] border-[#27272A] text-[#A0A0A7] hover:text-[#EDEDEF] hover:border-[#343437]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* Probing / Validation Status */}
          {isChecking && (
            <div className="flex items-center gap-2.5 rounded-[12px] bg-[#222225] border border-[#27272A] px-3.5 py-3">
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#F36712] border-t-transparent" />
              <span className="font-mono-rivora text-[12px] text-[#A0A0A7]">
                Probing link headers & range support...
              </span>
            </div>
          )}

          {probeError && (
            <div className="rounded-[12px] bg-[#381A1C] border border-[#5C2629] px-3.5 py-2.5 text-[12px] text-[#FF6B6E]">
              {probeError}
            </div>
          )}

          {validationWarning && (
            <div className="rounded-[12px] bg-[#382C18] border border-[#6B481B] px-3.5 py-2.5 text-[12px] text-[#E5A044]">
              {validationWarning}
            </div>
          )}

          {probe && !isChecking && !probeError && !validationWarning && (
            <div className="flex items-center gap-3 rounded-[14px] bg-[#222225] border border-[#27272A] p-3">
              <FileTile extension={probe.fileExtension} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-semibold text-[#EDEDEF]">
                  {probe.fileName}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono-rivora text-[11px] text-[#A0A0A7]">
                  <span>{sizeLabel}</span>
                  <span>·</span>
                  <span className="text-[#FF7A29]">
                    {probe.isResumable ? 'resumable · multi-stream' : 'single-stream'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Save Destination Row */}
          <div className="flex items-center justify-between pt-1">
            <span className="text-[13.5px] text-[#A0A0A7]">Destination</span>
            <div className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#1B1B1F] border border-[#2E2E38] px-2.5 py-1.5">
              <FolderOutlineIcon className="h-3.5 w-3.5 text-[#EDEDEF]" />
              <span className="font-mono-rivora text-[11.5px] text-[#EDEDEF]">{savePath}</span>
            </div>
          </div>

          {/* Torrent File Row */}
          <div className="flex items-center justify-between">
            <span className="text-[13.5px] text-[#A0A0A7]">Torrent file</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".torrent"
              onChange={handleTorrentPicked}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#1B1B1F] border border-[#2E2E38] px-2.5 py-1.5 hover:border-[#3E3E4A] cursor-pointer"
            >
              <FolderOutlineIcon className="h-3.5 w-3.5 text-[#EDEDEF]" />
              <span
                className="max-w-[180px] truncate text-[12px] font-medium"
                style={{ color: selectedTorrentName ? '#FF7A29' : '#EDEDEF' }}
              >
                {selectedTorrentName || 'Open .torrent'}
              </span>
            </button>
          </div>

          {/* Networks Pills Row */}
          <div className="flex items-center justify-between">
            <span className="text-[13.5px] text-[#A0A0A7]">Networks</span>
            <div className="flex items-center gap-2">
              {isWifiConnected && isWifiActive && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F36712]/20 border border-[#F36712]/50 px-2.5 py-1 text-[12px] font-medium text-[#EDEDEF]">
                  <NetworkDot color="#FF7A29" size={7} />
                  <span>Wi-Fi</span>
                </span>
              )}
              {isCellularConnected && isCellularActive && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C5C5CB]/20 border border-[#C5C5CB]/40 px-2.5 py-1 text-[12px] font-medium text-[#EDEDEF]">
                  <NetworkDot color="#FFFFFF" size={7} />
                  <span>Cellular</span>
                </span>
              )}
              {(!isWifiConnected || !isWifiActive) &&
                (!isCellularConnected || !isCellularActive) && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1E1E22] border border-[#27272A] px-2.5 py-1 text-[12px] font-medium text-[#85858D]">
                    <NetworkDot color="#69696E" size={7} hasHalo={false} />
                    <span>Offline</span>
                  </span>
                )}
            </div>
          </div>

          {/* Bottom Action Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <RivoraButton
              text="Cancel"
              variant="dark"
              onClick={() => {
                setUrlInput('');
                onNavigateToQueue();
              }}
            />

            {isChecking ? (
              <div className="inline-flex h-[38px] items-center justify-center rounded-[8px] bg-[#382C18] border border-[#6B481B] px-4 text-[13px] font-semibold text-[#E5A044]">
                Checking...
              </div>
            ) : (
              <button
                type="button"
                disabled={!isDownloadReady}
                onClick={() => {
                  if (!probe) return;
                  onStartDownload({
                    url: probe.url || urlInput.trim(),
                    fileName: probe.fileName,
                    fileExtension: probe.fileExtension,
                    totalBytes: probe.totalBytes,
                    isResumable: probe.isResumable,
                    destinationPath: savePath,
                  });
                }}
                className={`inline-flex h-[38px] items-center justify-center rounded-[8px] border px-4 text-[13.5px] font-semibold transition-colors ${
                  isDownloadReady
                    ? 'bg-[#E5A044] border-[#E5A044] text-[#17171A] hover:bg-[#F36712] hover:border-[#F36712] hover:text-white cursor-pointer'
                    : 'bg-white/10 border-white/15 text-white/35 cursor-not-allowed'
                }`}
              >
                Download
              </button>
            )}
          </div>
        </RivoraCard>
      </div>
    </div>
  );
};
