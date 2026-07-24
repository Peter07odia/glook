package com.glook.mobile.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableNativeMap
import org.json.JSONArray
import org.json.JSONObject

/**
 * React Native bridge for the Android Daily Fit widget. Method surface mirrors
 * the iOS `WidgetBridge` (WidgetBridge.m / WidgetBridge.swift) exactly so the
 * shared JS layer (`src/services/widgetBridge.ts`) drives both platforms with no
 * branching beyond the platform gate.
 *
 * Storage is a SharedPreferences file (the Android analogue of the iOS App Group
 * UserDefaults). Because RemoteViews cannot fetch/resize images, this module
 * pre-caches the hero and item images to local files on each snapshot push and
 * rewrites the stored snapshot with local file paths for the provider to render.
 */
class WidgetBridgeModule(
    private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "WidgetBridge"

    @ReactMethod
    fun setWidgetConfiguration(config: ReadableMap, promise: Promise) {
        try {
            WidgetStorage.prefs(reactContext).edit().apply {
                putStringOrRemove(WidgetStorage.KEY_WIDGET_TOKEN, config.optString("widgetToken"))
                putStringOrRemove(WidgetStorage.KEY_WIDGET_ENDPOINT, config.optString("widgetEndpoint"))
                putStringOrRemove(WidgetStorage.KEY_SUPABASE_URL, config.optString("supabaseUrl"))
                putStringOrRemove(WidgetStorage.KEY_USER_ID, config.optString("userId"))
            }.apply()
            reloadWidgets()
            promise.resolve(null)
        } catch (t: Throwable) {
            promise.reject("widget_config_failed", t.message, t)
        }
    }

    @ReactMethod
    fun getWidgetConfiguration(promise: Promise) {
        try {
            val prefs = WidgetStorage.prefs(reactContext)
            val token = prefs.getString(WidgetStorage.KEY_WIDGET_TOKEN, null)
            val endpoint = prefs.getString(WidgetStorage.KEY_WIDGET_ENDPOINT, null)
            val userId = prefs.getString(WidgetStorage.KEY_USER_ID, null)
            val result = WritableNativeMap().apply {
                putBoolean("isConfigured", token != null && endpoint != null)
                if (userId != null) putString("userId", userId) else putNull("userId")
            }
            promise.resolve(result)
        } catch (t: Throwable) {
            promise.reject("widget_config_read_failed", t.message, t)
        }
    }

    @ReactMethod
    fun setWidgetSnapshot(snapshot: ReadableMap, promise: Promise) {
        try {
            val json = snapshot.toJson()
            val enriched = cacheSnapshotImages(json)
            WidgetStorage.prefs(reactContext).edit()
                .putString(WidgetStorage.KEY_LATEST_SNAPSHOT, enriched.toString())
                .apply()
            reloadWidgets()
            promise.resolve(null)
        } catch (t: Throwable) {
            promise.reject("widget_snapshot_invalid", t.message, t)
        }
    }

    @ReactMethod
    fun setWidgetWeather(weather: ReadableMap, promise: Promise) {
        try {
            WidgetStorage.prefs(reactContext).edit()
                .putString(WidgetStorage.KEY_LATEST_WEATHER, weather.toJson().toString())
                .apply()
            reloadWidgets()
            promise.resolve(null)
        } catch (t: Throwable) {
            promise.reject("widget_weather_invalid", t.message, t)
        }
    }

    @ReactMethod
    fun reloadDailyFitWidget(promise: Promise) {
        try {
            reloadWidgets()
            promise.resolve(null)
        } catch (t: Throwable) {
            promise.reject("widget_reload_failed", t.message, t)
        }
    }

    /**
     * Downloads and caches the hero try-on image and each outfit item image to
     * local files, rewriting the snapshot JSON with `localImagePath` fields the
     * provider can load from disk. Downsample sizes match the iOS widget (hero
     * 640px, items 256px). Failures are non-fatal — the provider falls back to a
     * placeholder tile when a path is absent.
     */
    private fun cacheSnapshotImages(snapshot: JSONObject): JSONObject {
        val outfit = snapshot.optJSONObject("outfit") ?: return snapshot

        val resultUrl = snapshot.optString("resultImageUrl").ifBlank {
            outfit.optString("resultImageUrl")
        }
        WidgetImageLoader.cacheImage(reactContext, resultUrl, 640)?.let {
            snapshot.put("resultLocalImagePath", it)
        }

        val items = outfit.optJSONArray("items") ?: JSONArray()
        for (i in 0 until items.length()) {
            val item = items.optJSONObject(i) ?: continue
            val url = item.optString("image").ifBlank { item.optString("imageUrl") }
            WidgetImageLoader.cacheImage(reactContext, url, 256)?.let {
                item.put("localImagePath", it)
            }
        }
        return snapshot
    }

    private fun reloadWidgets() {
        val manager = AppWidgetManager.getInstance(reactContext)
        val provider = ComponentName(reactContext, DailyFitWidgetProvider::class.java)
        val ids = manager.getAppWidgetIds(provider)
        if (ids.isEmpty()) return
        val intent = Intent(reactContext, DailyFitWidgetProvider::class.java).apply {
            action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
            putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
        }
        reactContext.sendBroadcast(intent)
    }
}

private fun android.content.SharedPreferences.Editor.putStringOrRemove(key: String, value: String?) {
    if (value.isNullOrEmpty()) remove(key) else putString(key, value)
}

/** ReadableMap#getString returns null; this collapses null to "" for prefs writes. */
private fun ReadableMap.optString(key: String): String? =
    if (hasKey(key) && !isNull(key)) getString(key) else null
