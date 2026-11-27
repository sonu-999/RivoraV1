# Rivora (Web Port)

Web adaptation of **Rivora** (`https://github.com/JishnuPG-tech/Rivora.git`), ported from Android (Kotlin / Jetpack Compose) to **React + TypeScript + Tailwind CSS + Express**.

## Ported Features

- **Downloads Queue & Management**: Active transfer card with live progress, queue list with manual promotion/removal, completed downloads with browser file export, and empty state.
- **Link Pre-Validation & Prober (`/api/probe`)**: Server-side HTTP/HTTPS range probing (`Range: bytes=0-1023`), `Content-Disposition` filename extraction, MIME/extension validation, HTML webpage rejection, and `.torrent`/magnet parsing.
- **Multi-Stream Chunked Download Engine (`/api/proxy-download` & `/api/sample-file/*`)**: Splits resumable files into 200 concurrent byte-range chunks across simulated Wi-Fi (`wlan0`) and Cellular (`rmnet0`) channels, assembling chunks into a downloadable `Blob` with Pause, Resume, and Cancel support.
- **Overview & Speed Merger Canvas**: Animated Bezier stream convergence diagram (`SpeedMergerCanvas`) into total speed readout and per-interface share bars.
- **60-Second Throughput Telemetry**: Dual-series stacked area chart (`ThroughputChartCanvas`) with Current, Average, and Peak (60s) readouts, plus `MB/s` / `Mbps` unit switching.
- **200-Chunk Liquid Worker Matrix (`ChunkMatrixCanvas`)**: 20×10 grid displaying completed chunks, dropped/retried chunks, pending chunks, and bottom-up liquid fill for the active chunk.
- **Network Controls, Limits & Settings**: Interface toggles, Cellular speed cap throttling slider, daily data budget tracking, torrent engine toggles, and onboarding tour.

## Known Web Limitations

- **Single Browser Network Stack**: Web browsers cannot bind separate sockets to physical `wlan0` and `rmnet0` interfaces; interface channels are modeled over concurrent worker streams with real HTTP byte-range throttling.
- **Magnet / `.torrent` Transfers**: Browsers cannot open raw UDP/TCP BitTorrent peer sockets; `.torrent` files and `magnet:` URIs run via a multi-peer swarm simulation.
- **Ephemeral Storage**: Completed file blobs reside in browser memory for immediate download; download history metadata persists in `localStorage`.
