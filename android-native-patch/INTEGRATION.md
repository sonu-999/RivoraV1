# Rivora Native Android Browser & Adblocker Patch

Drop these two files into your cloned `Rivora` Android project (`https://github.com/JishnuPG-tech/Rivora.git`):

1. Copy `AdblockEngine.kt` → `app/src/main/java/com/rivora/backend/AdblockEngine.kt`
2. Copy `BrowserScreen.kt` → `app/src/main/java/com/rivora/ui/screens/BrowserScreen.kt`

## Wire Navigation

1. In `MainScreen.kt` inside `when (state.currentView)`:
```kotlin
"browser" -> {
  BrowserScreen(
    isWifiConnected = state.isWifiConnected,
    isCellularConnected = state.isCellularConnected,
    onNavigateToQueue = { viewModel.switchView("queue") },
    onStartDownload = { url, fileName, totalBytes, isResumable, customTreeUri, displayPath ->
      viewModel.startDownload(url, fileName, totalBytes, isResumable, customTreeUri, displayPath)
    },
    modifier = Modifier
      .weight(1f)
      .navigationBarsPadding()
  )
}
```
2. In `QueueScreen.kt`, add an `onNavigateToBrowser: () -> Unit` callback button in the top bar calling `viewModel.switchView("browser")`.

## Build & Install APK

From Android Studio, AndroidIDE, or terminal:

```bash
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```
