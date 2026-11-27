export type DownloadStatus = 'ACTIVE' | 'PAUSED' | 'FINISHED' | 'QUEUED' | 'CANCELED';

export type SpeedUnit = 'MB/s' | 'Mbps';

export type AppView = 'queue' | 'add' | 'detail' | 'browser';

export type DetailTab = 0 | 1 | 2 | 3; // 0: Overview, 1: Throughput, 2: Chunks, 3: Networks

export type ModalType = 'networks' | 'limits' | 'settings' | 'welcome' | null;

export interface SniffedLink {
  url: string;
  label: string;
  extension: string;
  category: 'video' | 'audio' | 'archive' | 'app' | 'document' | 'torrent' | 'other';
}

export interface BlockedItem {
  url: string;
  resourceType: string;
  rule: string;
}

export interface BrowsePageResult {
  type: 'page';
  finalUrl: string;
  title: string;
  html: string;
  sniffedLinks: SniffedLink[];
  blockedItems: BlockedItem[];
  blockedCount: number;
  cosmeticBlockedCount: number;
  adblockEnabled: boolean;
  engineLabel: string;
}

export interface BrowseDownloadResult {
  type: 'download';
  probe: ProbeResult;
}

export type BrowseResponse = BrowsePageResult | BrowseDownloadResult;

export interface DownloadItem {
  id: string;
  fileName: string;
  fileExtension: string;
  totalBytes: number;
  downloadedBytes: number;
  status: DownloadStatus;
  host: string;
  timeAgo: string;
  destinationPath: string;
  downloadUrl: string;
  isResumable: boolean;
  completedChunks: number;
  totalChunks: number;
  droppedChunks: number;
}

export interface ProbeResult {
  url: string;
  fileName: string;
  fileExtension: string;
  totalBytes: number;
  isResumable: boolean;
  contentType?: string;
  isDownloadable: boolean;
  validationWarning?: string | null;
  isSuccess: boolean;
  errorMessage?: string | null;
}

export interface NetworkLimits {
  cellularCapMBps: number; // 0 = Unlimited, 1..20 MB/s cap
  dailyBudgetGB: number;
  dailyUsedGB: number;
  stopAtLimit: boolean;
}

export interface TorrentSettings {
  dhtEnabled: boolean;
  trackersEnabled: boolean;
  sequentialEnabled: boolean;
}

export interface RivoraEngineState {
  activeItem: DownloadItem | null;
  queue: DownloadItem[];
  finished: DownloadItem[];
  isPaused: boolean;
  wifiSpeedMBps: number;
  cellularSpeedMBps: number;
  wifiStreams: number;
  cellularStreams: number;
  wifiInterfaceName: string;
  cellularInterfaceName: string;
  isWifiConnected: boolean;
  isCellularConnected: boolean;
  isWifiActive: boolean;
  isCellularActive: boolean;
  completedChunks: number;
  totalChunks: number;
  droppedIndices: number[];
  etaSeconds: number;
  statusMessage: string | null;
  throughputHistory: number[]; // 60-second sliding window (total MB/s)
  wifiHistory: number[]; // 60-second sliding window (wifi MB/s)
  cellularHistory: number[]; // 60-second sliding window (cellular MB/s)
}
