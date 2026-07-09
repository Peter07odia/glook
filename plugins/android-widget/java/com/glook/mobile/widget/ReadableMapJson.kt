package com.glook.mobile.widget

import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.ReadableType
import org.json.JSONArray
import org.json.JSONObject

/**
 * Converts a React Native [ReadableMap]/[ReadableArray] into org.json types so
 * the widget snapshot can be persisted as a JSON string (matching the JSON blob
 * the iOS bridge serializes via JSONSerialization). Kept local to the widget
 * module to avoid a JSON-bridge dependency.
 */
fun ReadableMap.toJson(): JSONObject {
    val json = JSONObject()
    val iterator = keySetIterator()
    while (iterator.hasNextKey()) {
        val key = iterator.nextKey()
        when (getType(key)) {
            ReadableType.Null -> json.put(key, JSONObject.NULL)
            ReadableType.Boolean -> json.put(key, getBoolean(key))
            ReadableType.Number -> json.put(key, getDouble(key))
            ReadableType.String -> json.put(key, getString(key))
            ReadableType.Map -> getMap(key)?.let { json.put(key, it.toJson()) }
            ReadableType.Array -> getArray(key)?.let { json.put(key, it.toJson()) }
        }
    }
    return json
}

fun ReadableArray.toJson(): JSONArray {
    val json = JSONArray()
    for (i in 0 until size()) {
        when (getType(i)) {
            ReadableType.Null -> json.put(JSONObject.NULL)
            ReadableType.Boolean -> json.put(getBoolean(i))
            ReadableType.Number -> json.put(getDouble(i))
            ReadableType.String -> json.put(getString(i))
            ReadableType.Map -> json.put(getMap(i)?.toJson())
            ReadableType.Array -> json.put(getArray(i)?.toJson())
        }
    }
    return json
}
