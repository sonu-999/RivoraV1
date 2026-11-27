import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Close,
  Download,
  FileDown,
  Home,
  RotateCw,
  Shield,
  ShieldAlert,
} from './Icons';
import {
  BrowsePageResult,
  BrowseResponse,
  ProbeResult,
  SniffedLink,
} from '../types/rivora';
import { formatBytes } from '../utils/byteFormatter';
import {
  FileTile,
  NetworkDot,
  RivoraButton,
  RivoraCard,
  RivoraInsetBox,
  RivoraSwitch,
} from './RivoraUI';

interface BrowserScreenProps {
  isWifiConnected: boolean;
  isWifiActive: boolean;
  isCellularConnected: boolean;
  isCellularActive: boolean;
  onBackToDownloads: () => void;
  onStartDownload: (params: {
    url: string;
    fileName: string;
    fileExtension: string;
    totalBytes: number;
    isResumable: boolean;
    destinationPath: string;
  }) => boolean;
  onOpenDetail: () => void;
}

const BOOKMARKS = [
  { label: 'Rivora Hub', url: 'rivora://hub' },
  { label: 'Ubuntu ISO', url: 'https://releases.ubuntu.com/24.04/' },
  { label: 'F-Droid APKs', url: 'https://f-droid.org/en/packages/' },
  { label: 'Archive Media', url: 'https://archive.org/details/opensource_movies' },
];

const DIRECT_DL_EXT_RE =
  /\.(mp4|mkv|avi|mov|webm|mp3|flac|wav|ogg|m4a|zip|rar|7z|tar|gz|xz|iso|img|dmg|apk|xapk|exe|msi|deb|rpm|pdf|epub|torrent)(\?.*)?$/i;

export const BrowserScreen: React.FC<BrowserScreenProps> = ({
  isWifiConnected,
  isWifiActive,
  isCellularConnected,
  isCellularActive,
  onBackToDownloads,
  onStartDownload,
  onOpenDetail,
}) => {
  const [addressInput, setAddressInput] = useState('rivora://hub');
  const [history, setHistory] = useState<string[]>(['rivora://hub']);
  const [historyIdx, setHistoryIdx] = useState(0);
  const [adblockEnabled, setAdblockEnabled] = useState(true);
  const [sessionBlockedTotal, setSessionBlockedTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [page, setPage] = useState<BrowsePageResult | null>(null);

  // Drawers & Modals
  const [showSnifferDrawer, setShowSnifferDrawer] = useState(false);
  const [showAdblockDrawer, setShowAdblockDrawer] = useState(false);
  const [interceptedProbe, setInterceptedProbe] = useState<ProbeResult | null>(null);
  const [isProbingLink, setIsProbingLink] = useState(false);
  const [snifferFilter, setSnifferFilter] = useState<string>('all');

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const adblockRef = useRef(adblockEnabled);
  adblockRef.current = adblockEnabled;

  const probeAndIntercept = useCallback(async (targetUrl: string) => {
    setIsProbingLink(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl }),
      });
      const data = (await res.json()) as ProbeResult;
      if (data.isSuccess && data.isDownloadable) {
        setInterceptedProbe(data);
      } else {
        setErrorMsg(data.validationWarning || data.errorMessage || 'Link is not a direct download');
      }
    } catch {
      setErrorMsg('Failed to probe download link');
    } finally {
      setIsProbingLink(false);
    }
  }, []);

  const loadPage = useCallback(
    async (rawTarget: string, useAdblock: boolean, pushHistory = true) => {
      const target = rawTarget.trim() || 'rivora://hub';
      setIsLoading(true);
      setErrorMsg(null);

      try {
        const res = await fetch(
          `/api/browse?url=${encodeURIComponent(target)}&adblock=${useAdblock ? '1' : '0'}`
        );
        const data = (await res.json()) as BrowseResponse & { error?: string };

        if (!res.ok || data.error) {
          setErrorMsg(data.error || 'Failed to load webpage');
          setIsLoading(false);
          return;
        }

        if (data.type === 'download') {
          setInterceptedProbe(data.probe);
          setIsLoading(false);
          return;
        }

        setPage(data);
        setAddressInput(data.finalUrl);
        if (useAdblock && data.blockedCount > 0) {
          setSessionBlockedTotal((prev) => prev + data.blockedCount);
        }

        if (pushHistory) {
          setHistory((prev) => {
            const sliced = prev.slice(0, historyIdx + 1);
            if (sliced[sliced.length - 1] === data.finalUrl) return sliced;
            const next = [...sliced, data.finalUrl];
            setHistoryIdx(next.length - 1);
            return next;
          });
        }
      } catch {
        setErrorMsg('Network error while loading page');
      } finally {
        setIsLoading(false);
      }
    },
    [historyIdx]
  );

  // Initial load into Rivora Web Hub
  useEffect(() => {
    void loadPage('rivora://hub', true, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Attach safe click interceptor inside sandboxed iframe document (scripts disabled via CSP & sandbox)
  const handleIframeLoad = useCallback(() => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;

    const onClick = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      const anchor = target?.closest('a') as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (!href) return;

      ev.preventDefault();
      ev.stopPropagation();

      if (
        href.startsWith('magnet:') ||
        href.startsWith('/api/sample-file/') ||
        anchor.hasAttribute('download') ||
        DIRECT_DL_EXT_RE.test(href)
      ) {
        void probeAndIntercept(href);
      } else {
        void loadPage(href, adblockRef.current, true);
      }
    };

    doc.addEventListener('click', onClick);
  }, [loadPage, probeAndIntercept]);

  const handleGoBack = () => {
    if (historyIdx <= 0) return;
    const prevIdx = historyIdx - 1;
    setHistoryIdx(prevIdx);
    void loadPage(history[prevIdx], adblockEnabled, false);
  };

  const handleGoForward = () => {
    if (historyIdx >= history.length - 1) return;
    const nextIdx = historyIdx + 1;
    setHistoryIdx(nextIdx);
    void loadPage(history[nextIdx], adblockEnabled, false);
  };

  const handleToggleAdblock = () => {
    const next = !adblockEnabled;
    setAdblockEnabled(next);
    void loadPage(page?.finalUrl || addressInput, next, false);
  };

  const sniffedLinks = page?.sniffedLinks ?? [];
  const filteredSniffed =
    snifferFilter === 'all'
      ? sniffedLinks
      : sniffedLinks.filter((l) => l.category === snifferFilter);

  return (
    <div className="relative flex h-screen w-full flex-col bg-[#0A0A0B]">
      {/* 1. Browser Top Address & Adblock Toolbar */}
      <header className="flex flex-col gap-2 bg-[#131317] border-b border-[#27272A] px-3 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToDownloads}
            title="Back to Downloads"
            className="flex h-8 shrink-0 items-center gap-0.5 rounded-[8px] bg-[#17171A] border border-[#27272A] px-2 text-[12.5px] font-semibold text-[#EDEDEF] hover:border-[#F36712]/60 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4 text-[#FF7A29]" />
            <span>Queue</span>
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadPage(addressInput, adblockEnabled, true);
            }}
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-[10px] bg-[#202022] border border-[#343437] px-2.5 py-1.5 focus-within:border-[#F36712]"
          >
            <input
              type="text"
              value={addressInput}
              onChange={(e) => setAddressInput(e.target.value)}
              placeholder="Enter URL or search web..."
              className="w-full min-w-0 bg-transparent font-mono-rivora text-[12px] text-[#EDEDEF] placeholder-[#69696E] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Reload or Go"
              className="shrink-0 text-[#A0A0A7] hover:text-[#FF7A29] cursor-pointer"
            >
              <RotateCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin text-[#FF7A29]' : ''}`} />
            </button>
          </form>

          {/* Ghostery Open-Source Adblocker Shield Pill */}
          <button
            type="button"
            onClick={() => setShowAdblockDrawer(true)}
            title="Open-Source Adblocker"
            className={`flex h-8 shrink-0 items-center gap-1 rounded-[8px] border px-2 font-mono-rivora text-[11px] font-semibold transition-colors cursor-pointer ${
              adblockEnabled
                ? 'bg-[#F36712]/15 border-[#F36712]/50 text-[#FF7A29]'
                : 'bg-[#222225] border-[#343437] text-[#85858D]'
            }`}
          >
            {adblockEnabled ? (
              <Shield className="h-3.5 w-3.5" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5" />
            )}
            <span>{adblockEnabled ? page?.blockedCount ?? 0 : 'OFF'}</span>
          </button>
        </div>

        {/* Navigation + Bookmarks Strip */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={historyIdx <= 0}
              onClick={handleGoBack}
              aria-label="Back"
              className="flex h-7 w-7 items-center justify-center rounded-[7px] bg-[#17171A] border border-[#27272A] text-[#EDEDEF] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={historyIdx >= history.length - 1}
              onClick={handleGoForward}
              aria-label="Forward"
              className="flex h-7 w-7 items-center justify-center rounded-[7px] bg-[#17171A] border border-[#27272A] text-[#EDEDEF] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void loadPage('rivora://hub', adblockEnabled, true)}
              aria-label="Browser Hub"
              className="flex h-7 w-7 items-center justify-center rounded-[7px] bg-[#17171A] border border-[#27272A] text-[#A0A0A7] hover:text-[#FF7A29] cursor-pointer"
            >
              <Home className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar">
            {BOOKMARKS.map((bm) => (
              <button
                key={bm.url}
                type="button"
                onClick={() => void loadPage(bm.url, adblockEnabled, true)}
                className={`shrink-0 rounded-[6px] border px-2 py-0.5 font-mono-rivora text-[10.5px] transition-colors cursor-pointer ${
                  page?.finalUrl === bm.url
                    ? 'bg-[#222225] border-[#F36712]/60 text-[#FF7A29]'
                    : 'bg-[#17171A] border-[#27272A] text-[#A0A0A7] hover:text-[#EDEDEF]'
                }`}
              >
                {bm.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Error / Probing Banner */}
      {(errorMsg || isProbingLink) && (
        <div
          className={`flex items-center justify-between px-3.5 py-2 text-[12px] ${
            isProbingLink
              ? 'bg-[#382C18] border-b border-[#6B481B] text-[#E5A044]'
              : 'bg-[#381A1C] border-b border-[#5C2629] text-[#FF6B6E]'
          }`}
        >
          <span className="truncate font-mono-rivora">
            {isProbingLink ? 'Sniffing download headers...' : errorMsg}
          </span>
          {!isProbingLink && (
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="ml-2 shrink-0 text-white/70 hover:text-white cursor-pointer"
            >
              <Close className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* 2. Sandboxed Page Viewport */}
      <div className="relative flex-1 overflow-hidden bg-[#0E0E10]">
        {isLoading && (
          <div className="absolute inset-x-0 top-0 z-10 h-0.5 bg-[#27272A] overflow-hidden">
            <div className="h-full w-1/2 animate-pulse bg-[#F36712]" />
          </div>
        )}

        {page ? (
          <iframe
            ref={iframeRef}
            onLoad={handleIframeLoad}
            sandbox="allow-same-origin"
            srcDoc={page.html}
            title={page.title}
            className="h-full w-full border-0 bg-[#0E0E10]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-[13px] text-[#85858D]">
            Loading Rivora Web Browser...
          </div>
        )}

        {/* 3. Floating ADM Sniffer Pill */}
        <div className="fixed bottom-5 right-4 sm:right-[max(16px,calc(50%-252px))] z-20">
          <button
            type="button"
            onClick={() => setShowSnifferDrawer(true)}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-[12.5px] font-semibold shadow-[0_10px_30px_rgba(0,0,0,0.6)] transition-transform hover:scale-105 cursor-pointer ${
              sniffedLinks.length > 0
                ? 'bg-gradient-to-r from-[#F36712] to-[#FF7A29] border-[#FF7A29] text-[#0A0A0B]'
                : 'bg-[#17171A] border-[#343437] text-[#EDEDEF]'
            }`}
          >
            <FileDown className="h-4 w-4" />
            <span>
              {sniffedLinks.length > 0
                ? `${sniffedLinks.length} Download${sniffedLinks.length === 1 ? '' : 's'} Found`
                : 'Sniffer'}
            </span>
          </button>
        </div>
      </div>

      {/* ADM Detected Links Drawer */}
      {showSnifferDrawer && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/75 backdrop-blur-[2px]"
          onClick={() => setShowSnifferDrawer(false)}
        >
          <div
            className="flex max-h-[82vh] w-full max-w-[540px] flex-col rounded-t-[22px] bg-[#17171A] border-t border-x border-[#27272A]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#27272A] px-5 py-4">
              <div>
                <h2 className="text-[16.5px] font-semibold text-[#EDEDEF]">
                  Detected Download Links
                </h2>
                <p className="font-mono-rivora text-[11px] text-[#85858D]">
                  ADM Sniffer · {sniffedLinks.length} captured on page
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSnifferDrawer(false)}
                className="text-[#A0A0A7] hover:text-[#EDEDEF] cursor-pointer"
              >
                <Close className="h-4 w-4" />
              </button>
            </div>

            {/* Category filter chips */}
            <div className="flex gap-1.5 overflow-x-auto px-5 py-2.5 border-b border-[#27272A]">
              {['all', 'archive', 'video', 'audio', 'app', 'torrent', 'document'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSnifferFilter(cat)}
                  className={`shrink-0 rounded-[7px] border px-2.5 py-1 font-mono-rivora text-[10.5px] uppercase cursor-pointer ${
                    snifferFilter === cat
                      ? 'bg-[#F36712]/20 border-[#F36712]/60 text-[#FF7A29]'
                      : 'bg-[#222225] border-[#27272A] text-[#A0A0A7]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2.5">
              {filteredSniffed.length === 0 ? (
                <div className="py-10 text-center text-[13px] text-[#85858D]">
                  No downloadable files matched this filter on the current page.
                </div>
              ) : (
                filteredSniffed.map((link: SniffedLink) => (
                  <div
                    key={link.url}
                    className="flex items-center justify-between gap-3 rounded-[14px] bg-[#222225] border border-[#27272A] p-3"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <FileTile extension={link.extension} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13.5px] font-semibold text-[#EDEDEF]">
                          {link.label}
                        </div>
                        <div className="truncate font-mono-rivora text-[10.5px] text-[#85858D]">
                          {link.url}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowSnifferDrawer(false);
                        void probeAndIntercept(link.url);
                      }}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[8px] bg-[#F36712] px-3 text-[12px] font-semibold text-white hover:bg-[#FF7A29] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Fetch</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Open-Source Adblocker Shield Drawer */}
      {showAdblockDrawer && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/75 backdrop-blur-[2px]"
          onClick={() => setShowAdblockDrawer(false)}
        >
          <div
            className="flex max-h-[82vh] w-full max-w-[540px] flex-col rounded-t-[22px] bg-[#17171A] border-t border-x border-[#27272A]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#27272A] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Shield className="h-5 w-5 text-[#FF7A29]" />
                <div>
                  <h2 className="text-[16.5px] font-semibold text-[#EDEDEF]">
                    Open-Source Adblocker
                  </h2>
                  <p className="font-mono-rivora text-[10.5px] text-[#85858D]">
                    {page?.engineLabel || 'Ghostery @ghostery/adblocker (MPL-2.0)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAdblockDrawer(false)}
                className="text-[#A0A0A7] hover:text-[#EDEDEF] cursor-pointer"
              >
                <Close className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
              <RivoraCard hasAura>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[14.5px] font-semibold text-[#EDEDEF]">
                      Block Ads, Popunders & Trackers
                    </div>
                    <div className="text-[11.5px] text-[#A0A0A7]">
                      EasyList · EasyPrivacy · Peter Lowe
                    </div>
                  </div>
                  <RivoraSwitch
                    checked={adblockEnabled}
                    onCheckedChange={handleToggleAdblock}
                    activeColor="#F36712"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <RivoraInsetBox padding="p-3">
                    <div className="font-mono-rivora text-[10px] text-[#85858D]">
                      BLOCKED ON PAGE
                    </div>
                    <div className="mt-1 font-mono-rivora text-[18px] font-bold text-[#FF7A29]">
                      {adblockEnabled ? page?.blockedCount ?? 0 : 0}
                    </div>
                  </RivoraInsetBox>
                  <RivoraInsetBox padding="p-3">
                    <div className="font-mono-rivora text-[10px] text-[#85858D]">
                      SESSION TOTAL
                    </div>
                    <div className="mt-1 font-mono-rivora text-[18px] font-bold text-[#EDEDEF]">
                      {sessionBlockedTotal}
                    </div>
                  </RivoraInsetBox>
                </div>
              </RivoraCard>

              <div className="font-mono-rivora text-[10.5px] tracking-[0.08em] text-[#85858D] px-1">
                BLOCKED ELEMENTS & TRACKERS ({page?.blockedItems.length ?? 0})
              </div>

              {(!page || page.blockedItems.length === 0) ? (
                <div className="rounded-[12px] bg-[#222225] border border-[#27272A] p-4 text-center text-[12px] text-[#85858D]">
                  {adblockEnabled
                    ? 'No ad requests or trackers detected on this page.'
                    : 'Adblocker is turned off for this session.'}
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {page.blockedItems.map((b, idx) => (
                    <div
                      key={`${b.url}-${idx}`}
                      className="rounded-[12px] bg-[#222225] border border-[#27272A] px-3 py-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-[5px] bg-[#381A1C] border border-[#5C2629] px-1.5 py-0.5 font-mono-rivora text-[9.5px] font-semibold uppercase text-[#FF6B6E]">
                          {b.resourceType}
                        </span>
                        <span className="truncate font-mono-rivora text-[10.5px] text-[#FF7A29]">
                          {b.rule}
                        </span>
                      </div>
                      <div className="mt-1 truncate font-mono-rivora text-[11px] text-[#A0A0A7]">
                        {b.url}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ADM "Download Intercepted" Prompt Modal */}
      {interceptedProbe && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 backdrop-blur-[2px]"
          onClick={() => setInterceptedProbe(null)}
        >
          <div
            className="w-full max-w-[410px] overflow-hidden rounded-[22px] bg-[#17171A] border border-[#27272A]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#27272A] px-5 py-4">
              <div>
                <h2 className="text-[17px] font-semibold text-[#EDEDEF]">
                  Download Intercepted
                </h2>
                <p className="font-mono-rivora text-[10px] tracking-[0.08em] text-[#FF7A29]">
                  MULTI-NETWORK ENGINE READY
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInterceptedProbe(null)}
                className="text-[#A0A0A7] hover:text-[#EDEDEF] cursor-pointer"
              >
                <Close className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3.5 p-5">
              <div className="flex items-center gap-3 rounded-[14px] bg-[#222225] border border-[#27272A] p-3">
                <FileTile extension={interceptedProbe.fileExtension} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold text-[#EDEDEF]">
                    {interceptedProbe.fileName}
                  </div>
                  <div className="mt-0.5 font-mono-rivora text-[11px] text-[#A0A0A7]">
                    {interceptedProbe.totalBytes > 0
                      ? formatBytes(interceptedProbe.totalBytes)
                      : 'Stream'}{' '}
                    ·{' '}
                    <span className="text-[#FF7A29]">
                      {interceptedProbe.isResumable
                        ? 'resumable · multi-stream'
                        : 'single-stream'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[12.5px]">
                <span className="text-[#A0A0A7]">Channels</span>
                <div className="flex items-center gap-2">
                  {isWifiConnected && isWifiActive && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F36712]/20 border border-[#F36712]/50 px-2.5 py-0.5 text-[11px] text-[#EDEDEF]">
                      <NetworkDot color="#FF7A29" size={6} /> Wi-Fi
                    </span>
                  )}
                  {isCellularConnected && isCellularActive && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#C5C5CB]/20 border border-[#C5C5CB]/40 px-2.5 py-0.5 text-[11px] text-[#EDEDEF]">
                      <NetworkDot color="#FFFFFF" size={6} /> Cellular
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 bg-[#151518] border-t border-[#27272A] px-5 py-3.5">
              <RivoraButton
                text="Cancel"
                variant="dark"
                onClick={() => setInterceptedProbe(null)}
              />
              <RivoraButton
                text="Download Now"
                variant="amber"
                onClick={() => {
                  const p = interceptedProbe;
                  setInterceptedProbe(null);
                  const startedNow = onStartDownload({
                    url: p.url,
                    fileName: p.fileName,
                    fileExtension: p.fileExtension,
                    totalBytes: p.totalBytes,
                    isResumable: p.isResumable,
                    destinationPath: 'Downloads/Rivora/',
                  });
                  if (startedNow) {
                    onOpenDetail();
                  } else {
                    onBackToDownloads();
                  }
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
