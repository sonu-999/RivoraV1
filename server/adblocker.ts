import { FiltersEngine, Request } from '@ghostery/adblocker';

/**
 * Curated baseline open-source EasyList + EasyPrivacy + Peter Lowe filter rules
 * so the Ghostery @ghostery/adblocker engine works instantaneously offline/cold-start,
 * and upgrades seamlessly to Ghostery's full prebuilt EasyList+EasyPrivacy lists when online.
 */
const BASELINE_OPENSOURCE_FILTERS = `
! Title: Rivora Baseline Open-Source Adblock Rules (EasyList / EasyPrivacy / Peter Lowe subset)
! License: MPL-2.0 / GPL-3.0 compatible filter syntax

! Major Ad Networks & Exchanges
||doubleclick.net^
||googlesyndication.com^
||googleadservices.com^
||googletagservices.com^
||googletagmanager.com^
||google-analytics.com^
||adservice.google.com^
||pagead2.googlesyndication.com^
||tpc.googlesyndication.com^
||adnxs.com^
||adsrvr.org^
||amazon-adsystem.com^
||taboola.com^
||outbrain.com^
||criteo.com^
||criteo.net^
||pubmatic.com^
||rubiconproject.com^
||openx.net^
||casalemedia.com^
||advertising.com^
||adform.net^
||smartadserver.com^
||media.net^
||bidswitch.net^
||sharethrough.com^
||teads.tv^
||33across.com^
||indexww.com^
||lijit.com^
||sovrn.com^
||yieldmo.com^
||triplelift.com^
||revcontent.com^
||mgid.com^
||zedo.com^

! Popunder & Aggressive Download-Site Ad Networks (common on file hosts)
||popads.net^
||popcash.net^
||propellerads.com^
||propu.sh^
||exoclick.com^
||adsterra.com^
||adcash.com^
||hilltopads.net^
||clickadu.com^
||trafficjunky.net^
||juicyads.com^
||onclickalgo.com^
||monetag.com^
||richpush.co^
||pushnami.com^

! Trackers, Telemetry & Fingerprinting (EasyPrivacy)
||scorecardresearch.com^
||quantserve.com^
||hotjar.com^
||mixpanel.com^
||segment.io^
||segment.com^
||amplitude.com^
||fullstory.com^
||mouseflow.com^
||crazyegg.com^
||clarity.ms^
||connect.facebook.net^
||pixel.facebook.com^
||analytics.tiktok.com^
||ads-twitter.com^
||analytics.twitter.com^
||bat.bing.com^
||omtrdc.net^
||demdex.net^
||krxd.net^
||bluekai.com^
||rlcdn.com^
||tapad.com^
||branch.io^
||app.link^
||sentry.io^
||bugsnag.com^
||newrelic.com^
||nr-data.net^

! Common Ad Path Patterns
/ads/*$script,subdocument,image
/adserver/*
/pagead/*
/banners/ads/*
/sponsored/*$script,subdocument
*popunder*$script
*ad_banner*$image,subdocument

! Cosmetic Element Hiding (EasyList)
##.adsbygoogle
##.ad-banner
##.ad-container
##.ad-slot
##.ad-wrapper
##.advertisement
##.sponsored-content
##.sponsored-link
##.taboola-container
##.outbrain-widget
##[id^="google_ads_"]
##[id^="div-gpt-ad"]
##[data-ad-slot]
##[data-ad-unit]
##ins.adsbygoogle
`;

let engine: FiltersEngine = FiltersEngine.parse(BASELINE_OPENSOURCE_FILTERS);
let engineLabel = 'Ghostery Adblocker (EasyList + EasyPrivacy Baseline)';
let upgradeAttempted = false;

export function getAdblockerEngine(): FiltersEngine {
  return engine;
}

export function getAdblockerStatus() {
  return {
    engineLabel,
    library: '@ghostery/adblocker (MPL-2.0)',
    lists: ['EasyList', 'EasyPrivacy', 'Peter Lowe Ad & Tracking List'],
  };
}

/**
 * Background upgrade to Ghostery's full prebuilt Ads & Tracking filter lists.
 * Fails gracefully to the curated synchronous baseline if offline or blocked.
 */
export async function warmupFullAdblockerEngine(): Promise<void> {
  if (upgradeAttempted) return;
  upgradeAttempted = true;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const full = await FiltersEngine.fromPrebuiltAdsAndTracking((url: string) =>
      fetch(url, { signal: controller.signal })
    );
    clearTimeout(timer);
    engine = full;
    engineLabel = 'Ghostery Adblocker (Full EasyList + EasyPrivacy)';
    console.log('[Rivora Adblocker] Upgraded to full EasyList + EasyPrivacy engine');
  } catch {
    // Keep baseline engine seamlessly
  }
}

export type BlockCheckResourceType =
  | 'script'
  | 'image'
  | 'sub_frame'
  | 'stylesheet'
  | 'media'
  | 'other';

export function matchAdblockNetworkRule(
  targetUrl: string,
  sourceUrl: string,
  type: BlockCheckResourceType
): { blocked: boolean; rule: string } {
  try {
    const req = Request.fromRawDetails({
      url: targetUrl,
      sourceUrl,
      type,
    });
    const result = engine.match(req);
    if (result.match || result.redirect) {
      return {
        blocked: true,
        rule: result.filter?.toString() || 'EasyList/EasyPrivacy rule',
      };
    }
    return { blocked: false, rule: '' };
  } catch {
    return { blocked: false, rule: '' };
  }
}

export function getCosmeticStylesForPage(
  pageUrl: string,
  classes: string[],
  ids: string[]
): { styles: string; ruleCount: number } {
  try {
    const parsed = new URL(pageUrl);
    const hostname = parsed.hostname;
    const parts = hostname.split('.');
    const domain = parts.length >= 2 ? parts.slice(-2).join('.') : hostname;

    const cosmetics = engine.getCosmeticsFilters({
      url: pageUrl,
      hostname,
      domain,
      classes: classes.slice(0, 400),
      ids: ids.slice(0, 200),
      getBaseRules: true,
      getInjectionRules: false,
      getExtendedRules: false,
      getRulesFromDOM: true,
      getRulesFromHostname: true,
    });

    const styles = cosmetics.styles || '';
    const ruleCount = styles ? styles.split(',').length : 0;
    return { styles, ruleCount };
  } catch {
    return { styles: '', ruleCount: 0 };
  }
}
