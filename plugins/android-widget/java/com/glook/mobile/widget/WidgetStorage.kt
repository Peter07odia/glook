package com.glook.mobile.widget

import android.content.Context
import android.content.SharedPreferences

/**
 * Shared storage for the Daily Fit widget. This is the Android analogue of the
 * iOS App Group `UserDefaults(suiteName:)` used by WidgetBridge.swift. Both the
 * React Native bridge module (writer) and the AppWidgetProvider (reader) read
 * and write the same keys here.
 */
object WidgetStorage {
    const val PREFS_NAME = "glook_daily_fit_widget"

    const val KEY_WIDGET_TOKEN = "widgetToken"
    const val KEY_WIDGET_ENDPOINT = "widgetEndpoint"
    const val KEY_SUPABASE_URL = "supabaseUrl"
    const val KEY_USER_ID = "userId"
    const val KEY_LATEST_SNAPSHOT = "latestSnapshot"
    const val KEY_LATEST_WEATHER = "latestWeather"

    fun prefs(context: Context): SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
}
