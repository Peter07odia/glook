package com.glook.mobile.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import com.glook.mobile.R
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Renders the Daily Fit widget from the snapshot the RN bridge cached in
 * SharedPreferences. This is the Android counterpart to the iOS
 * `GlookDailyFitWidget` SwiftUI view + timeline provider, at full parity: hero
 * try-on image, outfit name, item grid, weather pill, Glook wordmark, and a
 * tap-to-open deep link.
 *
 * All image loading is from local files pre-cached by WidgetBridgeModule; the
 * provider never touches the network (RemoteViews cannot do async work).
 */
class DailyFitWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        for (id in appWidgetIds) {
            appWidgetManager.updateAppWidget(id, buildRemoteViews(context))
        }
    }

    private fun buildRemoteViews(context: Context): RemoteViews {
        val views = RemoteViews(context.packageName, R.layout.daily_fit_widget)
        val snapshot = readSnapshot(context)
        val weather = readWeather(context)

        val outfit = snapshot?.optJSONObject("outfit")
        val status = snapshot?.optString("status") ?: "no_plan"
        val outfitName = outfit?.optString("name").takeUnless { it.isNullOrBlank() } ?: "Today"

        views.setTextViewText(R.id.widget_outfit_name, outfitName)
        views.setTextViewText(R.id.widget_status_label, statusLabel(status))

        bindHero(views, snapshot)
        bindItemGrid(context, views, outfit?.optJSONArray("items"))
        bindWeather(views, weather, outfit?.optJSONObject("weather"))

        views.setOnClickPendingIntent(R.id.widget_root, buildDeepLinkIntent(context, snapshot))
        return views
    }

    private fun bindHero(views: RemoteViews, snapshot: JSONObject?) {
        val heroPath = snapshot?.optString("resultLocalImagePath").orEmptyIfNull()
        val bitmap = loadBitmap(heroPath)
        if (bitmap != null) {
            views.setImageViewBitmap(R.id.widget_hero_image, bitmap)
            views.setViewVisibility(R.id.widget_hero_image, View.VISIBLE)
            views.setViewVisibility(R.id.widget_hero_placeholder, View.GONE)
            views.setViewVisibility(R.id.widget_ready_badge, View.VISIBLE)
        } else {
            views.setViewVisibility(R.id.widget_hero_image, View.GONE)
            views.setViewVisibility(R.id.widget_hero_placeholder, View.VISIBLE)
            views.setViewVisibility(R.id.widget_ready_badge, View.GONE)
        }
    }

    private fun bindItemGrid(context: Context, views: RemoteViews, items: JSONArray?) {
        // Four fixed item slots mirroring the iOS 2x2 grid. Absent items collapse.
        val slots = listOf(
            R.id.widget_item_0 to R.id.widget_item_0_image,
            R.id.widget_item_1 to R.id.widget_item_1_image,
            R.id.widget_item_2 to R.id.widget_item_2_image,
            R.id.widget_item_3 to R.id.widget_item_3_image,
        )
        val count = items?.length() ?: 0
        for ((index, slot) in slots.withIndex()) {
            val (containerId, imageId) = slot
            val item = if (index < count) items?.optJSONObject(index) else null
            if (item == null) {
                views.setViewVisibility(containerId, View.GONE)
                continue
            }
            views.setViewVisibility(containerId, View.VISIBLE)
            val bitmap = loadBitmap(item.optString("localImagePath").orEmptyIfNull())
            if (bitmap != null) {
                views.setImageViewBitmap(imageId, bitmap)
            } else {
                views.setImageViewResource(imageId, R.drawable.ic_widget_garment)
            }
        }
    }

    private fun bindWeather(views: RemoteViews, cachedWeather: JSONObject?, outfitWeather: JSONObject?) {
        val weather = outfitWeather ?: cachedWeather
        if (weather == null) {
            views.setViewVisibility(R.id.widget_weather_pill, View.GONE)
            return
        }
        views.setViewVisibility(R.id.widget_weather_pill, View.VISIBLE)
        views.setTextViewText(R.id.widget_weather_temp, temperatureLabel(weather))
        views.setImageViewResource(R.id.widget_weather_icon, weatherIcon(weather.optString("symbolName")))
    }

    private fun buildDeepLinkIntent(context: Context, snapshot: JSONObject?): PendingIntent {
        val tryonResultId = snapshot?.optString("tryonResultId").orEmptyIfNull()
        val planDate = snapshot?.optString("date").orEmptyIfNull()
        val status = snapshot?.optString("status").orEmptyIfNull()
        val uri = if (tryonResultId.isNotEmpty() && status == "ready") {
            "colorsoflife://tryon-result/$tryonResultId?date=$planDate"
        } else if (planDate.isNotEmpty()) {
            // No finished try-on yet: the planner explains what is blocking it.
            "colorsoflife://planner?plannerDate=$planDate&from=widget"
        } else {
            "colorsoflife://try-on"
        }
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uri)).apply {
            setPackage(context.packageName)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        return PendingIntent.getActivity(context, 0, intent, flags)
    }

    // --- helpers -------------------------------------------------------------

    private fun readSnapshot(context: Context): JSONObject? =
        WidgetStorage.prefs(context).getString(WidgetStorage.KEY_LATEST_SNAPSHOT, null)
            ?.let { runCatching { JSONObject(it) }.getOrNull() }

    private fun readWeather(context: Context): JSONObject? =
        WidgetStorage.prefs(context).getString(WidgetStorage.KEY_LATEST_WEATHER, null)
            ?.let { runCatching { JSONObject(it) }.getOrNull() }

    private fun loadBitmap(path: String): android.graphics.Bitmap? {
        if (path.isEmpty()) return null
        val file = File(path)
        if (!file.exists() || file.length() == 0L) return null
        return runCatching { BitmapFactory.decodeFile(path) }.getOrNull()
    }

    private fun statusLabel(status: String): String = when (status) {
        "scheduled" -> "Scheduled"
        "processing" -> "Processing"
        "ready" -> "Ready"
        "needs_action", "failed" -> "Tap to fix"
        else -> "No plan"
    }

    private fun temperatureLabel(weather: JSONObject): String {
        val high = if (weather.has("tempHighF") && !weather.isNull("tempHighF")) {
            weather.optDouble("tempHighF")
        } else {
            weather.optDouble("tempHighC", Double.NaN)
        }
        if (high.isNaN()) return ""
        return "${Math.round(high)}°"
    }

    private fun weatherIcon(symbolName: String?): Int {
        val symbol = symbolName.orEmpty()
        return when {
            symbol.contains("sun") -> R.drawable.ic_widget_weather_sun
            symbol.contains("rain") || symbol.contains("bolt") -> R.drawable.ic_widget_weather_rain
            symbol.contains("snow") -> R.drawable.ic_widget_weather_snow
            else -> R.drawable.ic_widget_weather_cloud
        }
    }

    private fun String?.orEmptyIfNull(): String = this ?: ""
}
