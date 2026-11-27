package com.rivora.backend

import android.net.Uri
import android.webkit.WebResourceResponse
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.ByteArrayInputStream
import java.util.concurrent.TimeUnit

data class BlockedRequestLog(
  val url: String,
  val host: String,
  val rule: String,
  val timestampMs: Long = System.currentTimeMillis()
)

/**
 * Open-source EasyList / EasyPrivacy / Peter Lowe host & URL filter engine for Rivora WebView.
 * Runs synchronously from a built-in baseline list and optionally refreshes Peter Lowe's
 * open-source adserver list on-device.
 */
object AdblockEngine {

  private val client = OkHttpClient.Builder()
    .connectTimeout(8, TimeUnit.SECONDS)
    .readTimeout(8, TimeUnit.SECONDS)
    .build()

  private val blockedDomains = HashSet<String>(
    listOf(
      // Ad Exchanges & Networks (EasyList)
      "doubleclick.net",
      "googlesyndication.com",
      "googleadservices.com",
      "googletagservices.com",
      "googletagmanager.com",
      "google-analytics.com",
      "adservice.google.com",
      "pagead2.googlesyndication.com",
      "tpc.googlesyndication.com",
      "adnxs.com",
      "adsrvr.org",
      "amazon-adsystem.com",
      "taboola.com",
      "outbrain.com",
      "criteo.com",
      "criteo.net",
      "pubmatic.com",
      "rubiconproject.com",
      "openx.net",
      "casalemedia.com",
      "advertising.com",
      "adform.net",
      "smartadserver.com",
      "media.net",
      "bidswitch.net",
      "sharethrough.com",
      "teads.tv",
      "33across.com",
      "indexww.com",
      "sovrn.com",
      "yieldmo.com",
      "triplelift.com",
      "revcontent.com",
      "mgid.com",
      "zedo.com",
      // Popunder & File-Host Ad Networks
      "popads.net",
      "popcash.net",
      "propellerads.com",
      "propu.sh",
      "exoclick.com",
      "adsterra.com",
      "adcash.com",
      "hilltopads.net",
      "clickadu.com",
      "trafficjunky.net",
      "juicyads.com",
      "onclickalgo.com",
      "monetag.com",
      "richpush.co",
      "pushnami.com",
      // Trackers & Telemetry (EasyPrivacy)
      "scorecardresearch.com",
      "quantserve.com",
      "hotjar.com",
      "mixpanel.com",
      "segment.io",
      "segment.com",
      "amplitude.com",
      "fullstory.com",
      "mouseflow.com",
      "crazyegg.com",
      "clarity.ms",
      "connect.facebook.net",
      "pixel.facebook.com",
      "analytics.tiktok.com",
      "ads-twitter.com",
      "analytics.twitter.com",
      "bat.bing.com",
      "omtrdc.net",
      "demdex.net",
      "krxd.net",
      "bluekai.com",
      "rlcdn.com",
      "tapad.com",
      "sentry.io",
      "bugsnag.com",
      "newrelic.com",
      "nr-data.net"
    )
  )

  private val blockedPathKeywords = listOf(
    "/pagead/",
    "/adserver/",
    "/ads/banner",
    "/banners/ads/",
    "popunder",
    "adsbygoogle"
  )

  private val _isEnabled = MutableStateFlow(true)
  val isEnabled: StateFlow<Boolean> = _isEnabled.asStateFlow()

  private val _listCount = MutableStateFlow(blockedDomains.size)
  val listCount: StateFlow<Int> = _listCount.asStateFlow()

  @Volatile
  private var remoteSynced = false

  fun setEnabled(enabled: Boolean) {
    _isEnabled.value = enabled
  }

  /**
   * Downloads Peter Lowe's open-source hosts list in the background to expand blocking coverage.
   */
  suspend fun syncOpenSourceList() = withContext(Dispatchers.IO) {
    if (remoteSynced) return@withContext
    remoteSynced = true
    try {
      val req = Request.Builder()
        .url("https://pgl.yoyo.org/adservers/serverlist.php?hostformat=nohtml&showintro=0&mimetype=plaintext")
        .build()
      client.newCall(req).execute().use { resp ->
        if (!resp.isSuccessful) return@withContext
        val body = resp.body?.string() ?: return@withContext
        val additions = ArrayList<String>(2500)
        body.lineSequence().forEach { raw ->
          val line = raw.trim().lowercase()
          if (line.isNotEmpty() && !line.startsWith("#") && line.contains(".")) {
            additions.add(line)
          }
        }
        if (additions.isNotEmpty()) {
          synchronized(blockedDomains) {
            blockedDomains.addAll(additions)
            _listCount.value = blockedDomains.size
          }
        }
      }
    } catch (_: Exception) {
      // Keep built-in baseline list seamlessly if offline
    }
  }

  fun matchBlockedRule(url: String): String? {
    if (!_isEnabled.value) return null
    val uri = try {
      Uri.parse(url)
    } catch (_: Exception) {
      return null
    }
    val host = uri.host?.lowercase()?.removePrefix("www.") ?: return null

    synchronized(blockedDomains) {
      var candidate = host
      while (true) {
        if (blockedDomains.contains(candidate)) {
          return "||$candidate^"
        }
        val dot = candidate.indexOf('.')
        if (dot <= 0) break
        candidate = candidate.substring(dot + 1)
      }
    }

    val lowerUrl = url.lowercase()
    for (kw in blockedPathKeywords) {
      if (lowerUrl.contains(kw)) {
        return "*$kw*"
      }
    }
    return null
  }

  fun emptyBlockedResponse(): WebResourceResponse {
    return WebResourceResponse(
      "text/plain",
      "utf-8",
      200,
      "Blocked by Rivora Adblocker",
      mapOf("Cache-Control" to "no-store"),
      ByteArrayInputStream(ByteArray(0))
    )
  }

  fun getCosmeticHideCss(): String {
    return """
      .adsbygoogle, ins.adsbygoogle, .ad-banner, .ad-container, .ad-slot,
      .ad-wrapper, .advertisement, .sponsored-content, .sponsored-link,
      .taboola-container, .outbrain-widget, [id^='google_ads_'],
      [id^='div-gpt-ad'], [data-ad-slot], [data-ad-unit] {
        display: none !important;
        visibility: hidden !important;
        height: 0 !important;
        min-height: 0 !important;
      }
    """.trimIndent()
  }
}
