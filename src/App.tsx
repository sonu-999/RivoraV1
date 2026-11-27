import { useEffect, useState } from 'react';
import { AddDownloadScreen } from './components/AddDownloadScreen';
import { BrowserScreen } from './components/BrowserScreen';
import { DetailView } from './components/DetailView';
import {
  LimitsDialog,
  NetworksDialog,
  SettingsDialog,
  WelcomeModal,
} from './components/Modals';
import { QueueScreen } from './components/QueueScreen';
import { useDownloadEngine } from './engine/useDownloadEngine';
import { AppView, DetailTab, ModalType, SpeedUnit } from './types/rivora';

export default function App() {
  const {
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
  } = useDownloadEngine();

  const [currentView, setCurrentView] = useState<AppView>('queue');
  const [activeTab, setActiveTab] = useState<DetailTab>(0);
  const [unit, setUnit] = useState<SpeedUnit>('MB/s');
  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(null);

  // Track active download id so if it finishes while on DetailView, DetailView shows its completed state cleanly
  useEffect(() => {
    if (state.activeItem) {
      setInspectedId(state.activeItem.id);
    }
  }, [state.activeItem]);

  const detailItem =
    state.activeItem ??
    state.finished.find((f) => f.id === inspectedId) ??
    null;

  const detailState =
    state.activeItem || !detailItem
      ? state
      : {
          ...state,
          activeItem: detailItem,
          completedChunks: detailItem.totalChunks,
          totalChunks: detailItem.totalChunks,
        };

  return (
    <div className="min-h-screen w-full bg-[#0A0A0B] text-[#EDEDEF]">
      <div className="mx-auto min-h-screen w-full max-w-[540px] border-x border-[#17171A] bg-[#0A0A0B] shadow-[0_0_80px_rgba(0,0,0,0.75)]">
        {currentView === 'add' && (
          <AddDownloadScreen
            queueCount={(state.activeItem ? 1 : 0) + state.queue.length}
            isWifiConnected={state.isWifiConnected}
            isCellularConnected={state.isCellularConnected}
            isWifiActive={state.isWifiActive}
            isCellularActive={state.isCellularActive}
            onNavigateToQueue={() => setCurrentView('queue')}
            onNavigateToBrowser={() => setCurrentView('browser')}
            onStartDownload={(params) => {
              const startedNow = startDownload(params);
              if (startedNow) {
                setActiveTab(0);
                setCurrentView('detail');
              } else {
                setCurrentView('queue');
              }
            }}
          />
        )}

        {currentView === 'queue' && (
          <QueueScreen
            activeItem={state.activeItem}
            queue={state.queue}
            finished={state.finished}
            wifiSpeedMBps={state.wifiSpeedMBps}
            cellularSpeedMBps={state.cellularSpeedMBps}
            isWifiActive={state.isWifiActive}
            isCellularActive={state.isCellularActive}
            isWifiConnected={state.isWifiConnected}
            isCellularConnected={state.isCellularConnected}
            isPaused={state.isPaused}
            etaSeconds={state.etaSeconds}
            statusMessage={state.statusMessage}
            unit={unit}
            onOpenDetail={() => {
              setActiveTab(0);
              setCurrentView('detail');
            }}
            onNavigateToAdd={() => setCurrentView('add')}
            onNavigateToBrowser={() => setCurrentView('browser')}
            onOpenNetworks={() => setActiveModal('networks')}
            onOpenSettings={() => setActiveModal('settings')}
            onTogglePause={togglePause}
            onCancelActive={() => {
              cancelDownload();
              setCurrentView('queue');
            }}
            onStartQueued={(id) => {
              startQueuedDownload(id);
              setActiveTab(0);
              setCurrentView('detail');
            }}
            onRemoveQueued={removeQueuedDownload}
            onOpenFile={openDownloadedFile}
            onDeleteFinished={deleteDownload}
          />
        )}

        {currentView === 'detail' && (
          <DetailView
            state={detailState}
            activeTab={activeTab}
            unit={unit}
            onSelectTab={setActiveTab}
            onSelectUnit={setUnit}
            onBackToQueue={() => setCurrentView('queue')}
            onTogglePause={togglePause}
            onCancel={() => {
              cancelDownload();
              setInspectedId(null);
              setCurrentView('queue');
            }}
            onOpenFile={openDownloadedFile}
            onToggleWifi={toggleWifi}
            onToggleCellular={toggleCellular}
            onOpenLimits={() => setActiveModal('limits')}
          />
        )}

        {currentView === 'browser' && (
          <BrowserScreen
            isWifiConnected={state.isWifiConnected}
            isWifiActive={state.isWifiActive}
            isCellularConnected={state.isCellularConnected}
            isCellularActive={state.isCellularActive}
            onBackToDownloads={() => setCurrentView('queue')}
            onStartDownload={startDownload}
            onOpenDetail={() => {
              setActiveTab(0);
              setCurrentView('detail');
            }}
          />
        )}
      </div>

      {/* Modals */}
      {activeModal === 'networks' && (
        <NetworksDialog
          isWifiConnected={state.isWifiConnected}
          isWifiActive={state.isWifiActive}
          isCellularConnected={state.isCellularConnected}
          isCellularActive={state.isCellularActive}
          onToggleWifi={toggleWifi}
          onToggleCellular={toggleCellular}
          onOpenLimits={() => setActiveModal('limits')}
          onDismiss={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'limits' && (
        <LimitsDialog
          limits={limits}
          onSaveLimits={setLimits}
          onDismiss={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'settings' && (
        <SettingsDialog
          unit={unit}
          onSelectUnit={setUnit}
          torrentSettings={torrentSettings}
          onUpdateTorrentSettings={setTorrentSettings}
          onOpenLimits={() => setActiveModal('limits')}
          onOpenWelcome={() => setActiveModal('welcome')}
          onDismiss={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'welcome' && (
        <WelcomeModal onFinish={() => setActiveModal(null)} />
      )}
    </div>
  );
}
