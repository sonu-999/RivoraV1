package com.rivora.ui.screens

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.net.Uri
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.rivora.backend.AdblockEngine
import com.rivora.backend.BlockedRequestLog
import com.rivora.backend.ProbeResult
import com.rivora.backend.UrlProber
import com.rivora.theme.RivoraColor
import com.rivora.theme.RivoraType
import com.rivora.ui.components.FileTile
import com.rivora.ui.components.NetworkDot
import com.rivora.ui.components.RivoraButton
import com.rivora.ui.components.RivoraButtonVariant
import com.rivora.ui.components.RivoraCard
import com.rivora.ui.components.RivoraInsetBox
import com.rivora.ui.components.RivoraSwitch
import com.rivora.util.ByteFormatter
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener

data class SniffedBrowserLink(
  val url: String,
  val label: String,
  val extension: String
)

private val DIRECT_DOWNLOAD_EXTENSIONS = setOf(
  "mp4", "mkv", "avi", "mov", "webm", "m4v", "ts",
  "mp3", "flac", "wav", "aac", "ogg", "m4a",
  "zip", "rar", "7z", "tar", "gz", "xz", "iso", "img", "dmg",
  "apk", "xapk", "apkm", "exe", "msi", "deb", "rpm",
  "pdf", "epub", "mobi", "torrent"
)

private const val DEFAULT_HOME_URL = "https://releases.ubuntu.com/24.04/"

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun BrowserScreen(
  isWifiConnected: Boolean,
  isCellularConnected: Boolean,
  onNavigateToQueue: () -> Unit,
  onStartDownload: (url: String, fileName: String, totalBytes: Long, isResumable: Boolean, customTreeUri: Uri?, displayPath: String) -> Unit,
  modifier: Modifier = Modifier
) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()

  val adblockEnabled by AdblockEngine.isEnabled.collectAsStateWithLifecycle()
  val filterListSize by AdblockEngine.listCount.collectAsStateWithLifecycle()

  var addressInput by remember { mutableStateOf(DEFAULT_HOME_URL) }
  var loadProgress by remember { mutableIntStateOf(0) }
  var isLoading by remember { mutableStateOf(false) }
  var canGoBack by remember { mutableStateOf(false) }
  var canGoForward by remember { mutableStateOf(false) }

  val sniffedLinks = remember { mutableStateListOf<SniffedBrowserLink>() }
  val blockedLogs = remember { mutableStateListOf<BlockedRequestLog>() }

  var showSnifferSheet by remember { mutableStateOf(false) }
  var showAdblockSheet by remember { mutableStateOf(false) }
  var interceptedProbe by remember { mutableStateOf<ProbeResult?>(null) }
  var webViewRef by remember { mutableStateOf<WebView?>(null) }

  LaunchedEffect(Unit) {
    AdblockEngine.syncOpenSourceList()
  }

  fun addSniffedUrl(rawUrl: String, hint: String? = null) {
    if (rawUrl.isBlank()) return
    if (sniffedLinks.any { it.url == rawUrl }) return
    if (rawUrl.startsWith("magnet:", ignoreCase = true)) {
      sniffedLinks.add(
        SniffedBrowserLink(
          url = rawUrl,
          label = hint?.ifBlank { null } ?: "Magnet Swarm Link",
          extension = "TORRENT"
        )
      )
      return
    }
    val path = Uri.parse(rawUrl).lastPathSegment ?: ""
    val ext = path.substringAfterLast('.', "").lowercase()
    if (DIRECT_DOWNLOAD_EXTENSIONS.contains(ext)) {
      sniffedLinks.add(
        SniffedBrowserLink(
          url = rawUrl,
          label = hint?.ifBlank { null } ?: path.ifBlank { rawUrl },
          extension = ext.uppercase()
        )
      )
    }
  }

  fun probeAndPrompt(url: String) {
    scope.launch {
      val result = UrlProber.probe(url, context)
      if (result.isSuccess && result.isDownloadable) {
        interceptedProbe = result
      }
    }
  }

  fun navigateInput(raw: String) {
    val trimmed = raw.trim()
    if (trimmed.isBlank()) return
    val target = when {
      trimmed.startsWith("http://", true) || trimmed.startsWith("https://", true) -> trimmed
      trimmed.contains(".") && !trimmed.contains(" ") -> "https://$trimmed"
      else -> "https://duckduckgo.com/?q=${Uri.encode(trimmed)}"
    }
    addressInput = target
    webViewRef?.loadUrl(target)
  }

  Box(
    modifier = modifier
      .fillMaxSize()
      .background(RivoraColor.App)
  ) {
    Column(modifier = Modifier.fillMaxSize()) {
      // 1. Top Toolbar: Queue Back + Omnibar + Adblock Shield Pill
      Column(
        modifier = Modifier
          .fillMaxWidth()
          .background(RivoraColor.ListGroupBar)
          .border(1.dp, RivoraColor.BorderSubtle)
          .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
      ) {
        Row(
          modifier = Modifier.fillMaxWidth(),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
          RivoraButton(
            text = "‹ Queue",
            onClick = onNavigateToQueue,
            variant = RivoraButtonVariant.DARK,
            height = 36.dp
          )

          // URL / Search Field
          Box(
            modifier = Modifier
              .weight(1f)
              .height(36.dp)
              .clip(RoundedCornerShape(10.dp))
              .background(RivoraColor.SurfaceInset)
              .border(1.dp, RivoraColor.OutlineSoft, RoundedCornerShape(10.dp))
              .padding(horizontal = 10.dp),
            contentAlignment = Alignment.CenterStart
          ) {
            BasicTextField(
              value = addressInput,
              onValueChange = { addressInput = it },
              singleLine = true,
              textStyle = RivoraType.InputText.copy(color = RivoraColor.TextPrimary),
              cursorBrush = SolidColor(RivoraColor.OrangeBright),
              keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go),
              keyboardActions = KeyboardActions(onGo = { navigateInput(addressInput) }),
              modifier = Modifier.fillMaxWidth()
            )
          }

          // Open-Source Adblocker Shield Pill
          Row(
            modifier = Modifier
              .height(36.dp)
              .clip(RoundedCornerShape(9.dp))
              .background(if (adblockEnabled) RivoraColor.OrangeDim else RivoraColor.SurfaceRaised)
              .border(
                1.dp,
                if (adblockEnabled) RivoraColor.OrangeBorder else RivoraColor.BorderSubtle,
                RoundedCornerShape(9.dp)
              )
              .clickable { showAdblockSheet = true }
              .padding(horizontal = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
          ) {
            Icon(
              imageVector = Icons.Rounded.Shield,
              contentDescription = "Adblocker",
              tint = if (adblockEnabled) RivoraColor.OrangeBright else RivoraColor.TextMuted,
              modifier = Modifier.size(15.dp)
            )
            Text(
              text = if (adblockEnabled) "${blockedLogs.size}" else "OFF",
              style = RivoraType.LivePill.copy(
                color = if (adblockEnabled) RivoraColor.OrangeBright else RivoraColor.TextMuted,
                fontWeight = FontWeight.Bold
              )
            )
          }
        }

        // Navigation Controls Row
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically
        ) {
          Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            NavIconBox(enabled = canGoBack, onClick = { webViewRef?.goBack() }) {
              Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Back", tint = RivoraColor.TextPrimary, modifier = Modifier.size(16.dp))
            }
            NavIconBox(enabled = canGoForward, onClick = { webViewRef?.goForward() }) {
              Icon(Icons.AutoMirrored.Rounded.ArrowForward, "Forward", tint = RivoraColor.TextPrimary, modifier = Modifier.size(16.dp))
            }
            NavIconBox(enabled = true, onClick = { webViewRef?.reload() }) {
              Icon(Icons.Rounded.Refresh, "Reload", tint = RivoraColor.TextSecondary, modifier = Modifier.size(16.dp))
            }
            NavIconBox(enabled = true, onClick = { navigateInput(DEFAULT_HOME_URL) }) {
              Icon(Icons.Rounded.Home, "Home", tint = RivoraColor.OrangeBright, modifier = Modifier.size(16.dp))
            }
          }

          Text(
            text = "ADM Sniffer · ${sniffedLinks.size} found",
            style = RivoraType.MetaLine.copy(
              color = if (sniffedLinks.isNotEmpty()) RivoraColor.OrangeBright else RivoraColor.TextMuted
            ),
            modifier = Modifier.clickable { showSnifferSheet = true }
          )
        }
      }

      if (isLoading && loadProgress in 1..99) {
        LinearProgressIndicator(
          progress = { loadProgress / 100f },
          color = RivoraColor.OrangeBright,
          trackColor = RivoraColor.ProgressTrack,
          modifier = Modifier
            .fillMaxWidth()
            .height(2.dp)
        )
      }

      // 2. Android WebView with Adblock + ADM Link Interception
      AndroidView(
        modifier = Modifier
          .fillMaxWidth()
          .weight(1f),
        factory = { ctx ->
          WebView(ctx).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = true
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.setSupportMultipleWindows(false) // Block popups

            setDownloadListener { url, _, _, _, _ ->
              probeAndPrompt(url)
            }

            webChromeClient = object : WebChromeClient() {
              override fun onProgressChanged(view: WebView?, newProgress: Int) {
                loadProgress = newProgress
              }
            }

            webViewClient = object : WebViewClient() {
              override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                isLoading = true
                if (!url.isNullOrBlank()) {
                  addressInput = url
                }
                sniffedLinks.clear()
                blockedLogs.clear()
              }

              override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
              ): WebResourceResponse? {
                val reqUrl = request?.url?.toString() ?: return null
                // 1. Adblock check
                val matchedRule = AdblockEngine.matchBlockedRule(reqUrl)
                if (matchedRule != null) {
                  val host = request.url.host ?: reqUrl
                  view?.post {
                    if (blockedLogs.size < 200) {
                      blockedLogs.add(BlockedRequestLog(reqUrl, host, matchedRule))
                    }
                  }
                  return AdblockEngine.emptyBlockedResponse()
                }
                // 2. Passive media/file sniffer
                view?.post { addSniffedUrl(reqUrl) }
                return super.shouldInterceptRequest(view, request)
              }

              override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
              ): Boolean {
                val target = request?.url?.toString() ?: return false
                if (target.startsWith("magnet:", ignoreCase = true)) {
                  probeAndPrompt(target)
                  return true
                }
                val ext = (Uri.parse(target).lastPathSegment ?: "")
                  .substringAfterLast('.', "")
                  .lowercase()
                if (DIRECT_DOWNLOAD_EXTENSIONS.contains(ext)) {
                  probeAndPrompt(target)
                  return true
                }
                return false
              }

              override fun onPageFinished(view: WebView?, url: String?) {
                isLoading = false
                canGoBack = view?.canGoBack() == true
                canGoForward = view?.canGoForward() == true

                // Inject cosmetic CSS hiding rules if Adblocker is enabled
                if (AdblockEngine.isEnabled.value) {
                  val cssLiteral = JSONObject.quote(AdblockEngine.getCosmeticHideCss())
                  view?.evaluateJavascript(
                    "(function(){var s=document.createElement('style');s.textContent=$cssLiteral;document.head&&document.head.appendChild(s);})();",
                    null
                  )
                }

                // Scan DOM links & media tags for ADM Sniffer
                view?.evaluateJavascript(
                  """
                  (function(){
                    var out=[];
                    document.querySelectorAll('a[href],video[src],audio[src],source[src]').forEach(function(el){
                      var u=el.href||el.src||'';
                      var t=(el.innerText||el.getAttribute('download')||'').trim();
                      if(u) out.push({u:u,t:t});
                    });
                    return JSON.stringify(out.slice(0,250));
                  })();
                  """.trimIndent()
                ) { jsonResult ->
                  try {
                    if (jsonResult.isNullOrBlank() || jsonResult == "null") return@evaluateJavascript
                    val decoded = JSONTokener(jsonResult).nextValue() as? String ?: return@evaluateJavascript
                    val arr = JSONArray(decoded)
                    for (i in 0 until arr.length()) {
                      val obj = arr.getJSONObject(i)
                      addSniffedUrl(obj.optString("u"), obj.optString("t"))
                    }
                  } catch (_: Exception) {
                  }
                }
              }
            }

            loadUrl(DEFAULT_HOME_URL)
            webViewRef = this
          }
        }
      )
    }

    // 3. Floating ADM Sniffer Pill
    Row(
      modifier = Modifier
        .align(Alignment.BottomEnd)
        .padding(16.dp)
        .clip(CircleShape)
        .background(if (sniffedLinks.isNotEmpty()) RivoraColor.Orange else RivoraColor.Surface)
        .border(
          1.dp,
          if (sniffedLinks.isNotEmpty()) RivoraColor.OrangeBright else RivoraColor.BorderDefault,
          CircleShape
        )
        .clickable { showSnifferSheet = true }
        .padding(horizontal = 16.dp, vertical = 12.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
      Icon(
        imageVector = Icons.Rounded.Download,
        contentDescription = "Detected Downloads",
        tint = if (sniffedLinks.isNotEmpty()) RivoraColor.Canvas else RivoraColor.TextPrimary,
        modifier = Modifier.size(18.dp)
      )
      Text(
        text = if (sniffedLinks.isNotEmpty()) "${sniffedLinks.size} Downloads" else "Sniffer",
        style = RivoraType.ButtonLabel.copy(
          color = if (sniffedLinks.isNotEmpty()) RivoraColor.Canvas else RivoraColor.TextPrimary,
          fontWeight = FontWeight.Bold
        )
      )
    }
  }

  // Sniffed Downloads Dialog
  if (showSnifferSheet) {
    Dialog(
      onDismissRequest = { showSnifferSheet = false },
      properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
      Box(
        modifier = Modifier
          .fillMaxWidth(0.92f)
          .clip(RoundedCornerShape(22.dp))
          .background(RivoraColor.Surface)
          .border(1.dp, RivoraColor.BorderSubtle, RoundedCornerShape(22.dp))
          .padding(18.dp)
      ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
          ) {
            Text("Detected Links", style = RivoraType.headingCard.copy(color = RivoraColor.TextPrimary))
            Icon(
              Icons.Rounded.Close,
              contentDescription = "Close",
              tint = RivoraColor.TextSecondary,
              modifier = Modifier.clickable { showSnifferSheet = false }
            )
          }

          if (sniffedLinks.isEmpty()) {
            Text(
              text = "No downloadable files detected on this page yet.",
              style = RivoraType.MetaLine.copy(color = RivoraColor.TextMuted)
            )
          } else {
            LazyColumn(
              modifier = Modifier
                .fillMaxWidth()
                .height(320.dp),
              verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
              items(sniffedLinks) { item ->
                RivoraInsetBox(padding = 12.dp) {
                  Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                  ) {
                    FileTile(extension = item.extension, color = RivoraColor.OrangeBright)
                    Column(modifier = Modifier.weight(1f)) {
                      Text(
                        text = item.label,
                        style = RivoraType.RowName.copy(color = RivoraColor.TextPrimary),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                      )
                      Text(
                        text = item.url,
                        style = RivoraType.RowSub.copy(color = RivoraColor.TextMuted),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                      )
                    }
                    RivoraButton(
                      text = "Fetch",
                      onClick = {
                        showSnifferSheet = false
                        probeAndPrompt(item.url)
                      },
                      variant = RivoraButtonVariant.AMBER,
                      height = 32.dp
                    )
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  // Adblocker Shield Dialog
  if (showAdblockSheet) {
    Dialog(
      onDismissRequest = { showAdblockSheet = false },
      properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
      Box(
        modifier = Modifier
          .fillMaxWidth(0.92f)
          .clip(RoundedCornerShape(22.dp))
          .background(RivoraColor.Surface)
          .border(1.dp, RivoraColor.BorderSubtle, RoundedCornerShape(22.dp))
          .padding(18.dp)
      ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
          ) {
            Text("Open-Source Adblocker", style = RivoraType.headingCard.copy(color = RivoraColor.TextPrimary))
            Icon(
              Icons.Rounded.Close,
              contentDescription = "Close",
              tint = RivoraColor.TextSecondary,
              modifier = Modifier.clickable { showAdblockSheet = false }
            )
          }

          RivoraCard(hasAura = true) {
            Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.SpaceBetween,
              verticalAlignment = Alignment.CenterVertically
            ) {
              Column {
                Text(
                  text = "Block Ads & Trackers",
                  style = RivoraType.RowName.copy(color = RivoraColor.TextPrimary, fontWeight = FontWeight.SemiBold)
                )
                Text(
                  text = "EasyList + Peter Lowe ($filterListSize hosts)",
                  style = RivoraType.MetaLine.copy(color = RivoraColor.TextMuted)
                )
              }
              RivoraSwitch(
                checked = adblockEnabled,
                onCheckedChange = {
                  AdblockEngine.setEnabled(it)
                  webViewRef?.reload()
                }
              )
            }
          }

          LazyColumn(
            modifier = Modifier
              .fillMaxWidth()
              .height(220.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
          ) {
            items(blockedLogs) { log ->
              RivoraInsetBox(padding = 10.dp) {
                Column {
                  Text(
                    text = log.rule,
                    style = RivoraType.LivePill.copy(color = RivoraColor.OrangeBright)
                  )
                  Text(
                    text = log.url,
                    style = RivoraType.RowSub.copy(color = RivoraColor.TextMuted),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                  )
                }
              }
            }
          }
        }
      }
    }
  }

  // ADM Download Intercepted Modal
  interceptedProbe?.let { probe ->
    Dialog(
      onDismissRequest = { interceptedProbe = null },
      properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
      Box(
        modifier = Modifier
          .fillMaxWidth(0.92f)
          .clip(RoundedCornerShape(22.dp))
          .background(RivoraColor.Surface)
          .border(1.dp, RivoraColor.BorderSubtle, RoundedCornerShape(22.dp))
          .padding(18.dp)
      ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
          Text("Download Intercepted", style = RivoraType.headingCard.copy(color = RivoraColor.TextPrimary))
          RivoraInsetBox(padding = 12.dp) {
            Row(
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
              FileTile(extension = probe.fileExtension, color = RivoraColor.OrangeBright)
              Column(modifier = Modifier.weight(1f)) {
                Text(
                  text = probe.fileName,
                  style = RivoraType.RowName.copy(color = RivoraColor.TextPrimary, fontWeight = FontWeight.SemiBold),
                  maxLines = 1,
                  overflow = TextOverflow.Ellipsis
                )
                val sizeLabel = if (probe.totalBytes > 0) ByteFormatter.formatBytes(probe.totalBytes) else "Stream"
                Text(
                  text = "$sizeLabel · ${if (probe.isResumable) "resumable · multi-stream" else "single-stream"}",
                  style = RivoraType.MetaLine.copy(color = RivoraColor.TextSecondary)
                )
              }
            }
          }

          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
          ) {
            if (isWifiConnected) {
              NetworkDot(color = RivoraColor.OrangeBright, size = 8.dp)
              Text("Wi-Fi", style = RivoraType.MetaLine.copy(color = RivoraColor.TextSecondary))
            }
            if (isCellularConnected) {
              Spacer(modifier = Modifier.width(6.dp))
              NetworkDot(color = Color.White, size = 8.dp)
              Text("Cellular", style = RivoraType.MetaLine.copy(color = RivoraColor.TextSecondary))
            }
          }

          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.End
          ) {
            RivoraButton(
              text = "Cancel",
              onClick = { interceptedProbe = null },
              variant = RivoraButtonVariant.DARK
            )
            Spacer(modifier = Modifier.width(10.dp))
            RivoraButton(
              text = "Download Now",
              onClick = {
                interceptedProbe = null
                onStartDownload(
                  probe.url,
                  probe.fileName,
                  probe.totalBytes,
                  probe.isResumable,
                  null,
                  "Downloads/Rivora/"
                )
              },
              variant = RivoraButtonVariant.AMBER
            )
          }
        }
      }
    }
  }
}

@Composable
private fun NavIconBox(
  enabled: Boolean,
  onClick: () -> Unit,
  content: @Composable () -> Unit
) {
  Box(
    modifier = Modifier
      .size(30.dp)
      .clip(RoundedCornerShape(7.dp))
      .background(RivoraColor.Surface)
      .border(1.dp, RivoraColor.BorderSubtle, RoundedCornerShape(7.dp))
      .clickable(enabled = enabled, onClick = onClick),
    contentAlignment = Alignment.Center
  ) {
    content()
  }
}
