export interface FormattedSpeed {
  value: string;
  unit: string;
  text: string;
}

/**
 * Port of ByteFormatter.kt:
 * Formats raw bytes into appropriately scaled file sizes (B, KB, MB, GB, TB).
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const kb = 1024;
  const mb = kb * 1024;
  const gb = mb * 1024;
  const tb = gb * 1024;

  if (bytes >= tb) return `${(bytes / tb).toFixed(2)} TB`;
  if (bytes >= gb) return `${(bytes / gb).toFixed(2)} GB`;
  if (bytes >= mb) return `${(bytes / mb).toFixed(1)} MB`;
  if (bytes >= kb) return `${(bytes / kb).toFixed(1)} KB`;
  return `${Math.round(bytes)} B`;
}

/**
 * Formats downloaded bytes dynamically against the total file size.
 */
export function formatProgress(downloaded: number, total: number): string {
  if (!total || total <= 0) return formatBytes(downloaded);
  return `${formatBytes(downloaded)} of ${formatBytes(total)}`;
}

/**
 * Dynamically formats transfer speed based on value and unit mode ('MB/s' or 'Mbps').
 */
export function formatSpeed(speedMBps: number, unitMode: 'MB/s' | 'Mbps' = 'MB/s'): FormattedSpeed {
  const isBits = unitMode.toLowerCase() === 'mbps';
  const bytesPerSec = Math.max(0, speedMBps * 1024 * 1024);

  if (isBits) {
    const bitsPerSec = bytesPerSec * 8;
    const kb = 1024;
    const mbThreshold = 1000 * kb;
    const gbThreshold = 1000 * 1024 * kb;
    const mb = kb * 1024;
    const gb = mb * 1024;

    let value = '0.0';
    let unit = 'Kbps';
    if (bitsPerSec <= 0) {
      value = '0.0';
      unit = 'Kbps';
    } else if (bitsPerSec < kb) {
      value = bitsPerSec.toFixed(0);
      unit = 'bps';
    } else if (bitsPerSec < mbThreshold) {
      value = (bitsPerSec / kb).toFixed(1);
      unit = 'Kbps';
    } else if (bitsPerSec < gbThreshold) {
      value = (bitsPerSec / mb).toFixed(1);
      unit = 'Mbps';
    } else {
      value = (bitsPerSec / gb).toFixed(2);
      unit = 'Gbps';
    }
    return { value, unit, text: `${value} ${unit}` };
  }

  const kb = 1024;
  const mbThreshold = 1000 * kb;
  const gbThreshold = 1000 * 1024 * kb;
  const mb = 1024 * 1024;
  const gb = mb * 1024;
  const tb = gb * 1024;

  let value = '0.0';
  let unit = 'KB/s';
  if (bytesPerSec <= 0) {
    value = '0.0';
    unit = 'KB/s';
  } else if (bytesPerSec < kb) {
    value = bytesPerSec.toFixed(0);
    unit = 'B/s';
  } else if (bytesPerSec < mbThreshold) {
    value = (bytesPerSec / kb).toFixed(1);
    unit = 'KB/s';
  } else if (bytesPerSec < gbThreshold) {
    value = (bytesPerSec / mb).toFixed(1);
    unit = 'MB/s';
  } else if (bytesPerSec < tb) {
    value = (bytesPerSec / gb).toFixed(2);
    unit = 'GB/s';
  } else {
    value = (bytesPerSec / tb).toFixed(2);
    unit = 'TB/s';
  }
  return { value, unit, text: `${value} ${unit}` };
}

/**
 * Formats estimated remaining seconds into human-readable time with proper units.
 */
export function formatEta(seconds: number, includeSuffix = true): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'Calculating...';
  const suffix = includeSuffix ? ' left' : '';
  const s = Math.round(seconds);

  if (s < 60) return `${s}s${suffix}`;
  if (s < 3600) {
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return secs > 0 ? `${mins}m ${secs}s${suffix}` : `${mins}m${suffix}`;
  }
  if (s < 86400) {
    const hours = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    return mins > 0 ? `${hours}h ${mins}m${suffix}` : `${hours}h${suffix}`;
  }
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  return hours > 0 ? `${days}d ${hours}h${suffix}` : `${days}d${suffix}`;
}
