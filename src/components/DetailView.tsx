import React, { useState } from 'react';
import { DetailTab, DownloadItem, RivoraEngineState, SpeedUnit } from '../types/rivora';
import {
  formatEta,
  formatProgress,
  formatSpeed,
} from '../utils/byteFormatter';
import { ChunkMatrixCanvas } from './ChunkMatrixCanvas';
import { CancelDownloadConfirmDialog } from './Modals';
import {
  FileTile,
  FolderOutlineIcon,
  LargeProgressBar,
  MiniStatBox,
  NetworkDot,
  RivoraButton,
  RivoraCard,
  RivoraCheckbox,
  RivoraInsetBox,
  RivoraSwitch,
} from './RivoraUI';
import { SpeedMergerCanvas } from './SpeedMergerCanvas';
import { ThroughputChartCanvas } from './ThroughputChartCanvas';

interface DetailViewProps {
  state: RivoraEngineState;
  activeTab: DetailTab;
  unit: SpeedUnit;
  onSelectTab: (tab: DetailTab) => void;
  onSelectUnit: (unit: SpeedUnit) => void;
  onBackToQueue: () => void;
  onTogglePause: () => void;
  onCancel: () => void;
  onOpenFile: (item: DownloadItem) => void;
  onToggleWifi: () => void;
  onToggleCellular: () => void;
  onOpenLimits: () => void;
}

const TABS = ['Overview', 'Throughput', 'Chunks', 'Networks'] as const;

export const DetailView: React.FC<DetailViewProps> = ({
  state,
  activeTab,
  unit,
  onSelectTab,
  onSelectUnit,
  onBackToQueue,
  onTogglePause,
  onCancel,
  onOpenFile,
  onToggleWifi,
  onToggleCellular,
  onOpenLimits,
}) => {
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const item = state.activeItem;
  const totalSpeed = state.isPaused ? 0 : state.wifiSpeedMBps + state.cellularSpeedMBps;
  const formattedTotal = formatSpeed(totalSpeed, unit);
  const formattedWifi = formatSpeed(state.wifiSpeedMBps, unit);
  const formattedCell = formatSpeed(state.cellularSpeedMBps, unit);

  const avgSpeed =
    state.throughputHistory.reduce((acc, v) => acc + v, 0) /
    Math.max(1, state.throughputHistory.length);
  const peakSpeed = Math.max(...state.throughputHistory, 0);
  const formattedAvg = formatSpeed(avgSpeed, unit);
  const formattedPeak = formatSpeed(peakSpeed, unit);

  const etaText = state.isPaused
    ? 'Paused'
    : state.statusMessage ||
      (state.etaSeconds > 0
        ? formatEta(state.etaSeconds)
        : item && !state.isPaused
        ? 'Downloading...'
        : 'Connecting...');

  const fileName = item?.fileName ?? 'No active download';
  const fileExt = item?.fileExtension ?? 'BIN';
  const downloadedBytes = item?.downloadedBytes ?? 0;
  const totalBytes = item?.totalBytes ?? 0;
  const isCompleted =
    (totalBytes > 0 && downloadedBytes >= totalBytes) ||
    (state.completedChunks >= state.totalChunks && state.totalChunks > 0);
  const progress = isCompleted
    ? 1
    : totalBytes > 0
    ? Math.min(1, Math.max(0, downloadedBytes / totalBytes))
    : 0;
  const progressPct = isCompleted ? 100 : Math.round(progress * 100);

  const isWifiAct = state.isWifiConnected && state.isWifiActive;
  const isCellAct = state.isCellularConnected && state.isCellularActive;
  const isDual = isWifiAct && isCellAct;

  const wifiSpd = isWifiAct ? state.wifiSpeedMBps : 0;
  const cellSpd = isCellAct ? state.cellularSpeedMBps : 0;
  const combinedSpd = wifiSpd + cellSpd;

  let wifiRatio = 0;
  let cellRatio = 0;
  let wifiSharePct = 0;
  let cellSharePct = 0;

  if (isDual && combinedSpd > 0.05) {
    wifiRatio = Math.min(1, Math.max(0, wifiSpd / combinedSpd));
    cellRatio = Math.min(1, Math.max(0, cellSpd / combinedSpd));
    wifiSharePct = Math.round(wifiRatio * 100);
    cellSharePct = 100 - wifiSharePct;
  } else if (isDual) {
    wifiRatio = 0.5;
    cellRatio = 0.5;
    wifiSharePct = 50;
    cellSharePct = 50;
  } else if (isCellAct) {
    wifiRatio = 0;
    cellRatio = 1;
    wifiSharePct = 0;
    cellSharePct = 100;
  } else if (isWifiAct) {
    wifiRatio = 1;
    cellRatio = 0;
    wifiSharePct = 100;
    cellSharePct = 0;
  }

  const activeNetworksCount = (isWifiAct ? 1 : 0) + (isCellAct ? 1 : 0);

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#0A0A0B]">
      {/* 1. Seamless Top Navigation Bar */}
      <header className="flex items-center justify-between px-4 py-3">
        <button
          type="button"
          onClick={onBackToQueue}
          className="py-1 text-[17px] font-semibold text-[#EDEDEF] hover:text-[#FF7A29] transition-colors cursor-pointer"
        >
          ‹ Downloads
        </button>

        {/* Quick Unit Switcher (MB/s | Mbps) */}
        <div className="flex rounded-[8px] bg-[#121215] border border-[#27272A] p-0.5">
          {(['MB/s', 'Mbps'] as SpeedUnit[]).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => onSelectUnit(u)}
              className={`rounded-[6px] px-2 py-1 font-mono-rivora text-[10.5px] font-medium transition-colors cursor-pointer ${
                unit === u ? 'bg-[#222225] text-[#FF7A29]' : 'text-[#85858D] hover:text-[#EDEDEF]'
              }`}
            >
              {u}
            </button>
          ))}
        </div>
      </header>

      {/* 2. Scrollable Middle Viewport */}
      <main className="flex-1 overflow-y-auto px-3.5 pb-24">
        {activeTab === 0 && (
          <div className="flex flex-col gap-3.5">
            {/* Combined Speed Merger Panel */}
            <RivoraCard hasAura>
              <div className="flex items-center justify-between gap-2 py-0.5">
                <div className="w-[54%]">
                  <SpeedMergerCanvas
                    wifiSpeedText={formattedWifi.text}
                    cellularSpeedText={formattedCell.text}
                    isWifiConnected={state.isWifiConnected}
                    isWifiActive={state.isWifiActive}
                    isCellularConnected={state.isCellularConnected}
                    cellularActive={state.isCellularActive}
                    isPaused={state.isPaused}
                  />
                </div>
                <div className="flex w-[46%] flex-col items-end pr-1">
                  <span className="font-mono-rivora text-[11px] font-semibold tracking-[0.12em] text-[#A1A1A8]">
                    TOTAL SPEED
                  </span>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="font-mono-rivora text-[30px] font-semibold leading-none tracking-tight text-white">
                      {formattedTotal.value}
                    </span>
                    <span className="font-mono-rivora text-[13px] text-[#C8C8CE]">
                      {formattedTotal.unit}
                    </span>
                  </div>
                  <span className="mt-1 font-mono-rivora text-[9.5px] font-medium tracking-[0.08em] text-[#FF8A3D]">
                    {activeNetworksCount === 1
                      ? '1 NETWORK ACTIVE'
                      : `${activeNetworksCount} NETWORKS ACTIVE`}
                  </span>
                </div>
              </div>
            </RivoraCard>

            {/* Active Download Card */}
            <RivoraCard>
              <div className="flex items-center gap-3.5">
                <FileTile extension={fileExt} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="truncate text-[16.5px] font-semibold text-[#EDEDEF]">
                      {fileName}
                    </h2>
                    <div className="flex shrink-0 items-center gap-1.5 text-[12px] text-[#C8C8CE]">
                      <FolderOutlineIcon className="h-3.5 w-3.5 text-[#C8C8CE]" />
                      <span className="hidden sm:inline">Downloads/Rivora/</span>
                    </div>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono-rivora text-[11.5px] text-[#A1A1A8]">
                    <span>{formatProgress(downloadedBytes, totalBytes)}</span>
                    <span>·</span>
                    <span className="font-semibold text-[#EDEDEF]">{progressPct}%</span>
                    <span>·</span>
                    <span style={{ color: isCompleted ? '#FF7A29' : '#A1A1A8' }}>
                      {isCompleted ? 'Completed' : state.isPaused ? 'Paused' : etaText}
                    </span>
                  </div>
                </div>
              </div>

              <div className="h-[7px] w-full overflow-hidden rounded-full bg-[#333336]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${progressPct}%`,
                    background: 'linear-gradient(90deg, #F36712 0%, #FF7A29 100%)',
                  }}
                />
              </div>

              <div className="flex items-center gap-2.5">
                {isCompleted && item ? (
                  <>
                    <RivoraButton
                      text="Save / Open File"
                      variant="amber"
                      className="flex-1"
                      onClick={() => onOpenFile(item)}
                    />
                    <RivoraButton
                      text="Show in Downloads"
                      variant="dark"
                      className="flex-1"
                      onClick={onBackToQueue}
                    />
                  </>
                ) : (
                  <>
                    <RivoraButton
                      text={state.isPaused ? 'Resume' : 'Pause'}
                      variant={state.isPaused ? 'amber' : 'dark'}
                      className="flex-1"
                      onClick={onTogglePause}
                    />
                    <RivoraButton
                      text="Cancel"
                      variant="danger"
                      className="flex-1"
                      onClick={() => setShowCancelConfirm(true)}
                    />
                  </>
                )}
              </div>
            </RivoraCard>

            {/* Network Contribution Card */}
            <RivoraCard>
              <div className="flex items-center justify-between font-mono-rivora text-[10.5px] font-medium tracking-[0.08em] text-[#A0A0A7]">
                <span>NETWORK CONTRIBUTION</span>
                <span>SHARE</span>
              </div>

              {state.isWifiConnected && (
                <div className="flex flex-col gap-2 rounded-[10px] bg-[#222225] border border-[#27272A] px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <NetworkDot color={isWifiAct ? '#F36712' : '#69696E'} size={9} />
                      <RivoraCheckbox checked={isWifiAct} checkColor="#F36712" />
                      <span
                        className="text-[14.5px] font-semibold"
                        style={{ color: isWifiAct ? '#EDEDEF' : '#85858D' }}
                      >
                        Wi-Fi
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono-rivora">
                      <span
                        className="text-[13px] font-bold"
                        style={{ color: isWifiAct ? '#F36712' : '#85858D' }}
                      >
                        {isWifiAct ? formattedWifi.text : `0.0 ${formattedTotal.unit}`}
                      </span>
                      <span className="text-[12px] font-semibold text-[#A0A0A7]">
                        {isWifiAct ? `· ${wifiSharePct}%` : '· (disabled)'}
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#333336]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${wifiRatio * 100}%`,
                        background: 'linear-gradient(90deg, #F36712, #FF7A29)',
                      }}
                    />
                  </div>
                </div>
              )}

              {state.isCellularConnected && (
                <div className="flex flex-col gap-2 rounded-[10px] bg-[#222225] border border-[#27272A] px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <NetworkDot color={isCellAct ? '#C5C5CB' : '#69696E'} size={9} />
                      <RivoraCheckbox checked={isCellAct} checkColor="#C5C5CB" />
                      <span
                        className="text-[14.5px] font-semibold"
                        style={{ color: isCellAct ? '#EDEDEF' : '#85858D' }}
                      >
                        Cellular
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono-rivora">
                      <span
                        className="text-[13px] font-bold"
                        style={{ color: isCellAct ? '#EDEDEF' : '#85858D' }}
                      >
                        {isCellAct ? formattedCell.text : `0.0 ${formattedTotal.unit}`}
                      </span>
                      <span className="text-[12px] font-semibold text-[#A0A0A7]">
                        {isCellAct ? `· ${cellSharePct}%` : '· (disabled)'}
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#333336]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${(isCellAct ? cellRatio : 0) * 100}%`,
                        background: isCellAct
                          ? 'linear-gradient(90deg, #0284C7, #C5C5CB)'
                          : '#69696E',
                      }}
                    />
                  </div>
                </div>
              )}
            </RivoraCard>
          </div>
        )}

        {activeTab === 1 && (
          <div className="flex flex-col gap-3.5">
            {/* 1. Throughput 60s Stacked Area Chart */}
            <RivoraCard>
              <div className="flex items-start justify-between">
                <div>
                  <span className="font-mono-rivora text-[10.5px] tracking-[0.08em] text-[#A0A0A7]">
                    THROUGHPUT · 60S
                  </span>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="font-mono-rivora text-[30px] font-bold leading-none text-white">
                      {formattedTotal.value}
                    </span>
                    <span className="font-mono-rivora text-[13px] text-[#A0A0A7]">
                      {formattedTotal.unit}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1 font-mono-rivora text-[11px]">
                  {state.isWifiConnected && (
                    <div className="flex items-center gap-1.5">
                      <NetworkDot color="#F36712" size={7} />
                      <span className="text-[#A0A0A7]">Wi-Fi</span>
                      <span className="font-semibold text-[#F36712]">{formattedWifi.text}</span>
                    </div>
                  )}
                  {isCellAct && (
                    <div className="flex items-center gap-1.5">
                      <NetworkDot color="#C5C5CB" size={7} />
                      <span className="text-[#A0A0A7]">Cellular</span>
                      <span className="font-semibold text-[#EDEDEF]">{formattedCell.text}</span>
                    </div>
                  )}
                </div>
              </div>

              <ThroughputChartCanvas
                totalHistory={state.throughputHistory}
                wifiHistory={state.wifiHistory}
              />

              <div className="flex gap-2">
                <MiniStatBox
                  label="CURRENT"
                  value={formattedTotal.text}
                  valueColor="#FF7A29"
                />
                <MiniStatBox label="AVERAGE" value={formattedAvg.text} valueColor="#FFFFFF" />
                <MiniStatBox label="PEAK (60S)" value={formattedPeak.text} valueColor="#FFFFFF" />
              </div>
            </RivoraCard>

            {/* 2. Interface Throughput Split Card */}
            <RivoraCard>
              <div className="flex items-center justify-between font-mono-rivora text-[10.5px] tracking-[0.08em] text-[#A0A0A7]">
                <span>INTERFACE THROUGHPUT SPLIT</span>
                <span>SHARE</span>
              </div>

              {state.isWifiConnected && (
                <RivoraInsetBox>
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <NetworkDot color={isWifiAct ? '#F36712' : '#69696E'} size={10} />
                        <div>
                          <div className="text-[13.5px] font-semibold text-[#EDEDEF]">Wi-Fi</div>
                          <div className="font-mono-rivora text-[11px] text-[#85858D]">
                            {isWifiAct
                              ? `${state.wifiInterfaceName} · ${
                                  state.wifiStreams > 0
                                    ? `${state.wifiStreams} streams`
                                    : 'idle'
                                }`
                              : `${state.wifiInterfaceName} · disabled`}
                          </div>
                        </div>
                      </div>
                      <div className="font-mono-rivora">
                        <span
                          className="text-[14px] font-bold"
                          style={{ color: wifiRatio > 0 ? '#F36712' : '#85858D' }}
                        >
                          {isWifiAct ? formattedWifi.text : `0.0 ${formattedTotal.unit}`}
                        </span>
                        <span className="ml-1.5 text-[12.5px] font-semibold text-[#A0A0A7]">
                          · {isWifiAct ? `${wifiSharePct}%` : '0%'}
                        </span>
                      </div>
                    </div>
                    <LargeProgressBar
                      progress={isWifiAct ? wifiRatio : 0}
                      primaryColor={isWifiAct ? '#F36712' : '#69696E'}
                    />
                  </div>
                </RivoraInsetBox>
              )}

              {state.isCellularConnected && (
                <RivoraInsetBox>
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <NetworkDot color={isCellAct ? '#C5C5CB' : '#69696E'} size={10} />
                        <div>
                          <div className="text-[13.5px] font-semibold text-[#EDEDEF]">
                            Cellular
                          </div>
                          <div className="font-mono-rivora text-[11px] text-[#85858D]">
                            {isCellAct
                              ? `${state.cellularInterfaceName} · ${
                                  state.cellularStreams > 0
                                    ? `${state.cellularStreams} streams`
                                    : 'active'
                                }`
                              : `${state.cellularInterfaceName} · disabled`}
                          </div>
                        </div>
                      </div>
                      <div className="font-mono-rivora">
                        <span
                          className="text-[14px] font-bold"
                          style={{ color: cellRatio > 0 ? '#C5C5CB' : '#85858D' }}
                        >
                          {isCellAct ? formattedCell.text : `0.0 ${formattedTotal.unit}`}
                        </span>
                        <span className="ml-1.5 text-[12.5px] font-semibold text-[#A0A0A7]">
                          · {isCellAct ? `${cellSharePct}%` : '0%'}
                        </span>
                      </div>
                    </div>
                    <LargeProgressBar
                      progress={isCellAct ? cellRatio : 0}
                      primaryColor={isCellAct ? '#C5C5CB' : '#69696E'}
                    />
                  </div>
                </RivoraInsetBox>
              )}
            </RivoraCard>

            {/* 3. Combined Speed Aura Card */}
            <RivoraCard hasAura>
              <div className="flex items-center justify-between">
                <span className="text-[15px] font-semibold text-[#EDEDEF]">
                  {isDual
                    ? 'Combined speed'
                    : isCellAct
                    ? 'Cellular speed'
                    : isWifiAct
                    ? 'Wi-Fi speed'
                    : 'Standby'}
                </span>
                <div className="flex items-baseline gap-1">
                  <span className="font-mono-rivora text-[28px] font-bold text-white">
                    {formattedTotal.value}
                  </span>
                  <span className="font-mono-rivora text-[13px] text-[#A0A0A7]">
                    {formattedTotal.unit}
                  </span>
                </div>
              </div>

              <LargeProgressBar
                progress={isDual ? wifiRatio : isWifiAct ? 1 : 0}
                secondaryProgress={isDual ? cellRatio : isCellAct ? 1 : 0}
                height={6}
              />

              <div className="flex items-center gap-4 font-mono-rivora text-[11px] font-medium text-[#A0A0A7]">
                {state.isWifiConnected && (
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-[2px] bg-[#F36712]" />
                    <span>{isWifiAct ? `WI-FI ${wifiSharePct}%` : 'WI-FI (OFF)'}</span>
                  </div>
                )}
                {state.isCellularConnected && (
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 rounded-[2px]"
                      style={{ backgroundColor: isCellAct ? '#C5C5CB' : '#69696E' }}
                    />
                    <span>{isCellAct ? `CELLULAR ${cellSharePct}%` : 'CELLULAR (OFF)'}</span>
                  </div>
                )}
              </div>
            </RivoraCard>
          </div>
        )}

        {activeTab === 2 && (
          <div className="flex flex-col gap-3.5">
            {/* 1. Active File Card */}
            <RivoraCard>
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2.5">
                  <FileTile extension={fileExt} size="sm" />
                  <span className="flex-1 truncate text-[14.5px] font-semibold text-[#EDEDEF]">
                    {fileName}
                  </span>
                  <div className="flex items-center gap-1 font-mono-rivora text-[11px] text-[#A1A1A8]">
                    <FolderOutlineIcon className="h-3.5 w-3.5 text-[#A1A1A8]" />
                    <span>Downloads/</span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 font-mono-rivora text-[11.5px] text-[#A1A1A8]">
                  <span>{formatProgress(downloadedBytes, totalBytes)}</span>
                  <span>·</span>
                  <span
                    className="font-semibold"
                    style={{ color: isCompleted ? '#FF7A29' : '#EDEDEF' }}
                  >
                    {progressPct}%
                  </span>
                  <span>·</span>
                  <span style={{ color: isCompleted ? '#FF7A29' : '#A1A1A8' }}>
                    {isCompleted ? 'Completed' : state.isPaused ? 'Paused' : etaText}
                  </span>
                </div>
              </div>
            </RivoraCard>

            {/* 2. 200-Chunk Liquid Matrix Card */}
            <RivoraCard>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 text-[12px] font-medium text-[#EDEDEF]">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#E5A044]" />
                    <span>{isCellAct ? 'Cellular' : 'Cellular (off)'}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#2DD4BF]" />
                    <span>Wi-Fi</span>
                  </div>
                </div>
                <span className="font-mono-rivora text-[10.5px] text-[#8C8C94]">
                  {totalBytes > 0 && state.totalChunks > 0
                    ? (() => {
                        const mb = totalBytes / state.totalChunks / (1024 * 1024);
                        return `${state.totalChunks} chunks · ${
                          mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(mb * 1024)} KB`
                        } each`;
                      })()
                    : `${state.totalChunks} chunks`}
                </span>
              </div>

              <RivoraInsetBox padding="p-2.5">
                <ChunkMatrixCanvas
                  completedChunks={state.completedChunks}
                  totalChunks={state.totalChunks}
                  cols={20}
                  downloadedBytes={downloadedBytes}
                  totalBytes={totalBytes}
                  isPaused={state.isPaused}
                  droppedIndices={state.droppedIndices}
                />
              </RivoraInsetBox>

              <div className="flex gap-2">
                <MiniStatBox
                  label="DOWNLOADED"
                  value={`${state.completedChunks}`}
                  valueColor="#FF7A29"
                />
                <MiniStatBox
                  label="DROPPED"
                  value={`${state.droppedIndices.length}`}
                  valueColor="#D4D4D8"
                />
                <MiniStatBox
                  label="REMAINING"
                  value={`${Math.max(0, state.totalChunks - state.completedChunks)}`}
                />
              </div>
            </RivoraCard>
          </div>
        )}

        {activeTab === 3 && (
          <div className="flex flex-col gap-3.5">
            {/* 1. Active Network Interfaces Card */}
            <RivoraCard>
              <span className="font-mono-rivora text-[10.5px] tracking-[0.08em] text-[#A0A0A7]">
                ACTIVE NETWORK INTERFACES
              </span>

              {state.isWifiConnected && (
                <RivoraInsetBox onClick={onToggleWifi}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <NetworkDot color={isWifiAct ? '#F36712' : '#69696E'} size={10} />
                      <div>
                        <div
                          className="text-[15px] font-semibold"
                          style={{ color: isWifiAct ? '#EDEDEF' : '#69696E' }}
                        >
                          Wi-Fi
                        </div>
                        <div
                          className="font-mono-rivora text-[11px]"
                          style={{ color: isWifiAct ? '#85858D' : '#69696E' }}
                        >
                          {isWifiAct
                            ? `${state.wifiInterfaceName} · ${
                                state.wifiStreams > 0
                                  ? `${state.wifiStreams} streams`
                                  : 'active'
                              }`
                            : `${state.wifiInterfaceName} · disabled`}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right font-mono-rivora">
                        <span
                          className="text-[13.5px] font-semibold"
                          style={{ color: isWifiAct ? '#F36712' : '#85858D' }}
                        >
                          {isWifiAct ? formattedWifi.value : '0.0'}
                        </span>
                        {isWifiAct && (
                          <span className="ml-1 text-[11px] text-[#F36712]">
                            {formattedWifi.unit}
                          </span>
                        )}
                      </div>
                      <RivoraSwitch
                        checked={isWifiAct}
                        onCheckedChange={onToggleWifi}
                        activeColor="#F36712"
                      />
                    </div>
                  </div>
                </RivoraInsetBox>
              )}

              {state.isCellularConnected && (
                <RivoraInsetBox onClick={onToggleCellular}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <NetworkDot color={isCellAct ? '#C5C5CB' : '#69696E'} size={10} />
                      <div>
                        <div
                          className="text-[15px] font-semibold"
                          style={{ color: isCellAct ? '#EDEDEF' : '#69696E' }}
                        >
                          Cellular
                        </div>
                        <div
                          className="font-mono-rivora text-[11px]"
                          style={{ color: isCellAct ? '#85858D' : '#69696E' }}
                        >
                          {isCellAct
                            ? `${state.cellularInterfaceName} · ${
                                state.cellularStreams > 0
                                  ? `${state.cellularStreams} streams`
                                  : 'active'
                              }`
                            : `${state.cellularInterfaceName} · disabled`}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right font-mono-rivora">
                        <span
                          className="text-[13.5px] font-semibold"
                          style={{ color: isCellAct ? '#C5C5CB' : '#85858D' }}
                        >
                          {isCellAct ? formattedCell.value : '0.0'}
                        </span>
                        {isCellAct && (
                          <span className="ml-1 text-[11px] text-[#C5C5CB]">
                            {formattedCell.unit}
                          </span>
                        )}
                      </div>
                      <RivoraSwitch
                        checked={isCellAct}
                        onCheckedChange={onToggleCellular}
                        activeColor="#C5C5CB"
                      />
                    </div>
                  </div>
                </RivoraInsetBox>
              )}
            </RivoraCard>

            {/* 2. Combined Speed Card with Aura */}
            <RivoraCard hasAura>
              <div className="flex items-center justify-between">
                <span className="text-[18px] font-semibold text-[#EDEDEF]">
                  {isDual
                    ? 'Combined speed'
                    : isCellAct
                    ? 'Cellular speed'
                    : isWifiAct
                    ? 'Wi-Fi speed'
                    : 'Standby'}
                </span>
                <div className="flex items-baseline gap-1">
                  <span className="font-mono-rivora text-[32px] font-bold leading-none text-white">
                    {formattedTotal.value}
                  </span>
                  <span className="font-mono-rivora text-[13.5px] text-[#A0A0A7]">
                    {formattedTotal.unit}
                  </span>
                </div>
              </div>

              <LargeProgressBar
                progress={isDual ? wifiRatio : isWifiAct ? 1 : 0}
                secondaryProgress={isDual ? cellRatio : isCellAct ? 1 : 0}
                height={6}
              />

              <div className="flex items-center gap-4 font-mono-rivora text-[11px] font-medium text-[#A0A0A7]">
                {state.isWifiConnected && (
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-[2px] bg-[#F36712]" />
                    <span>{isWifiAct ? `WI-FI ${wifiSharePct}%` : 'WI-FI (OFF)'}</span>
                  </div>
                )}
                {state.isCellularConnected && (
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 rounded-[2px]"
                      style={{ backgroundColor: isCellAct ? '#C5C5CB' : '#69696E' }}
                    />
                    <span>{isCellAct ? `CELLULAR ${cellSharePct}%` : 'CELLULAR (OFF)'}</span>
                  </div>
                )}
              </div>
            </RivoraCard>

            {/* 3. Global Limits Button */}
            <RivoraButton
              text="Speed & data limits"
              variant="amberOutline"
              className="h-[44px] w-full"
              onClick={onOpenLimits}
            />
          </div>
        )}
      </main>

      {/* 3. Fixed Bottom Navigation Tab Bar */}
      <nav className="fixed bottom-0 left-1/2 z-20 w-full max-w-[540px] -translate-x-1/2 bg-[#17171A] border-t border-[#27272A] px-4 py-2.5">
        <div className="flex w-full gap-1 rounded-[12px] bg-[#121215] border border-[#27272A] p-1">
          {TABS.map((title, idx) => {
            const isSelected = activeTab === idx;
            return (
              <button
                key={title}
                type="button"
                onClick={() => onSelectTab(idx as DetailTab)}
                className={`flex h-[38px] flex-1 items-center justify-center rounded-[9px] text-[12px] transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#222225] border border-[#383844] font-semibold text-[#EDEDEF]'
                    : 'font-medium text-[#A0A0A7] hover:text-[#EDEDEF]'
                }`}
              >
                {title}
              </button>
            );
          })}
        </div>
      </nav>

      {showCancelConfirm && (
        <CancelDownloadConfirmDialog
          fileName={fileName}
          onConfirmCancel={() => {
            setShowCancelConfirm(false);
            onCancel();
          }}
          onDismiss={() => setShowCancelConfirm(false)}
        />
      )}
    </div>
  );
};
