import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DownloadItem,
  NetworkLimits,
  RivoraEngineState,
  TorrentSettings,
} from '../types/rivora';

const STORAGE_KEY_FINISHED = 'rivora_finished_v1';
const STORAGE_KEY_QUEUE = 'rivora_queue_v1';
const STORAGE_KEY_LIMITS = 'rivora_limits_v1';

const DEFAULT_LIMITS: NetworkLimits = {
  cellularCapMBps: 0,
  dailyBudgetGB: 2.0,
  dailyUsedGB: 1.2,
  stopAtLimit: false,
};

const DEFAULT_TORRENT_SETTINGS: TorrentSettings = {
  dhtEnabled: true,
  trackersEnabled: true,
  sequentialEnabled: true,
};

const TOTAL_CHUNKS = 200;

function extractHost(url: string): string {
  if (url.startsWith('/')) return 'rivora.local';
  if (url.startsWith('magnet:')) return 'BitTorrent Swarm';
  try {
    return new URL(url).hostname;
  } catch {
    return 'direct-stream';
  }
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useDownloadEngine() {
  const [state, setState] = useState<RivoraEngineState>(() => ({
    activeItem: null,
    queue: loadJson<DownloadItem[]>(STORAGE_KEY_QUEUE, []),
    finished: loadJson<DownloadItem[]>(STORAGE_KEY_FINISHED, []),
    isPaused: false,
    wifiSpeedMBps: 0,
    cellularSpeedMBps: 0,
    wifiStreams: 0,
    cellularStreams: 0,
    wifiInterfaceName: 'wlan0',
    cellularInterfaceName: 'rmnet0',
    isWifiConnected: true,
    isCellularConnected: true,
    isWifiActive: true,
    isCellularActive: true,
    completedChunks: 0,
    totalChunks: TOTAL_CHUNKS,
    droppedIndices: [],
    etaSeconds: 0,
    statusMessage: null,
    throughputHistory: Array(60).fill(0),
    wifiHistory: Array(60).fill(0),
    cellularHistory: Array(60).fill(0),
  }));

  const [limits, setLimits] = useState<NetworkLimits>(() =>
    loadJson<NetworkLimits>(STORAGE_KEY_LIMITS, DEFAULT_LIMITS)
  );
  const [torrentSettings, setTorrentSettings] = useState<TorrentSettings>(
    DEFAULT_TORRENT_SETTINGS
  );

  // Refs for real-time worker coordination
  const stateRef = useRef(state);
  stateRef.current = state;
  const limitsRef = useRef(limits);
  limitsRef.current = limits;

  const abortRef = useRef<AbortController | null>(null);
  const blobStoreRef = useRef<Map<string, Blob>>(new Map());
  const chunkBuffersRef = useRef<Map<number, Uint8Array>>(new Map());
  const nextChunkIndexRef = useRef(0);
  const completedChunkSetRef = useRef<Set<number>>(new Set());
  const droppedChunkSetRef = useRef<Set<number>>(new Set());
  const activeBytesRef = useRef(0);
  const wifiBytesWindowRef = useRef(0);
  const cellBytesWindowRef = useRef(0);
  const activeIdRef = useRef<string | null>(null);
  const isPausedRef = useRef(false);
  const telemetryTimerRef = useRef<number | null>(null);

  // Persist queue, finished, and limits
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_QUEUE, JSON.stringify(state.queue));
    } catch {
      // ignore storage quota errors
    }
  }, [state.queue]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_FINISHED, JSON.stringify(state.finished));
    } catch {
      // ignore storage quota errors
    }
  }, [state.finished]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_LIMITS, JSON.stringify(limits));
    } catch {
      // ignore storage quota errors
    }
  }, [limits]);

  const stopTelemetryTimer = useCallback(() => {
    if (telemetryTimerRef.current !== null) {
      window.clearInterval(telemetryTimerRef.current);
      telemetryTimerRef.current = null;
    }
  }, []);

  const finalizeActiveItem = useCallback(
    (item: DownloadItem, assembledBlob?: Blob) => {
      stopTelemetryTimer();
      abortRef.current?.abort();
      abortRef.current = null;
      activeIdRef.current = null;

      if (assembledBlob) {
        blobStoreRef.current.set(item.id, assembledBlob);
      }

      const completedItem: DownloadItem = {
        ...item,
        downloadedBytes: item.totalBytes > 0 ? item.totalBytes : activeBytesRef.current,
        status: 'FINISHED',
        timeAgo: 'Just now',
        completedChunks: item.totalChunks,
      };

      setState((prev) => {
        const nextQueue = [...prev.queue];
        return {
          ...prev,
          activeItem: null,
          queue: nextQueue,
          finished: [completedItem, ...prev.finished.filter((f) => f.id !== completedItem.id)],
          isPaused: false,
          wifiSpeedMBps: 0,
          cellularSpeedMBps: 0,
          wifiStreams: 0,
          cellularStreams: 0,
          completedChunks: item.totalChunks,
          etaSeconds: 0,
          statusMessage: 'Completed',
        };
      });
    },
    [stopTelemetryTimer]
  );

  const runWorkersForItem = useCallback(
    async (item: DownloadItem) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      activeIdRef.current = item.id;
      isPausedRef.current = false;

      const totalChunks = item.totalChunks || TOTAL_CHUNKS;
      const isMagnetOrTorrent =
        item.downloadUrl.startsWith('magnet:') ||
        item.downloadUrl.startsWith('blob:') ||
        item.downloadUrl.startsWith('content:') ||
        item.fileExtension.toUpperCase() === 'TORRENT';

      // Start 400ms telemetry sampling loop for smooth throughput chart + ETA + speed readout
      stopTelemetryTimer();
      let lastSampleTime = performance.now();
      let smoothWifi = 0;
      let smoothCell = 0;

      telemetryTimerRef.current = window.setInterval(() => {
        if (activeIdRef.current !== item.id) return;
        const now = performance.now();
        const elapsedSec = Math.max(0.1, (now - lastSampleTime) / 1000);
        lastSampleTime = now;

        const paused = isPausedRef.current;
        const rawWifiMBps = paused
          ? 0
          : wifiBytesWindowRef.current / (1024 * 1024) / elapsedSec;
        const rawCellMBps = paused
          ? 0
          : cellBytesWindowRef.current / (1024 * 1024) / elapsedSec;

        wifiBytesWindowRef.current = 0;
        cellBytesWindowRef.current = 0;

        smoothWifi = paused ? 0 : smoothWifi * 0.45 + rawWifiMBps * 0.55;
        smoothCell = paused ? 0 : smoothCell * 0.45 + rawCellMBps * 0.55;

        const totalSpd = smoothWifi + smoothCell;
        const downloaded = activeBytesRef.current;
        const remainingBytes = Math.max(0, item.totalBytes - downloaded);
        const eta =
          !paused && totalSpd > 0.02 && item.totalBytes > 0
            ? remainingBytes / (totalSpd * 1024 * 1024)
            : 0;

        const s = stateRef.current;
        const wifiAct = s.isWifiConnected && s.isWifiActive && !paused;
        const cellAct = s.isCellularConnected && s.isCellularActive && !paused;

        setState((prev) => {
          if (!prev.activeItem || prev.activeItem.id !== item.id) return prev;
          const nextHistory = [...prev.throughputHistory.slice(1), Number(totalSpd.toFixed(2))];
          const nextWifiHist = [...prev.wifiHistory.slice(1), Number(smoothWifi.toFixed(2))];
          const nextCellHist = [...prev.cellularHistory.slice(1), Number(smoothCell.toFixed(2))];

          return {
            ...prev,
            activeItem: {
              ...prev.activeItem,
              downloadedBytes: Math.min(
                prev.activeItem.totalBytes > 0 ? prev.activeItem.totalBytes : downloaded,
                downloaded
              ),
              completedChunks: completedChunkSetRef.current.size,
              droppedChunks: droppedChunkSetRef.current.size,
              status: paused ? 'PAUSED' : 'ACTIVE',
            },
            wifiSpeedMBps: smoothWifi,
            cellularSpeedMBps: smoothCell,
            wifiStreams: wifiAct ? 4 : 0,
            cellularStreams: cellAct ? 2 : 0,
            completedChunks: completedChunkSetRef.current.size,
            droppedIndices: Array.from(droppedChunkSetRef.current),
            etaSeconds: eta,
            throughputHistory: nextHistory,
            wifiHistory: nextWifiHist,
            cellularHistory: nextCellHist,
          };
        });
      }, 350);

      if (isMagnetOrTorrent) {
        // Simulated swarm peer stream for magnet/torrent files (browsers lack raw UDP/TCP peer sockets)
        const total = item.totalBytes > 0 ? item.totalBytes : 148 * 1024 * 1024;
        const chunkBytes = Math.ceil(total / totalChunks);

        while (
          completedChunkSetRef.current.size < totalChunks &&
          !controller.signal.aborted
        ) {
          if (isPausedRef.current) {
            await new Promise((r) => setTimeout(r, 150));
            continue;
          }
          const s = stateRef.current;
          const lim = limitsRef.current;
          const wifiOn = s.isWifiConnected && s.isWifiActive;
          const cellBudgetExhausted = lim.stopAtLimit && lim.dailyUsedGB >= lim.dailyBudgetGB;
          const cellOn = s.isCellularConnected && s.isCellularActive && !cellBudgetExhausted;

          if (!wifiOn && !cellOn) {
            await new Promise((r) => setTimeout(r, 200));
            continue;
          }

          await new Promise((r) => setTimeout(r, 90));
          if (controller.signal.aborted || isPausedRef.current) continue;

          const wifiStep = wifiOn ? (4.2 + Math.random() * 2.4) * 1024 * 1024 * 0.09 : 0;
          let cellRate = 2.1 + Math.random() * 1.4;
          if (lim.cellularCapMBps > 0) {
            cellRate = Math.min(cellRate, lim.cellularCapMBps);
          }
          const cellStep = cellOn ? cellRate * 1024 * 1024 * 0.09 : 0;

          wifiBytesWindowRef.current += wifiStep;
          cellBytesWindowRef.current += cellStep;
          activeBytesRef.current = Math.min(total, activeBytesRef.current + wifiStep + cellStep);

          if (cellStep > 0) {
            setLimits((prev) => ({
              ...prev,
              dailyUsedGB: Number(
                (prev.dailyUsedGB + cellStep / (1024 * 1024 * 1024)).toFixed(4)
              ),
            }));
          }

          const doneChunks = Math.min(totalChunks, Math.floor(activeBytesRef.current / chunkBytes));
          for (let i = 0; i < doneChunks; i++) {
            completedChunkSetRef.current.add(i);
          }
        }

        if (!controller.signal.aborted && completedChunkSetRef.current.size >= totalChunks) {
          const summaryBlob = new Blob(
            [
              `Rivora Torrent Transfer Receipt\nFile: ${item.fileName}\nSource: ${item.downloadUrl}\nTotal Bytes: ${total}\n`,
            ],
            { type: 'text/plain' }
          );
          finalizeActiveItem({ ...item, totalBytes: total }, summaryBlob);
        }
        return;
      }

      // Real HTTP/HTTPS or /api/sample-file/* multi-stream chunked downloader
      const isLocalSample = item.downloadUrl.startsWith('/api/sample-file/');
      const buildChunkUrl = (url: string) =>
        isLocalSample ? url : `/api/proxy-download?url=${encodeURIComponent(url)}`;

      if (item.isResumable && item.totalBytes > 0) {
        const chunkSize = Math.ceil(item.totalBytes / totalChunks);

        const worker = async (channel: 'wifi' | 'cell') => {
          while (!controller.signal.aborted) {
            if (isPausedRef.current) {
              await new Promise((r) => setTimeout(r, 150));
              continue;
            }

            const s = stateRef.current;
            const lim = limitsRef.current;
            const cellBudgetExhausted = lim.stopAtLimit && lim.dailyUsedGB >= lim.dailyBudgetGB;
            const channelEnabled =
              channel === 'wifi'
                ? s.isWifiConnected && s.isWifiActive
                : s.isCellularConnected && s.isCellularActive && !cellBudgetExhausted;

            if (!channelEnabled) {
              await new Promise((r) => setTimeout(r, 200));
              continue;
            }

            // Pick next incomplete chunk
            let chunkIdx = -1;
            while (nextChunkIndexRef.current < totalChunks) {
              const candidate = nextChunkIndexRef.current++;
              if (!completedChunkSetRef.current.has(candidate)) {
                chunkIdx = candidate;
                break;
              }
            }
            if (chunkIdx === -1) break;

            const startByte = chunkIdx * chunkSize;
            const endByte = Math.min(item.totalBytes - 1, startByte + chunkSize - 1);
            if (startByte > endByte) {
              completedChunkSetRef.current.add(chunkIdx);
              continue;
            }

            try {
              const resp = await fetch(buildChunkUrl(item.downloadUrl), {
                headers: {
                  Range: `bytes=${startByte}-${endByte}`,
                },
                signal: controller.signal,
              });

              if (!resp.ok && resp.status !== 206) {
                throw new Error(`HTTP ${resp.status}`);
              }

              const reader = resp.body?.getReader();
              const parts: Uint8Array[] = [];
              let chunkBytesRead = 0;

              if (reader) {
                while (true) {
                  if (isPausedRef.current) {
                    await new Promise((r) => setTimeout(r, 120));
                    continue;
                  }
                  const { done, value } = await reader.read();
                  if (done) break;
                  if (value) {
                    parts.push(value);
                    chunkBytesRead += value.byteLength;
                    activeBytesRef.current += value.byteLength;
                    if (channel === 'wifi') {
                      wifiBytesWindowRef.current += value.byteLength;
                    } else {
                      cellBytesWindowRef.current += value.byteLength;
                      setLimits((prev) => ({
                        ...prev,
                        dailyUsedGB: Number(
                          (prev.dailyUsedGB + value.byteLength / (1024 * 1024 * 1024)).toFixed(4)
                        ),
                      }));
                    }

                    // Enforce cellular speed cap if configured
                    if (channel === 'cell' && limitsRef.current.cellularCapMBps > 0) {
                      const targetSec =
                        value.byteLength / (limitsRef.current.cellularCapMBps * 1024 * 1024);
                      if (targetSec > 0.005) {
                        await new Promise((r) => setTimeout(r, Math.min(350, targetSec * 1000)));
                      }
                    }
                  }
                }
              } else {
                const buf = new Uint8Array(await resp.arrayBuffer());
                parts.push(buf);
                chunkBytesRead = buf.byteLength;
                activeBytesRef.current += chunkBytesRead;
                if (channel === 'wifi') wifiBytesWindowRef.current += chunkBytesRead;
                else cellBytesWindowRef.current += chunkBytesRead;
              }

              // Assemble chunk buffer
              const merged = new Uint8Array(chunkBytesRead);
              let offset = 0;
              for (const p of parts) {
                merged.set(p, offset);
                offset += p.byteLength;
              }
              chunkBuffersRef.current.set(chunkIdx, merged);
              droppedChunkSetRef.current.delete(chunkIdx);
              completedChunkSetRef.current.add(chunkIdx);
            } catch (err) {
              if (controller.signal.aborted) break;
              // Mark temporarily dropped, rewind activeBytes by partial failure? Keep clean retry
              droppedChunkSetRef.current.add(chunkIdx);
              await new Promise((r) => setTimeout(r, 400));
              // Retry once by pushing back if still active
              if (!controller.signal.aborted) {
                try {
                  const retryResp = await fetch(buildChunkUrl(item.downloadUrl), {
                    headers: { Range: `bytes=${startByte}-${endByte}` },
                    signal: controller.signal,
                  });
                  if (retryResp.ok || retryResp.status === 206) {
                    const buf = new Uint8Array(await retryResp.arrayBuffer());
                    chunkBuffersRef.current.set(chunkIdx, buf);
                    droppedChunkSetRef.current.delete(chunkIdx);
                    completedChunkSetRef.current.add(chunkIdx);
                    activeBytesRef.current += buf.byteLength;
                    if (channel === 'wifi') wifiBytesWindowRef.current += buf.byteLength;
                    else cellBytesWindowRef.current += buf.byteLength;
                  }
                } catch {
                  // leave in dropped set
                }
              }
            }
          }
        };

        // Launch bonded workers: 3 Wi-Fi streams + 2 Cellular streams
        await Promise.all([
          worker('wifi'),
          worker('wifi'),
          worker('wifi'),
          worker('cell'),
          worker('cell'),
        ]);

        if (!controller.signal.aborted && completedChunkSetRef.current.size >= totalChunks) {
          const orderedParts: BlobPart[] = [];
          for (let i = 0; i < totalChunks; i++) {
            const buf = chunkBuffersRef.current.get(i);
            if (buf) {
              orderedParts.push(new Uint8Array(buf));
            }
          }
          const finalBlob = new Blob(orderedParts, { type: 'application/octet-stream' });
          chunkBuffersRef.current.clear();
          finalizeActiveItem(item, finalBlob);
        }
      } else {
        // Single-stream fallback for non-range servers
        try {
          const resp = await fetch(buildChunkUrl(item.downloadUrl), {
            signal: controller.signal,
          });
          const reader = resp.body?.getReader();
          const parts: BlobPart[] = [];
          let received = 0;
          if (reader) {
            while (true) {
              if (isPausedRef.current) {
                await new Promise((r) => setTimeout(r, 120));
                continue;
              }
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                parts.push(new Uint8Array(value));
                received += value.byteLength;
                activeBytesRef.current = received;
                wifiBytesWindowRef.current += value.byteLength;
                if (item.totalBytes > 0) {
                  const doneCount = Math.min(
                    totalChunks,
                    Math.floor((received / item.totalBytes) * totalChunks)
                  );
                  for (let i = 0; i < doneCount; i++) completedChunkSetRef.current.add(i);
                }
              }
            }
          }
          if (!controller.signal.aborted) {
            for (let i = 0; i < totalChunks; i++) completedChunkSetRef.current.add(i);
            const finalBlob = new Blob(parts, { type: 'application/octet-stream' });
            finalizeActiveItem({ ...item, totalBytes: item.totalBytes || received }, finalBlob);
          }
        } catch {
          // aborted or errored
        }
      }
    },
    [finalizeActiveItem, stopTelemetryTimer]
  );

  // Auto-promote queued download when active slot frees up
  useEffect(() => {
    if (!state.activeItem && state.queue.length > 0) {
      const [nextItem, ...rest] = state.queue;
      chunkBuffersRef.current.clear();
      nextChunkIndexRef.current = 0;
      completedChunkSetRef.current.clear();
      droppedChunkSetRef.current.clear();
      activeBytesRef.current = 0;
      wifiBytesWindowRef.current = 0;
      cellBytesWindowRef.current = 0;

      const promoted: DownloadItem = { ...nextItem, status: 'ACTIVE' };
      setState((prev) => ({
        ...prev,
        activeItem: promoted,
        queue: rest,
        isPaused: false,
        completedChunks: 0,
        droppedIndices: [],
        etaSeconds: 0,
        statusMessage: null,
        throughputHistory: Array(60).fill(0),
        wifiHistory: Array(60).fill(0),
        cellularHistory: Array(60).fill(0),
      }));
      void runWorkersForItem(promoted);
    }
  }, [state.activeItem, state.queue, runWorkersForItem]);

  const startDownload = useCallback(
    (params: {
      url: string;
      fileName: string;
      fileExtension: string;
      totalBytes: number;
      isResumable: boolean;
      destinationPath?: string;
    }) => {
      const id = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const newItem: DownloadItem = {
        id,
        fileName: params.fileName,
        fileExtension: params.fileExtension || 'BIN',
        totalBytes: params.totalBytes,
        downloadedBytes: 0,
        status: stateRef.current.activeItem ? 'QUEUED' : 'ACTIVE',
        host: extractHost(params.url),
        timeAgo: 'Active',
        destinationPath: params.destinationPath || 'Downloads/Rivora/',
        downloadUrl: params.url,
        isResumable: params.isResumable,
        completedChunks: 0,
        totalChunks: TOTAL_CHUNKS,
        droppedChunks: 0,
      };

      if (stateRef.current.activeItem) {
        setState((prev) => ({
          ...prev,
          queue: [...prev.queue, newItem],
        }));
        return false; // queued
      }

      chunkBuffersRef.current.clear();
      nextChunkIndexRef.current = 0;
      completedChunkSetRef.current.clear();
      droppedChunkSetRef.current.clear();
      activeBytesRef.current = 0;
      wifiBytesWindowRef.current = 0;
      cellBytesWindowRef.current = 0;

      setState((prev) => ({
        ...prev,
        activeItem: newItem,
        isPaused: false,
        completedChunks: 0,
        droppedIndices: [],
        etaSeconds: 0,
        statusMessage: null,
        throughputHistory: Array(60).fill(0),
        wifiHistory: Array(60).fill(0),
        cellularHistory: Array(60).fill(0),
      }));
      void runWorkersForItem(newItem);
      return true; // started immediately
    },
    [runWorkersForItem]
  );

  const togglePause = useCallback(() => {
    setState((prev) => {
      if (!prev.activeItem) return prev;
      const nextPaused = !prev.isPaused;
      isPausedRef.current = nextPaused;
      return {
        ...prev,
        isPaused: nextPaused,
        activeItem: {
          ...prev.activeItem,
          status: nextPaused ? 'PAUSED' : 'ACTIVE',
        },
        wifiSpeedMBps: nextPaused ? 0 : prev.wifiSpeedMBps,
        cellularSpeedMBps: nextPaused ? 0 : prev.cellularSpeedMBps,
      };
    });
  }, []);

  const cancelDownload = useCallback(() => {
    stopTelemetryTimer();
    abortRef.current?.abort();
    abortRef.current = null;
    activeIdRef.current = null;
    chunkBuffersRef.current.clear();
    setState((prev) => ({
      ...prev,
      activeItem: null,
      isPaused: false,
      wifiSpeedMBps: 0,
      cellularSpeedMBps: 0,
      wifiStreams: 0,
      cellularStreams: 0,
      completedChunks: 0,
      droppedIndices: [],
      etaSeconds: 0,
      statusMessage: null,
    }));
  }, [stopTelemetryTimer]);

  const startQueuedDownload = useCallback(
    (itemId: string) => {
      const target = stateRef.current.queue.find((q) => q.id === itemId);
      if (!target) return;

      // Pause/requeue current active if any
      const currentActive = stateRef.current.activeItem;
      if (currentActive) {
        stopTelemetryTimer();
        abortRef.current?.abort();
        abortRef.current = null;
        activeIdRef.current = null;
      }

      chunkBuffersRef.current.clear();
      nextChunkIndexRef.current = 0;
      completedChunkSetRef.current.clear();
      droppedChunkSetRef.current.clear();
      activeBytesRef.current = 0;
      wifiBytesWindowRef.current = 0;
      cellBytesWindowRef.current = 0;

      const promoted: DownloadItem = { ...target, status: 'ACTIVE', downloadedBytes: 0 };
      setState((prev) => ({
        ...prev,
        activeItem: promoted,
        queue: [
          ...prev.queue.filter((q) => q.id !== itemId),
          ...(currentActive ? [{ ...currentActive, status: 'QUEUED' as const }] : []),
        ],
        isPaused: false,
        completedChunks: 0,
        droppedIndices: [],
        etaSeconds: 0,
        statusMessage: null,
        throughputHistory: Array(60).fill(0),
        wifiHistory: Array(60).fill(0),
        cellularHistory: Array(60).fill(0),
      }));
      void runWorkersForItem(promoted);
    },
    [runWorkersForItem, stopTelemetryTimer]
  );

  const removeQueuedDownload = useCallback((itemId: string) => {
    setState((prev) => ({
      ...prev,
      queue: prev.queue.filter((q) => q.id !== itemId),
    }));
  }, []);

  const deleteDownload = useCallback(
    (item: DownloadItem) => {
      if (stateRef.current.activeItem?.id === item.id) {
        cancelDownload();
        return;
      }
      blobStoreRef.current.delete(item.id);
      setState((prev) => ({
        ...prev,
        queue: prev.queue.filter((q) => q.id !== item.id),
        finished: prev.finished.filter((f) => f.id !== item.id),
      }));
    },
    [cancelDownload]
  );

  const openDownloadedFile = useCallback((item: DownloadItem) => {
    const blob = blobStoreRef.current.get(item.id);
    if (blob) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return;
    }
    // Fallback: trigger download directly via proxy if from a persisted session
    if (item.downloadUrl.startsWith('/api/sample-file/')) {
      const a = document.createElement('a');
      a.href = item.downloadUrl;
      a.download = item.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } else if (item.downloadUrl.startsWith('http')) {
      const a = document.createElement('a');
      a.href = `/api/proxy-download?url=${encodeURIComponent(item.downloadUrl)}`;
      a.download = item.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  }, []);

  const toggleWifi = useCallback(() => {
    setState((prev) => {
      const isCellUsable = prev.isCellularConnected && prev.isCellularActive;
      if (prev.isWifiActive && !isCellUsable) {
        return prev; // Prevent 0 active networks
      }
      return { ...prev, isWifiActive: !prev.isWifiActive };
    });
  }, []);

  const toggleCellular = useCallback(() => {
    setState((prev) => {
      const isWifiUsable = prev.isWifiConnected && prev.isWifiActive;
      if (prev.isCellularActive && !isWifiUsable) {
        return prev; // Prevent 0 active networks
      }
      return { ...prev, isCellularActive: !prev.isCellularActive };
    });
  }, []);

  return {
    state,
    limits,
    setLimits,
    torrentSettings,
    setTorrentSettings,
    startDownload,
    togglePause,
    cancelDownload,
    startQueuedDownload,
    removeQueuedDownload,
    deleteDownload,
    openDownloadedFile,
    toggleWifi,
    toggleCellular,
  };
}
