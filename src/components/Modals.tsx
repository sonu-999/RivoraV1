import React, { useState } from 'react';
import {
  ArrowRight,
  Bolt,
  Close,
  Folder,
  Gauge,
  Layers,
  Rocket,
  ShieldCheck,
} from './Icons';
import { NetworkLimits, SpeedUnit, TorrentSettings } from '../types/rivora';
import {
  LargeProgressBar,
  NetworkDot,
  RivoraButton,
  RivoraCard,
  RivoraInsetBox,
  RivoraSwitch,
} from './RivoraUI';

export const CancelDownloadConfirmDialog: React.FC<{
  fileName: string;
  onConfirmCancel: () => void;
  onDismiss: () => void;
}> = ({ fileName, onConfirmCancel, onDismiss }) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 backdrop-blur-[2px]"
    onClick={onDismiss}
  >
    <div
      className="w-full max-w-[380px] rounded-[16px] bg-[#17171A] border border-[#27272A] p-[22px]"
      onClick={(e) => e.stopPropagation()}
    >
      <h2 className="text-[18px] font-semibold text-[#EDEDEF]">Cancel Download?</h2>
      <p className="mt-2.5 text-[13px] leading-[18px] text-[#A0A0A7]">
        Delete in-progress download of &ldquo;{fileName}&rdquo;? This removes the partial
        payload.
      </p>
      <div className="mt-5 flex justify-end gap-2.5">
        <RivoraButton text="Keep" variant="dark" onClick={onDismiss} />
        <RivoraButton text="Delete Download" variant="danger" onClick={onConfirmCancel} />
      </div>
    </div>
  </div>
);

export const NetworksDialog: React.FC<{
  isWifiConnected: boolean;
  isWifiActive: boolean;
  isCellularConnected: boolean;
  isCellularActive: boolean;
  onToggleWifi: () => void;
  onToggleCellular: () => void;
  onOpenLimits: () => void;
  onDismiss: () => void;
}> = ({
  isWifiConnected,
  isWifiActive,
  isCellularConnected,
  isCellularActive,
  onToggleWifi,
  onToggleCellular,
  onOpenLimits,
  onDismiss,
}) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 backdrop-blur-[2px]"
    onClick={onDismiss}
  >
    <div
      className="w-full max-w-[400px] overflow-hidden rounded-[22px] bg-[#17171A] border border-[#27272A]"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between px-5 py-4">
        <h2 className="text-[18px] font-semibold text-[#EDEDEF]">Active Networks</h2>
        <button
          type="button"
          onClick={onDismiss}
          className="text-[#A0A0A7] hover:text-[#EDEDEF] cursor-pointer"
        >
          <Close className="h-4 w-4" />
        </button>
      </div>

      <div className="h-px w-full bg-[#27272A]" />

      {isWifiConnected && (
        <div className="flex items-center justify-between px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <NetworkDot color={isWifiActive ? '#F36712' : '#69696E'} size={11} />
            <div>
              <div className="text-[14px] font-semibold text-[#EDEDEF]">Wi-Fi</div>
              <div className="font-mono-rivora text-[11px] text-[#85858D]">wlan0</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span
              className="font-mono-rivora text-[11px] font-medium"
              style={{ color: isWifiActive ? '#FF7A29' : '#85858D' }}
            >
              {isWifiActive ? 'Connected ›' : 'Disabled'}
            </span>
            <RivoraSwitch
              checked={isWifiActive}
              onCheckedChange={onToggleWifi}
              activeColor="#F36712"
            />
          </div>
        </div>
      )}

      {isWifiConnected && isCellularConnected && <div className="h-px w-full bg-[#27272A]" />}

      {isCellularConnected && (
        <div className="flex items-center justify-between px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <NetworkDot color={isCellularActive ? '#C5C5CB' : '#69696E'} size={11} />
            <div>
              <div className="text-[14px] font-semibold text-[#EDEDEF]">Cellular</div>
              <div className="font-mono-rivora text-[11px] text-[#85858D]">rmnet0</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span
              className="font-mono-rivora text-[11px] font-medium"
              style={{ color: isCellularActive ? '#EDEDEF' : '#85858D' }}
            >
              {isCellularActive ? 'Connected ›' : 'Disabled'}
            </span>
            <RivoraSwitch
              checked={isCellularActive}
              onCheckedChange={onToggleCellular}
              activeColor="#C5C5CB"
            />
          </div>
        </div>
      )}

      <div className="flex items-center justify-between bg-[#151518] border-t border-[#27272A] px-5 py-3.5">
        <RivoraButton
          text="Speed & Data Limits"
          variant="amberOutline"
          onClick={() => {
            onDismiss();
            onOpenLimits();
          }}
        />
        <RivoraButton text="Done" variant="dark" onClick={onDismiss} />
      </div>
    </div>
  </div>
);

export const LimitsDialog: React.FC<{
  limits: NetworkLimits;
  onSaveLimits: (next: NetworkLimits) => void;
  onDismiss: () => void;
}> = ({ limits, onSaveLimits, onDismiss }) => {
  const [draft, setDraft] = useState<NetworkLimits>(limits);
  const usedRatio = Math.min(1, draft.dailyUsedGB / Math.max(0.1, draft.dailyBudgetGB));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 backdrop-blur-[2px]"
      onClick={onDismiss}
    >
      <div
        className="w-full max-w-[420px] max-h-[90vh] overflow-y-auto rounded-[22px] bg-[#17171A] border border-[#27272A] p-4 flex flex-col gap-3.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[18px] font-semibold text-[#EDEDEF]">Speed & Data Limits</h2>
          <button
            type="button"
            onClick={onDismiss}
            className="text-[#A0A0A7] hover:text-[#EDEDEF] cursor-pointer"
          >
            <Close className="h-4 w-4" />
          </button>
        </div>

        {/* 1. Cellular Limits Card with Aura */}
        <RivoraCard hasAura>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <NetworkDot color="#C5C5CB" size={10} />
              <span className="text-[13.5px] font-semibold text-[#EDEDEF]">
                Cellular Limits
              </span>
            </div>
            <span className="font-mono-rivora text-[10.5px] font-medium tracking-[0.08em] text-[#FF7A29]">
              {draft.cellularCapMBps > 0 || draft.stopAtLimit ? 'LIMITS ON' : 'UNLIMITED'}
            </span>
          </div>

          <RivoraInsetBox>
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[13.5px] font-medium text-[#EDEDEF]">Speed cap</span>
                <span className="font-mono-rivora text-[13.5px] font-bold text-[#EDEDEF]">
                  {draft.cellularCapMBps === 0 ? 'Unlimited' : `${draft.cellularCapMBps} MB/s`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={1}
                value={draft.cellularCapMBps}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, cellularCapMBps: Number(e.target.value) }))
                }
                className="rivora-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(to right, #FFFFFF ${(draft.cellularCapMBps / 20) * 100}%, #333336 ${(draft.cellularCapMBps / 20) * 100}%)`,
                }}
              />
              <div className="flex justify-between font-mono-rivora text-[11px] text-[#85858D]">
                <span>0 (Off)</span>
                <span>20 MB/s</span>
              </div>
            </div>
          </RivoraInsetBox>

          <RivoraInsetBox>
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[13.5px] font-medium text-[#EDEDEF]">
                  Daily data budget
                </span>
                <span className="font-mono-rivora text-[13.5px] font-bold text-[#EDEDEF]">
                  {draft.dailyUsedGB.toFixed(2)} / {draft.dailyBudgetGB.toFixed(1)} GB
                </span>
              </div>
              <LargeProgressBar
                progress={usedRatio}
                secondaryProgress={Math.max(0, 1 - usedRatio)}
                primaryColor="#FFFFFF"
                secondaryColor="#F36712"
                height={7}
              />
              <div className="flex items-center justify-between pt-0.5">
                <span className="text-[13.5px] font-medium text-[#A0A0A7]">Stop at limit</span>
                <RivoraSwitch
                  checked={draft.stopAtLimit}
                  onCheckedChange={(v) => setDraft((d) => ({ ...d, stopAtLimit: v }))}
                  activeColor="#F36712"
                />
              </div>
            </div>
          </RivoraInsetBox>
        </RivoraCard>

        {/* 2. Wi-Fi No Limits Summary */}
        <RivoraCard>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <NetworkDot color="#F36712" size={10} />
              <span className="text-[13.5px] font-semibold text-[#EDEDEF]">Wi-Fi</span>
            </div>
            <span className="font-mono-rivora text-[10.5px] font-medium tracking-[0.08em] text-[#85858D]">
              NO LIMITS
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <RivoraInsetBox padding="p-3">
              <div className="font-mono-rivora text-[10px] tracking-[0.08em] text-[#85858D]">
                SPEED CAP
              </div>
              <div className="mt-1 text-[13.5px] font-semibold text-[#EDEDEF]">Off</div>
            </RivoraInsetBox>
            <RivoraInsetBox padding="p-3">
              <div className="font-mono-rivora text-[10px] tracking-[0.08em] text-[#85858D]">
                DATA
              </div>
              <div className="mt-1 text-[13.5px] font-semibold text-[#EDEDEF]">Unlimited</div>
            </RivoraInsetBox>
          </div>
        </RivoraCard>

        <RivoraButton
          text="Apply Limits"
          variant="amber"
          className="h-[44px] w-full"
          onClick={() => {
            onSaveLimits(draft);
            onDismiss();
          }}
        />
      </div>
    </div>
  );
};

export const SettingsDialog: React.FC<{
  unit: SpeedUnit;
  onSelectUnit: (unit: SpeedUnit) => void;
  torrentSettings: TorrentSettings;
  onUpdateTorrentSettings: (next: TorrentSettings) => void;
  onOpenLimits: () => void;
  onOpenWelcome: () => void;
  onDismiss: () => void;
}> = ({
  unit,
  onSelectUnit,
  torrentSettings,
  onUpdateTorrentSettings,
  onOpenLimits,
  onOpenWelcome,
  onDismiss,
}) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 backdrop-blur-[2px]"
    onClick={onDismiss}
  >
    <div
      className="w-full max-w-[410px] max-h-[90vh] overflow-y-auto rounded-[18px] bg-[#17171A] border border-[#27272A] p-[18px] flex flex-col gap-3"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-[18px] font-semibold text-[#EDEDEF]">Settings</h2>
        <span className="rounded-[6px] bg-[#222225] border border-[#343437] px-2 py-0.5 font-mono-rivora text-[11px] font-semibold text-[#FF7A29]">
          v1.1.3
        </span>
      </div>

      {/* Telemetry Speed Unit */}
      <RivoraCard>
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[13.5px] font-semibold text-[#EDEDEF]">Telemetry Unit</div>
            <div className="text-[11px] text-[#85858D]">Throughput display format</div>
          </div>
          <div className="flex rounded-[8px] bg-[#121215] border border-[#27272A] p-0.5">
            {(['MB/s', 'Mbps'] as SpeedUnit[]).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => onSelectUnit(u)}
                className={`rounded-[6px] px-2.5 py-1 font-mono-rivora text-[11px] font-medium transition-colors cursor-pointer ${
                  unit === u
                    ? 'bg-[#222225] text-[#FF7A29]'
                    : 'text-[#85858D] hover:text-[#EDEDEF]'
                }`}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
      </RivoraCard>

      {/* Torrent Engine */}
      <RivoraCard>
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-[18px] w-[18px] text-[#F36712]" />
          <div>
            <div className="text-[13.5px] font-semibold text-[#EDEDEF]">Torrent Engine</div>
            <div className="text-[11px] text-[#85858D]">Swarm discovery & stream mode</div>
          </div>
        </div>

        <RivoraInsetBox padding="px-3.5 py-2.5">
          <div className="flex flex-col divide-y divide-[#27272A]">
            <div className="flex items-center justify-between py-2">
              <span className="text-[12.5px] font-medium text-[#EDEDEF]">DHT discovery</span>
              <RivoraSwitch
                checked={torrentSettings.dhtEnabled}
                onCheckedChange={(v) =>
                  onUpdateTorrentSettings({ ...torrentSettings, dhtEnabled: v })
                }
              />
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-[12.5px] font-medium text-[#EDEDEF]">Public trackers</span>
              <RivoraSwitch
                checked={torrentSettings.trackersEnabled}
                onCheckedChange={(v) =>
                  onUpdateTorrentSettings({ ...torrentSettings, trackersEnabled: v })
                }
              />
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-[12.5px] font-medium text-[#EDEDEF]">Sequential mode</span>
              <RivoraSwitch
                checked={torrentSettings.sequentialEnabled}
                onCheckedChange={(v) =>
                  onUpdateTorrentSettings({ ...torrentSettings, sequentialEnabled: v })
                }
              />
            </div>
          </div>
        </RivoraInsetBox>
      </RivoraCard>

      {/* Network Limits Shortcut */}
      <RivoraCard
        onClick={() => {
          onDismiss();
          onOpenLimits();
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Gauge className="h-[18px] w-[18px] text-[#F36712]" />
            <div>
              <div className="text-[13.5px] font-semibold text-[#EDEDEF]">Network Limits</div>
              <div className="text-[11px] text-[#85858D]">Speed & data budgets</div>
            </div>
          </div>
          <span className="text-[12px] font-semibold text-[#FF7A29]">Edit ▾</span>
        </div>
      </RivoraCard>

      {/* Storage Path */}
      <RivoraCard>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Folder className="h-[18px] w-[18px] text-[#F36712]" />
            <div>
              <div className="text-[13.5px] font-semibold text-[#EDEDEF]">Download Path</div>
              <div className="font-mono-rivora text-[11px] text-[#85858D]">
                Downloads/Rivora
              </div>
            </div>
          </div>
          <span className="text-[11px] font-medium text-[#69696E]">Browser Save</span>
        </div>
      </RivoraCard>

      <div className="flex items-center gap-2 pt-1">
        <RivoraButton
          text="Welcome Tour"
          variant="amberOutline"
          className="flex-1"
          onClick={() => {
            onDismiss();
            onOpenWelcome();
          }}
        />
        <RivoraButton text="Done" variant="dark" className="flex-1" onClick={onDismiss} />
      </div>
    </div>
  </div>
);

const WELCOME_SLIDES = [
  {
    icon: Bolt,
    tag: 'CONCURRENCY',
    title: 'Dual-Channel Turbo',
    description:
      'Download over Wi-Fi and Cellular pipelines concurrently for aggregated multi-stream throughput.',
  },
  {
    icon: Layers,
    tag: 'RESUMABLE',
    title: 'Dynamic Slices',
    description:
      'Files are partitioned into 200 liquid worker chunks. Pause, resume, or toggle interfaces anytime.',
  },
  {
    icon: Folder,
    tag: 'STORAGE',
    title: 'Direct File Assembly',
    description:
      'Chunks assemble in-order and export directly to your device downloads folder when finished.',
  },
];

export const WelcomeModal: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  const [page, setPage] = useState(0);
  const slide = WELCOME_SLIDES[page];
  const SlideIcon = slide.icon;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0A0B]/95 px-4">
      <div className="flex h-[540px] w-full max-w-[440px] flex-col justify-between rounded-[24px] bg-[#0E0E10] border border-[#27272A] p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="Rivora Logo"
              className="h-7 w-7 rounded-[7px] object-cover"
            />
            <span className="text-[19px] font-bold text-[#EDEDEF]">Rivora</span>
          </div>
          {page < 2 && (
            <button
              type="button"
              onClick={onFinish}
              className="rounded-[8px] bg-[#17171A] border border-[#27272A] px-3.5 py-1.5 text-[12.5px] font-medium text-[#A0A0A7] hover:text-[#EDEDEF] cursor-pointer"
            >
              Skip
            </button>
          )}
        </div>

        <div className="flex flex-col items-center text-center px-4">
          <div className="flex h-[76px] w-[76px] items-center justify-center rounded-[20px] bg-[#17171A] border border-[#27272A]">
            <SlideIcon className="h-8 w-8 text-[#FF7A29]" />
          </div>
          <span className="mt-7 rounded-[6px] bg-[#F36712]/20 border border-[#F36712]/40 px-2.5 py-1 font-mono-rivora text-[10px] font-semibold tracking-[0.12em] text-[#FF7A29]">
            {slide.tag}
          </span>
          <h2 className="mt-3.5 text-[23px] font-bold tracking-tight text-[#EDEDEF]">
            {slide.title}
          </h2>
          <p className="mt-2.5 max-w-[320px] text-[14px] leading-[21px] text-[#A0A0A7]">
            {slide.description}
          </p>
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            {[0, 1, 2].map((i) => (
              <button
                key={i}
                type="button"
                aria-label={`Slide ${i + 1}`}
                onClick={() => setPage(i)}
                className="h-1.5 rounded-full transition-all duration-200 cursor-pointer"
                style={{
                  width: page === i ? 24 : 8,
                  backgroundColor: page === i ? '#FF7A29' : '#333336',
                }}
              />
            ))}
          </div>

          {page < 2 ? (
            <button
              type="button"
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex h-[42px] items-center gap-2 rounded-[10px] bg-[#222225] border border-[#27272A] px-5 text-[14px] font-semibold text-[#EDEDEF] hover:border-[#343437] cursor-pointer"
            >
              <span>Next</span>
              <ArrowRight className="h-4 w-4 text-[#FF7A29]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onFinish}
              className="inline-flex h-[42px] items-center gap-2 rounded-[10px] bg-gradient-to-r from-[#F36712] to-[#FF7A29] px-5 text-[14px] font-bold text-[#0A0A0B] cursor-pointer"
            >
              <span>Get Started</span>
              <Rocket className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
