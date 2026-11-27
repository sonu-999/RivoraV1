import * as cheerio from 'cheerio';
import dns from 'dns/promises';
import express from 'express';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  BlockCheckResourceType,
  getAdblockerStatus,
  getCosmeticStylesForPage,
  matchAdblockNetworkRule,
  warmupFullAdblockerEngine,
} from './server/adblocker.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';

const DOWNLOADABLE_EXTENSIONS = new Set([
  'mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'webm', 'm4v', 'mpg', 'mpeg', 'ts', 'm2ts', '3gp',
  'mp3', 'flac', 'wav', 'aac', 'ogg', 'm4a', 'wma', 'opus', 'alac', 'aiff',
  'zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso', 'img', 'dmg', 'tgz', 'tbz2', 'cab',
  'exe', 'msi', 'apk', 'xapk', 'apkm', 'deb', 'rpm', 'bin', 'jar', 'appimage', 'pkg', 'run', 'ipa',
  'pdf', 'epub', 'mobi', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'rtf',
  'torrent', 'sql', 'db', 'sqlite', 'sqlite3',
]);

const BROWSER_SNIFF_EXTENSIONS = new Set([
  ...DOWNLOADABLE_EXTENSIONS,
  'webm', 'ogv', 'm3u8', 'mpd',
]);

const WEB_PAGE_EXTENSIONS = new Set(['html', 'htm', 'php', 'asp', 'aspx', 'jsp', 'cgi', 'shtml', 'xhtml']);

interface SampleCatalogEntry {
  fileName: string;
  extension: string;
  sizeBytes: number;
  contentType: string;
}

const SAMPLE_FILES: Record<string, SampleCatalogEntry> = {
  'rivora-suite-32mb.zip': {
    fileName: 'Rivora-Suite-v1.1.3.zip',
    extension: 'ZIP',
    sizeBytes: 32 * 1024 * 1024,
    contentType: 'application/zip',
  },
  'linux-kernel-64mb.iso': {
    fileName: 'Linux-Netboot-6.12.iso',
    extension: 'ISO',
    sizeBytes: 64 * 1024 * 1024,
    contentType: 'application/x-iso9660-image',
  },
  'studio-master-16mb.flac': {
    fileName: 'Studio-Master-24bit.flac',
    extension: 'FLAC',
    sizeBytes: 16 * 1024 * 1024,
    contentType: 'audio/flac',
  },
};

function isPrivateIpAddress(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '').toLowerCase();
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA
    if (clean.startsWith('fe80:')) return true; // link-local
    return false;
  }
  return true;
}

function isBlockedHostnameSyntax(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === 'metadata.google.internal'
  ) {
    return true;
  }
  if (net.isIP(h) && isPrivateIpAddress(h)) return true;
  return false;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS protocols are allowed');
  }

  const cleanHost = parsed.hostname.replace(/^\[|\]$/g, '');

  if (isBlockedHostnameSyntax(cleanHost)) {
    throw new Error('Private or internal network addresses are not permitted');
  }

  if (!net.isIP(cleanHost)) {
    try {
      const records = await dns.lookup(cleanHost, { all: true });
      if (!records.length) {
        throw new Error('Host could not be resolved');
      }
      for (const rec of records) {
        if (isPrivateIpAddress(rec.address)) {
          throw new Error('Target resolves to a restricted network address');
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('restricted')) throw err;
      throw new Error('Could not resolve target hostname');
    }
  }

  return parsed;
}

async function safeExternalFetch(
  initialUrl: string,
  init: RequestInit = {},
  maxRedirects = 5
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    await assertSafeExternalUrl(currentUrl);
    const resp = await fetch(currentUrl, {
      ...init,
      redirect: 'manual',
    });

    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      try {
        await resp.body?.cancel();
      } catch {
        // ignore
      }
      if (!location) {
        return { response: resp, finalUrl: currentUrl };
      }
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    return { response: resp, finalUrl: currentUrl };
  }
  throw new Error('Too many redirects');
}

function isDownloadableMime(cleanType: string): boolean {
  if (!cleanType) return false;
  if (
    cleanType.startsWith('video/') ||
    cleanType.startsWith('audio/') ||
    cleanType.startsWith('font/')
  ) {
    return true;
  }
  if (
    cleanType === 'application/octet-stream' ||
    cleanType === 'application/x-binary' ||
    cleanType === 'application/binary' ||
    cleanType === 'binary/octet-stream' ||
    cleanType === 'application/force-download' ||
    cleanType === 'application/zip' ||
    cleanType === 'application/pdf' ||
    cleanType === 'application/x-bittorrent' ||
    cleanType === 'application/vnd.android.package-archive' ||
    cleanType === 'application/x-iso9660-image' ||
    cleanType.includes('compressed') ||
    cleanType.includes('rar') ||
    cleanType.includes('7z') ||
    cleanType.includes('tar') ||
    cleanType.includes('gzip')
  ) {
    return true;
  }
  return false;
}

function parseContentDisposition(header: string | null): string | null {
  if (!header) return null;
  const rfc5987 = /filename\*=UTF-8''([^;\s]+)/i.exec(header);
  if (rfc5987?.[1]) {
    try {
      return decodeURIComponent(rfc5987[1]);
    } catch {
      return rfc5987[1];
    }
  }
  const quoted = /filename="([^"]+)"/i.exec(header);
  if (quoted?.[1]) return quoted[1];
  const unquoted = /filename=([^;\s]+)/i.exec(header);
  if (unquoted?.[1]) return unquoted[1];
  return null;
}

function extractFileNameFromUrl(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    if (!last) return null;
    const decoded = decodeURIComponent(last);
    return decoded || null;
  } catch {
    return null;
  }
}

function extractMagnetDisplayName(magnetUri: string): string {
  const dnMatch = /[?&]dn=([^&]+)/i.exec(magnetUri);
  if (dnMatch?.[1]) {
    try {
      return decodeURIComponent(dnMatch[1].replace(/\+/g, ' '));
    } catch {
      return dnMatch[1];
    }
  }
  const btihMatch = /btih:([a-zA-Z0-9]+)/i.exec(magnetUri);
  if (btihMatch?.[1]) {
    return `Torrent-${btihMatch[1].slice(0, 8)}.torrent`;
  }
  return 'Magnet-Transfer.torrent';
}

function inferExtension(cleanMime: string): string {
  if (cleanMime.includes('zip')) return 'ZIP';
  if (cleanMime.includes('pdf')) return 'PDF';
  if (cleanMime.includes('mp4')) return 'MP4';
  if (cleanMime.includes('mpeg')) return 'MP3';
  if (cleanMime.includes('flac')) return 'FLAC';
  if (cleanMime.includes('iso')) return 'ISO';
  if (cleanMime.includes('android.package-archive')) return 'APK';
  if (cleanMime.includes('png')) return 'PNG';
  if (cleanMime.includes('jpeg')) return 'JPG';
  return 'BIN';
}

function categorizeExtension(ext: string): 'video' | 'audio' | 'archive' | 'app' | 'document' | 'torrent' | 'other' {
  const e = ext.toLowerCase();
  if (['mp4', 'mkv', 'avi', 'mov', 'webm', 'm4v', 'ts', '3gp', 'flv', 'ogv', 'm3u8', 'mpd'].includes(e)) return 'video';
  if (['mp3', 'flac', 'wav', 'aac', 'ogg', 'm4a', 'opus', 'alac', 'aiff'].includes(e)) return 'audio';
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso', 'img', 'dmg', 'tgz'].includes(e)) return 'archive';
  if (['apk', 'xapk', 'apkm', 'exe', 'msi', 'deb', 'rpm', 'appimage', 'ipa'].includes(e)) return 'app';
  if (['pdf', 'epub', 'mobi', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv'].includes(e)) return 'document';
  if (e === 'torrent' || e === 'magnet') return 'torrent';
  return 'other';
}

function buildProbeFromResponse(finalUrl: string, response: Response) {
  const rawContentType = response.headers.get('content-type');
  const cleanType = rawContentType ? rawContentType.split(';')[0].trim().toLowerCase() : '';
  const isHtml =
    cleanType === 'text/html' ||
    cleanType === 'application/xhtml+xml' ||
    cleanType === 'application/vnd.wap.xhtml+xml';

  const acceptRanges = response.headers.get('accept-ranges') || '';
  const isResumable = response.status === 206 || acceptRanges.toLowerCase().includes('bytes');

  let totalBytes = -1;
  const contentRange = response.headers.get('content-range');
  if (contentRange) {
    const match = /bytes\s+\d+-\d+\/(\d+|\*)/i.exec(contentRange);
    if (match && match[1] !== '*') {
      totalBytes = Number(match[1]);
    }
  }
  if (totalBytes <= 0) {
    const cl = Number(response.headers.get('content-length') || '0');
    if (response.status === 200 && cl > 0) {
      totalBytes = cl;
    }
  }

  const contentDisp = response.headers.get('content-disposition');
  const hasAttachment = contentDisp?.toLowerCase().includes('attachment') ?? false;
  const dispName = parseContentDisposition(contentDisp);
  const urlName = extractFileNameFromUrl(finalUrl);
  const resolvedFileName =
    dispName || urlName || `download.${inferExtension(cleanType).toLowerCase()}`;
  const rawExt = resolvedFileName.includes('.')
    ? resolvedFileName.split('.').pop()!.toLowerCase()
    : '';
  const extDisplay =
    rawExt && rawExt.length <= 6 ? rawExt.toUpperCase() : inferExtension(cleanType);

  const isWebExt = WEB_PAGE_EXTENSIONS.has(rawExt);
  const isDlExt = DOWNLOADABLE_EXTENSIONS.has(rawExt);
  const isDlMime = isDownloadableMime(cleanType);

  let isDownloadable = false;
  let validationWarning: string | null = null;

  if (hasAttachment) {
    isDownloadable = true;
  } else if (isDlMime && !isHtml) {
    isDownloadable = true;
  } else if (isDlExt && !isHtml) {
    isDownloadable = true;
  } else if (isHtml || isWebExt) {
    isDownloadable = false;
    validationWarning = 'This link points to an HTML web page rather than a downloadable file.';
  } else if (
    cleanType.startsWith('text/') ||
    cleanType.includes('javascript') ||
    cleanType.includes('css')
  ) {
    isDownloadable = false;
    validationWarning = 'No downloadable binary or media file detected.';
  } else if (totalBytes > 0) {
    isDownloadable = true;
  } else {
    isDownloadable = false;
    validationWarning = 'No file detected at this URL.';
  }

  return {
    url: finalUrl,
    fileName: resolvedFileName,
    fileExtension: extDisplay,
    totalBytes: totalBytes > 0 ? totalBytes : 0,
    isResumable,
    contentType: cleanType,
    isDownloadable,
    validationWarning,
    isSuccess: true,
  };
}

function buildBrowserHubHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Rivora Download Hub & Adblock Test</title>
  <style>
    body { margin: 0; padding: 20px; background: #0E0E10; color: #EDEDEF; font-family: Inter, -apple-system, sans-serif; }
    .hero { background: #17171A; border: 1px solid #27272A; border-radius: 16px; padding: 18px; margin-bottom: 16px; }
    .tag { display: inline-block; font-family: monospace; font-size: 10px; letter-spacing: 0.08em; color: #FF7A29; background: rgba(243,103,18,0.16); border: 1px solid rgba(243,103,18,0.4); border-radius: 6px; padding: 3px 8px; }
    h1 { font-size: 20px; margin: 10px 0 6px; }
    p { font-size: 13px; color: #A0A0A7; margin: 0; line-height: 1.5; }
    .section { background: #17171A; border: 1px solid #27272A; border-radius: 16px; padding: 16px; margin-bottom: 14px; }
    .section-title { font-family: monospace; font-size: 11px; color: #85858D; letter-spacing: 0.08em; margin-bottom: 12px; }
    .link-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; background: #222225; border: 1px solid #27272A; border-radius: 12px; padding: 12px; margin-bottom: 8px; text-decoration: none; color: #EDEDEF; }
    .link-row:hover { border-color: #F36712; }
    .badge { font-family: monospace; font-size: 11px; font-weight: 700; color: #FF7A29; background: #17171A; border: 1px solid #343437; border-radius: 8px; padding: 6px 9px; }
    .meta { font-family: monospace; font-size: 11px; color: #85858D; margin-top: 2px; }
    .name { font-size: 13.5px; font-weight: 600; }
    .pill { font-size: 11.5px; font-weight: 600; color: #0A0A0B; background: #F36712; border-radius: 8px; padding: 6px 10px; }
    .ad-banner { background: #2A191B; border: 1px dashed #FF6B6E; border-radius: 12px; padding: 12px; margin-bottom: 12px; color: #FF9EA0; font-size: 12px; }
    .sponsored-content { background: #222225; border: 1px dashed #69696E; border-radius: 12px; padding: 12px; margin-bottom: 12px; color: #A0A0A7; font-size: 12px; }
  </style>
  <script src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"></script>
  <script src="https://securepubads.g.doubleclick.net/tag/js/gpt.js"></script>
  <script src="https://cdn.taboola.com/libtrc/impl.js"></script>
</head>
<body>
  <div class="hero">
    <span class="tag">ADM LINK SNIFFER + GHOSTERY ADBLOCKER</span>
    <h1>Rivora Web Hub</h1>
    <p>Tap any file below to trigger automatic ADM-style download interception, inspect the sniffed links drawer, or browse external sites through the Ghostery open-source adblocker.</p>
  </div>

  <!-- Ad elements below are automatically stripped when Ghostery Adblocker is ON -->
  <div class="ad-banner" id="google_ads_iframe_1">
    <strong>[Ad Banner — Blocked when Adblocker is ON]</strong> Sponsored Popunder Network (popads.net) — Fake "Fast Download" Button
  </div>
  <div class="sponsored-content">
    <strong>[Sponsored Widget — Blocked when Adblocker is ON]</strong> Outbrain / Taboola Native Ad Strip
  </div>
  <iframe src="https://googleads.g.doubleclick.net/pagead/ads?client=ca-pub-000" width="100%" height="60"></iframe>
  <img src="https://www.google-analytics.com/collect?v=1&tid=UA-000" width="1" height="1" alt="" />

  <div class="section">
    <div class="section-title">DIRECT MULTI-STREAM TEST PAYLOADS</div>
    <a class="link-row" href="/api/sample-file/rivora-suite-32mb.zip">
      <div style="display:flex;align-items:center;gap:10px;">
        <span class="badge">ZIP</span>
        <div>
          <div class="name">Rivora-Suite-v1.1.3.zip</div>
          <div class="meta">32.0 MB · Multi-stream Range Enabled</div>
        </div>
      </div>
      <span class="pill">Fetch</span>
    </a>
    <a class="link-row" href="/api/sample-file/linux-kernel-64mb.iso">
      <div style="display:flex;align-items:center;gap:10px;">
        <span class="badge">ISO</span>
        <div>
          <div class="name">Linux-Netboot-6.12.iso</div>
          <div class="meta">64.0 MB · Multi-stream Range Enabled</div>
        </div>
      </div>
      <span class="pill">Fetch</span>
    </a>
    <a class="link-row" href="/api/sample-file/studio-master-16mb.flac">
      <div style="display:flex;align-items:center;gap:10px;">
        <span class="badge">FLAC</span>
        <div>
          <div class="name">Studio-Master-24bit.flac</div>
          <div class="meta">16.0 MB · Lossless Audio Stream</div>
        </div>
      </div>
      <span class="pill">Fetch</span>
    </a>
    <a class="link-row" href="magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=Ubuntu-24.04-Desktop-amd64.iso">
      <div style="display:flex;align-items:center;gap:10px;">
        <span class="badge">TORRENT</span>
        <div>
          <div class="name">Ubuntu-24.04-Desktop-amd64.iso</div>
          <div class="meta">Magnet Swarm Link</div>
        </div>
      </div>
      <span class="pill">Fetch</span>
    </a>
  </div>

  <div class="section">
    <div class="section-title">OPEN-SOURCE DIRECTORIES (BROWSE REAL WEB)</div>
    <a class="link-row" href="https://releases.ubuntu.com/24.04/">
      <div>
        <div class="name">Ubuntu 24.04 LTS Releases</div>
        <div class="meta">releases.ubuntu.com · Direct .iso & .torrent links</div>
      </div>
      <span class="badge">OPEN ›</span>
    </a>
    <a class="link-row" href="https://f-droid.org/en/packages/">
      <div>
        <div class="name">F-Droid Open-Source Android APKs</div>
        <div class="meta">f-droid.org · Direct .apk downloads</div>
      </div>
      <span class="badge">OPEN ›</span>
    </a>
    <a class="link-row" href="https://archive.org/details/opensource_movies">
      <div>
        <div class="name">Internet Archive — Open Source Media</div>
        <div class="meta">archive.org · Public domain .mp4 & .mp3 files</div>
      </div>
      <span class="badge">OPEN ›</span>
    </a>
  </div>
</body>
</html>`;
}

function sanitizeAndFilterHtml(
  rawHtml: string,
  baseUrl: string,
  adblockEnabled: boolean
) {
  const $ = cheerio.load(rawHtml);
  const blockedItems: Array<{ url: string; resourceType: string; rule: string }> = [];
  let cosmeticBlockedCount = 0;

  const resolveAbs = (raw: string | undefined): string | null => {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) return null;
    if (/^(javascript|vbscript|data:text\/html):/i.test(trimmed)) return null;
    if (trimmed.startsWith('magnet:')) return trimmed;
    try {
      return new URL(trimmed, baseUrl).toString();
    } catch {
      return null;
    }
  };

  // 1. Check subresources against Ghostery @ghostery/adblocker before stripping scripts
  if (adblockEnabled) {
    const checkSelector = (
      selector: string,
      attr: string,
      resType: BlockCheckResourceType
    ) => {
      $(selector).each((_, el) => {
        const val = $(el).attr(attr);
        const abs = resolveAbs(val);
        if (!abs || abs.startsWith('magnet:')) return;
        const verdict = matchAdblockNetworkRule(abs, baseUrl, resType);
        if (verdict.blocked) {
          blockedItems.push({ url: abs, resourceType: resType, rule: verdict.rule });
          $(el).remove();
        }
      });
    };

    checkSelector('script[src]', 'src', 'script');
    checkSelector('iframe[src]', 'src', 'sub_frame');
    checkSelector('img[src]', 'src', 'image');
    checkSelector('link[href]', 'href', 'stylesheet');
    checkSelector('video[src]', 'src', 'media');
    checkSelector('audio[src]', 'src', 'media');
    checkSelector('source[src]', 'src', 'media');

    // Remove obvious cosmetic ad containers and count them
    const cosmeticSelectors = [
      '.adsbygoogle',
      'ins.adsbygoogle',
      '.ad-banner',
      '.ad-container',
      '.ad-slot',
      '.ad-wrapper',
      '.advertisement',
      '.sponsored-content',
      '.sponsored-link',
      '.taboola-container',
      '.outbrain-widget',
      '[id^="google_ads_"]',
      '[id^="div-gpt-ad"]',
      '[data-ad-slot]',
      '[data-ad-unit]',
    ];
    for (const sel of cosmeticSelectors) {
      const matched = $(sel);
      if (matched.length > 0) {
        cosmeticBlockedCount += matched.length;
        matched.each((_, el) => {
          const idOrClass = $(el).attr('id') || $(el).attr('class') || sel;
          blockedItems.push({
            url: `cosmetic://${idOrClass}`,
            resourceType: 'cosmetic',
            rule: `##${sel}`,
          });
        });
        matched.remove();
      }
    }
  }

  // 2. ADM-Style Link & Media Sniffer (scan before modifying anchors)
  const sniffedMap = new Map<
    string,
    {
      url: string;
      label: string;
      extension: string;
      category: 'video' | 'audio' | 'archive' | 'app' | 'document' | 'torrent' | 'other';
    }
  >();

  const registerSniffed = (absUrl: string, labelHint: string, forcedExt?: string) => {
    if (sniffedMap.has(absUrl)) return;
    if (absUrl.startsWith('magnet:')) {
      const name = extractMagnetDisplayName(absUrl);
      sniffedMap.set(absUrl, {
        url: absUrl,
        label: name,
        extension: 'TORRENT',
        category: 'torrent',
      });
      return;
    }
    try {
      const u = new URL(absUrl);
      const lastSeg = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
      const rawExt = lastSeg.includes('.') ? lastSeg.split('.').pop()!.toLowerCase() : '';
      const ext = forcedExt || (rawExt ? rawExt.toUpperCase() : '');
      if (ext && (BROWSER_SNIFF_EXTENSIONS.has(ext.toLowerCase()) || forcedExt)) {
        sniffedMap.set(absUrl, {
          url: absUrl,
          label: labelHint.trim() || lastSeg || absUrl,
          extension: ext.slice(0, 7),
          category: categorizeExtension(ext),
        });
      }
    } catch {
      // ignore invalid URLs
    }
  };

  $('a[href]').each((_, el) => {
    const abs = resolveAbs($(el).attr('href'));
    if (!abs) {
      $(el).removeAttr('href');
      return;
    }
    $(el).attr('href', abs);
    const hasDlAttr = $(el).attr('download') !== undefined;
    const textLabel = $(el).text().replace(/\s+/g, ' ').trim();
    if (abs.startsWith('magnet:')) {
      registerSniffed(abs, textLabel);
    } else if (hasDlAttr) {
      const urlName = extractFileNameFromUrl(abs) || 'download';
      const ext = urlName.includes('.') ? urlName.split('.').pop()!.toUpperCase() : 'FILE';
      registerSniffed(abs, textLabel || urlName, ext);
    } else {
      registerSniffed(abs, textLabel);
    }
  });

  $('video[src], video source[src]').each((_, el) => {
    const abs = resolveAbs($(el).attr('src'));
    if (abs) {
      $(el).attr('src', abs);
      registerSniffed(abs, 'Video Stream', 'MP4');
    }
  });

  $('audio[src], audio source[src]').each((_, el) => {
    const abs = resolveAbs($(el).attr('src'));
    if (abs) {
      $(el).attr('src', abs);
      registerSniffed(abs, 'Audio Stream', 'MP3');
    }
  });

  // 3. Rewrite relative asset URLs & strip all executable/dangerous elements (XSS isolation)
  $('img[src]').each((_, el) => {
    const abs = resolveAbs($(el).attr('src'));
    if (abs) $(el).attr('src', abs);
    else $(el).remove();
  });

  $('link[href]').each((_, el) => {
    const rel = ($(el).attr('rel') || '').toLowerCase();
    if (rel === 'preload' || rel === 'prefetch' || rel === 'modulepreload') {
      $(el).remove();
      return;
    }
    const abs = resolveAbs($(el).attr('href'));
    if (abs) $(el).attr('href', abs);
    else $(el).remove();
  });

  $('form[action]').each((_, el) => {
    const abs = resolveAbs($(el).attr('action'));
    if (abs) $(el).attr('action', abs);
    else $(el).removeAttr('action');
  });

  // Strip scripts, embeds, objects, base, and meta-refresh
  $('script, object, embed, applet, base, meta[http-equiv="refresh"], meta[http-equiv="Content-Security-Policy"]').remove();

  // Remove inline event handlers (on*) and unsafe href/src schemes across all elements
  $('*').each((_, el) => {
    const attribs = (el as unknown as { attribs?: Record<string, string> }).attribs;
    if (!attribs) return;
    for (const attrName of Object.keys(attribs)) {
      const lower = attrName.toLowerCase();
      if (lower.startsWith('on')) {
        $(el).removeAttr(attrName);
      } else if (
        (lower === 'href' || lower === 'src' || lower === 'action') &&
        /^\s*(javascript|vbscript|data:text\/html):/i.test(attribs[attrName])
      ) {
        $(el).removeAttr(attrName);
      }
    }
  });

  // Inject Ghostery cosmetic styles if adblocker is enabled
  let cosmeticCss = '';
  if (adblockEnabled) {
    const classes: string[] = [];
    const ids: string[] = [];
    $('[class]').each((_, el) => {
      const cls = ($(el).attr('class') || '').split(/\s+/).filter(Boolean);
      for (const c of cls) {
        if (classes.length < 400) classes.push(c);
      }
    });
    $('[id]').each((_, el) => {
      const id = $(el).attr('id');
      if (id && ids.length < 200) ids.push(id);
    });
    const res = getCosmeticStylesForPage(baseUrl, classes, ids);
    cosmeticCss = res.styles;
    cosmeticBlockedCount += res.ruleCount;
  }

  // Ensure <head> exists and inject strict CSP + responsive layout styles
  if ($('head').length === 0) {
    $('html').prepend('<head></head>');
  }

  $('head').prepend(
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' https: http: data:; style-src 'self' 'unsafe-inline' https: http:; font-src 'self' https: http: data:; media-src 'self' https: http:; script-src 'none'; object-src 'none';" />`
  );

  $('head').append(`<style>
    html, body { max-width: 100vw; overflow-x: hidden; word-wrap: break-word; }
    img, video, iframe { max-width: 100%; height: auto; }
    ${cosmeticCss}
  </style>`);

  const title = $('title').first().text().trim() || new URL(baseUrl).hostname;
  const { engineLabel } = getAdblockerStatus();

  return {
    type: 'page' as const,
    finalUrl: baseUrl,
    title,
    html: $.html(),
    sniffedLinks: Array.from(sniffedMap.values()),
    blockedItems,
    blockedCount: blockedItems.length,
    cosmeticBlockedCount,
    adblockEnabled,
    engineLabel,
  };
}

async function startServer() {
  // Warm up Ghostery full EasyList + EasyPrivacy engine asynchronously
  void warmupFullAdblockerEngine();

  const app = express();
  app.use(express.json());

  app.get('/api/adblock-status', (_req, res) => {
    res.json(getAdblockerStatus());
  });

  // Built-in deterministic range-capable sample payloads
  app.get('/api/sample-file/:slug', (req, res) => {
    const slug = req.params.slug.toLowerCase();
    const entry = SAMPLE_FILES[slug];
    if (!entry) {
      res.status(404).json({ error: 'Sample file not found' });
      return;
    }

    const total = entry.sizeBytes;
    const rangeHeader = req.headers.range;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', entry.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${entry.fileName}"`);

    let start = 0;
    let end = total - 1;
    let status = 200;

    if (rangeHeader) {
      const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
      if (match) {
        start = Number(match[1]);
        end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        if (start >= total || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        status = 206;
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      }
    }

    const chunkLen = end - start + 1;
    res.status(status);
    res.setHeader('Content-Length', String(chunkLen));

    const sliceSize = 65536;
    const pattern = Buffer.alloc(sliceSize, 0x52);
    let remaining = chunkLen;

    const writeNext = () => {
      while (remaining > 0) {
        const toSend = Math.min(remaining, sliceSize);
        const buf = toSend === sliceSize ? pattern : pattern.subarray(0, toSend);
        remaining -= toSend;
        if (!res.write(buf)) {
          res.once('drain', writeNext);
          return;
        }
      }
      res.end();
    };

    writeNext();
  });

  // In-App Browser + Ghostery Adblocker + ADM Link Sniffer
  app.get('/api/browse', async (req, res) => {
    const rawQuery = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const adblockEnabled = req.query.adblock !== '0';

    if (!rawQuery || rawQuery === 'rivora://hub' || rawQuery === '/api/browser-hub') {
      const origin = `${req.protocol}://${req.get('host') || `127.0.0.1:${PORT}`}`;
      const result = sanitizeAndFilterHtml(buildBrowserHubHtml(), `${origin}/api/browser-hub`, adblockEnabled);
      res.json({ ...result, finalUrl: 'rivora://hub' });
      return;
    }

    // Handle local sample links directly as ADM Download Intercept
    if (rawQuery.startsWith('/api/sample-file/')) {
      const slug = rawQuery.replace('/api/sample-file/', '').toLowerCase();
      const entry = SAMPLE_FILES[slug];
      if (entry) {
        res.json({
          type: 'download',
          probe: {
            url: rawQuery,
            fileName: entry.fileName,
            fileExtension: entry.extension,
            totalBytes: entry.sizeBytes,
            isResumable: true,
            contentType: entry.contentType,
            isDownloadable: true,
            isSuccess: true,
          },
        });
        return;
      }
    }

    // Handle magnet links directly as ADM Download Intercept
    if (rawQuery.toLowerCase().startsWith('magnet:')) {
      const name = extractMagnetDisplayName(rawQuery);
      const ext = name.includes('.') ? name.split('.').pop()!.toUpperCase() : 'TORRENT';
      res.json({
        type: 'download',
        probe: {
          url: rawQuery,
          fileName: name,
          fileExtension: ext.slice(0, 7),
          totalBytes: 148 * 1024 * 1024,
          isResumable: true,
          contentType: 'application/x-bittorrent',
          isDownloadable: true,
          isSuccess: true,
        },
      });
      return;
    }

    // Normalize input: search query vs domain vs full URL
    let targetUrl = rawQuery;
    if (!/^https?:\/\//i.test(targetUrl)) {
      if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(targetUrl) && !targetUrl.includes(' ')) {
        targetUrl = `https://${targetUrl}`;
      } else {
        targetUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(targetUrl)}`;
      }
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);

      const { response, finalUrl } = await safeExternalFetch(targetUrl, {
        method: 'GET',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: controller.signal,
      });

      clearTimeout(timeout);

      const rawContentType = response.headers.get('content-type') || '';
      const cleanType = rawContentType.split(';')[0].trim().toLowerCase();
      const contentDisp = response.headers.get('content-disposition') || '';
      const isHtml =
        cleanType === 'text/html' ||
        cleanType === 'application/xhtml+xml' ||
        cleanType === '';

      // If the URL points to a downloadable file rather than an HTML webpage, intercept like ADM!
      if (contentDisp.toLowerCase().includes('attachment') || !isHtml) {
        try {
          await response.body?.cancel();
        } catch {
          // ignore
        }
        const probe = buildProbeFromResponse(finalUrl, response);
        if (probe.isDownloadable) {
          res.json({ type: 'download', probe });
          return;
        }
      }

      // Stream-read HTML payload up to 4 MB cap to avoid unbounded buffering
      const maxBytes = 4 * 1024 * 1024;
      const reader = response.body?.getReader();
      let cappedHtml = '';
      if (reader) {
        const chunks: Uint8Array[] = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            const remaining = maxBytes - total;
            if (remaining <= 0) {
              await reader.cancel().catch(() => {});
              break;
            }
            const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
            chunks.push(slice);
            total += slice.byteLength;
            if (total >= maxBytes) {
              await reader.cancel().catch(() => {});
              break;
            }
          }
        }
        cappedHtml = Buffer.concat(chunks).toString('utf8');
      } else {
        const rawText = await response.text();
        cappedHtml = rawText.length > maxBytes ? rawText.slice(0, maxBytes) : rawText;
      }

      const filtered = sanitizeAndFilterHtml(cappedHtml, finalUrl, adblockEnabled);
      res.json(filtered);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message.includes('aborted')
            ? 'Request timed out while loading page'
            : err.message
          : 'Failed to load page';
      res.status(400).json({ error: message });
    }
  });

  // Real URL Prober ported from UrlProber.kt
  app.post('/api/probe', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ isSuccess: false, isDownloadable: false, errorMessage: 'Empty URL' });
      return;
    }

    const effectiveUrl = /^[a-fA-F0-9]{40}$/.test(rawUrl)
      ? `magnet:?xt=urn:btih:${rawUrl}`
      : rawUrl;

    if (effectiveUrl.startsWith('/api/sample-file/')) {
      const slug = effectiveUrl.replace('/api/sample-file/', '').toLowerCase();
      const entry = SAMPLE_FILES[slug];
      if (!entry) {
        res.json({
          url: effectiveUrl,
          fileName: 'Unknown',
          fileExtension: 'BIN',
          totalBytes: 0,
          isResumable: false,
          isDownloadable: false,
          isSuccess: false,
          errorMessage: 'Sample payload not found',
        });
        return;
      }
      res.json({
        url: effectiveUrl,
        fileName: entry.fileName,
        fileExtension: entry.extension,
        totalBytes: entry.sizeBytes,
        isResumable: true,
        contentType: entry.contentType,
        isDownloadable: true,
        isSuccess: true,
      });
      return;
    }

    if (effectiveUrl.toLowerCase().startsWith('magnet:')) {
      const name = extractMagnetDisplayName(effectiveUrl);
      const ext = name.includes('.') ? name.split('.').pop()!.toUpperCase() : 'TORRENT';
      res.json({
        url: effectiveUrl,
        fileName: name,
        fileExtension: ext.slice(0, 7),
        totalBytes: 148 * 1024 * 1024,
        isResumable: true,
        contentType: 'application/x-bittorrent',
        isDownloadable: true,
        isSuccess: true,
      });
      return;
    }

    try {
      await assertSafeExternalUrl(effectiveUrl);
    } catch (err) {
      res.json({
        url: effectiveUrl,
        fileName: extractFileNameFromUrl(effectiveUrl) || 'Unknown',
        fileExtension: 'FILE',
        totalBytes: 0,
        isResumable: false,
        isDownloadable: false,
        isSuccess: false,
        errorMessage: err instanceof Error ? err.message : 'Invalid or disallowed URL',
      });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9000);

      let { response, finalUrl } = await safeExternalFetch(effectiveUrl, {
        method: 'GET',
        headers: {
          Range: 'bytes=0-1023',
          'User-Agent': 'Rivora/1.1.3 (Multi-Stream Engine)',
          Accept: '*/*',
        },
        signal: controller.signal,
      });

      if (!response.ok && response.status !== 206) {
        try {
          await response.body?.cancel();
        } catch {
          // ignore
        }
        const headAttempt = await safeExternalFetch(effectiveUrl, {
          method: 'HEAD',
          headers: {
            'User-Agent': 'Rivora/1.1.3 (Multi-Stream Engine)',
            Accept: '*/*',
          },
          signal: controller.signal,
        });
        response = headAttempt.response;
        finalUrl = headAttempt.finalUrl;
      }
      clearTimeout(timeout);

      try {
        await response.body?.cancel();
      } catch {
        // ignore cancel errors
      }

      if (!response.ok && response.status !== 206) {
        res.json({
          url: finalUrl,
          fileName: extractFileNameFromUrl(effectiveUrl) || 'Unknown',
          fileExtension: 'FILE',
          totalBytes: 0,
          isResumable: false,
          isDownloadable: false,
          isSuccess: false,
          errorMessage: `Server returned HTTP ${response.status}`,
        });
        return;
      }

      res.json(buildProbeFromResponse(finalUrl, response));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to connect to server';
      res.json({
        url: effectiveUrl,
        fileName: extractFileNameFromUrl(effectiveUrl) || 'Unknown',
        fileExtension: 'FILE',
        totalBytes: 0,
        isResumable: false,
        isDownloadable: false,
        isSuccess: false,
        errorMessage: msg.includes('aborted') ? 'Connection timed out' : msg,
      });
    }
  });

  // Real byte-range CORS proxy for multi-stream chunk workers
  app.get('/api/proxy-download', async (req, res) => {
    const targetUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!targetUrl) {
      res.status(400).json({ error: 'Missing url parameter' });
      return;
    }

    try {
      await assertSafeExternalUrl(targetUrl);
    } catch (err) {
      res.status(403).json({
        error: err instanceof Error ? err.message : 'Disallowed target URL',
      });
      return;
    }

    try {
      const headers: Record<string, string> = {
        'User-Agent': 'Rivora/1.1.3 (Multi-Stream Engine)',
        Accept: '*/*',
      };
      if (typeof req.headers.range === 'string') {
        headers['Range'] = req.headers.range;
      }

      const { response: upstream } = await safeExternalFetch(targetUrl, {
        method: 'GET',
        headers,
      });

      res.status(upstream.status);
      for (const h of [
        'content-type',
        'content-length',
        'content-range',
        'accept-ranges',
        'content-disposition',
      ]) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }

      if (!upstream.body) {
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      req.on('close', () => {
        reader.cancel().catch(() => {});
      });

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          res.write(Buffer.from(value));
        }
      }
      res.end();
    } catch (err) {
      if (!res.headersSent) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Upstream fetch failed',
        });
      } else {
        res.end();
      }
    }
  });

  // Mount Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Rivora server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Rivora server:', err);
  process.exit(1);
});
