package com.pocketpal.antichat

import android.app.ActivityManager
import android.content.ComponentCallbacks2
import android.content.Context
import android.content.res.Configuration
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest
import kotlin.concurrent.thread

/**
 * Android face of the AntiChat model engine: memory-pressure events, a memory
 * reading and a streamed SHA-256 with progress. Downloads use upstream's
 * resumable `DownloadModule`. JS side: `src/antichat/engine/downloads/native.ts`.
 */
@ReactModule(name = AntiChatNativeModule.NAME)
class AntiChatNativeModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), ComponentCallbacks2 {

  init {
    reactContext.applicationContext.registerComponentCallbacks(this)
  }

  override fun getName(): String = NAME

  override fun invalidate() {
    reactApplicationContext.applicationContext.unregisterComponentCallbacks(this)
    super.invalidate()
  }

  @ReactMethod fun addListener(eventName: String) = Unit

  @ReactMethod fun removeListeners(count: Double) = Unit

  private fun emit(name: String, build: com.facebook.react.bridge.WritableMap.() -> Unit) {
    if (!reactApplicationContext.hasActiveReactInstance()) return
    reactApplicationContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(name, Arguments.createMap().apply(build))
  }

  // ---- memory -------------------------------------------------------------

  @Suppress("DEPRECATION")
  override fun onTrimMemory(level: Int) {
    // Only the levels that mean "the system is short of memory now". UI_HIDDEN and
    // BACKGROUND are routine and say nothing about pressure.
    val pressure = when (level) {
      ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL,
      ComponentCallbacks2.TRIM_MEMORY_COMPLETE -> "critical"
      ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW,
      ComponentCallbacks2.TRIM_MEMORY_RUNNING_MODERATE,
      ComponentCallbacks2.TRIM_MEMORY_MODERATE -> "warning"
      else -> return
    }
    emit("onMemoryPressure") {
      putString("level", pressure)
      putInt("trimLevel", level)
    }
  }

  @Deprecated("Deprecated in Java")
  override fun onLowMemory() {
    emit("onMemoryPressure") {
      putString("level", "critical")
      putInt("trimLevel", -1)
    }
  }

  override fun onConfigurationChanged(newConfig: Configuration) = Unit

  @ReactMethod
  fun memoryInfo(promise: Promise) {
    try {
      val manager = reactApplicationContext.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
      val info = ActivityManager.MemoryInfo()
      manager.getMemoryInfo(info)
      promise.resolve(Arguments.createMap().apply {
        putDouble("availableBytes", info.availMem.toDouble())
        putDouble("totalBytes", info.totalMem.toDouble())
        putDouble("thresholdBytes", info.threshold.toDouble())
        putBoolean("lowMemory", info.lowMemory)
      })
    } catch (e: Exception) {
      promise.reject("MEMORY_INFO_FAILED", e.message, e)
    }
  }

  // ---- hashing ------------------------------------------------------------

  /** SHA-256 read in 1 MB pieces on its own thread; never holds the file in memory. */
  @ReactMethod
  fun hashFile(path: String, token: String, promise: Promise) {
    thread(name = "antichat-hash") {
      try {
        val file = File(path)
        val size = file.length()
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(1024 * 1024)
        var done = 0L
        var lastReport = 0L
        FileInputStream(file).use { input ->
          while (true) {
            val read = input.read(buffer)
            if (read < 0) break
            digest.update(buffer, 0, read)
            done += read
            val now = System.currentTimeMillis()
            if (size > 0 && now - lastReport > 250) {
              lastReport = now
              val fraction = done.toDouble() / size.toDouble()
              emit("onHashProgress") {
                putString("token", token)
                putDouble("fraction", fraction)
              }
            }
          }
        }
        promise.resolve(digest.digest().joinToString("") { "%02x".format(it) })
      } catch (e: Exception) {
        promise.reject("HASH_FAILED", e.message, e)
      }
    }
  }

  // ---- diagnostics (test builds) ------------------------------------------

  /** The launching intent's action (a device lab starts self-tests with one). */
  /** Folder the updater downloads into (shared through UpdateFileProvider). */
  @ReactMethod
  fun updatesDir(promise: Promise) {
    val dir = File(reactApplicationContext.cacheDir, "updates")
    dir.mkdirs()
    promise.resolve(dir.absolutePath)
  }

  /**
   * Hands a downloaded APK to Android's installer. Without the "install
   * unknown apps" right yet, opens that setting for this app instead and
   * resolves "settings"; the user comes back and taps Update again.
   */
  /** "package version" of a downloaded APK, or null when Android cannot read it (a cut-off file). */
  @ReactMethod
  fun apkInfo(path: String, promise: Promise) {
    try {
      @Suppress("DEPRECATION")
      val info = reactApplicationContext.packageManager.getPackageArchiveInfo(path, 0)
      promise.resolve(info?.let { "${it.packageName} ${it.versionName}" })
    } catch (error: Throwable) {
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun installApk(path: String, promise: Promise) {
    try {
      val context = reactApplicationContext
      if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O &&
          !context.packageManager.canRequestPackageInstalls()) {
        val settings = android.content.Intent(
            android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            android.net.Uri.parse("package:${context.packageName}"))
            .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(settings)
        promise.resolve("settings")
        return
      }
      val file = File(path)
      val uri = androidx.core.content.FileProvider.getUriForFile(
          context, "${context.packageName}.updates", file)
      val intent = android.content.Intent(android.content.Intent.ACTION_VIEW)
          .setDataAndType(uri, "application/vnd.android.package-archive")
          .addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
          .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      promise.resolve("installer")
    } catch (error: Throwable) {
      promise.reject("install_failed", error.message, error)
    }
  }

  /** Firebase Test Lab phones set this; the active-user count tags them as tests. */
  @ReactMethod
  fun isTestLab(promise: Promise) {
    promise.resolve(try {
      android.provider.Settings.System.getString(reactApplicationContext.contentResolver, "firebase.test.lab") == "true"
    } catch (e: Exception) {
      false
    })
  }

  @ReactMethod
  fun launchAction(promise: Promise) {
    promise.resolve(com.pocketpal.MainActivity.launchAction)
  }

  /**
   * Why the last runs ended (Android 11+: reason, memory, native tombstone or
   * ANR trace), this app's own log lines still in the log buffer (they include
   * the run that died), and the phone. JS side: `src/antichat/app/diagnostics.ts`.
   */
  @ReactMethod
  fun diagnostics(promise: Promise) {
    thread(name = "antichat-diagnostics") {
      try {
        val context = reactApplicationContext
        val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val exits = Arguments.createArray()
        if (android.os.Build.VERSION.SDK_INT >= 30) {
          for (exit in manager.getHistoricalProcessExitReasons(context.packageName, 0, 5)) {
            exits.pushMap(Arguments.createMap().apply {
              putDouble("timestamp", exit.timestamp.toDouble())
              putInt("reason", exit.reason)
              putInt("status", exit.status)
              putInt("importance", exit.importance)
              putDouble("pssKb", exit.pss.toDouble())
              putDouble("rssKb", exit.rss.toDouble())
              putString("description", exit.description ?: "")
              val trace = try {
                exit.traceInputStream?.use { it.readBytes().take(400_000).toByteArray() }
              } catch (e: Exception) {
                null
              }
              putString("traceBase64", trace?.let { android.util.Base64.encodeToString(it, android.util.Base64.NO_WRAP) } ?: "")
            })
          }
        }
        val log = try {
          val process = Runtime.getRuntime().exec(arrayOf("logcat", "-d", "-v", "threadtime", "-t", "4000"))
          process.inputStream.bufferedReader().readText().takeLast(500_000)
        } catch (e: Exception) {
          "logcat failed: ${e.message}"
        }
        val features = try {
          File("/proc/cpuinfo").readLines().firstOrNull { it.startsWith("Features") } ?: ""
        } catch (e: Exception) {
          ""
        }
        val memory = ActivityManager.MemoryInfo().also { manager.getMemoryInfo(it) }
        promise.resolve(Arguments.createMap().apply {
          putArray("exits", exits)
          putString("log", log)
          putMap("device", Arguments.createMap().apply {
            putString("manufacturer", android.os.Build.MANUFACTURER)
            putString("model", android.os.Build.MODEL)
            putString("hardware", android.os.Build.HARDWARE)
            putString("soc", if (android.os.Build.VERSION.SDK_INT >= 31) android.os.Build.SOC_MODEL else "")
            putInt("sdk", android.os.Build.VERSION.SDK_INT)
            putString("release", android.os.Build.VERSION.RELEASE)
            putString("cpuFeatures", features)
            putDouble("totalBytes", memory.totalMem.toDouble())
            putDouble("availableBytes", memory.availMem.toDouble())
          })
        })
      } catch (e: Exception) {
        promise.reject("DIAGNOSTICS_FAILED", e.message, e)
      }
    }
  }

  companion object {
    const val NAME = "AntiChatNative"
  }
}
