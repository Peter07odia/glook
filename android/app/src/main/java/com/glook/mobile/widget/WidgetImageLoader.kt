package com.glook.mobile.widget

import android.content.Context
import android.graphics.BitmapFactory
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Downloads and downsamples remote images to local files so the AppWidgetProvider
 * can render them from disk without doing any network/IO on the widget side.
 *
 * This mirrors the iOS widget's `downloadImageData`/`downsampleImageFile`, but the
 * responsibility is inverted: on iOS the widget extension itself fetches images,
 * whereas RemoteViews cannot run async work, so on Android the RN bridge module
 * pre-fetches and caches them here when a snapshot is pushed.
 *
 * Files are keyed by a hash of the URL under a dedicated cache dir so repeated
 * pushes of the same image reuse the on-disk copy. Widgets have tight bitmap
 * limits (the ~1MB Binder transaction cap), so callers reference these files by
 * path rather than passing bitmaps across the RemoteViews boundary.
 */
object WidgetImageLoader {
    private const val CACHE_DIR = "daily_fit_widget_images"
    private const val CONNECT_TIMEOUT_MS = 15000
    private const val READ_TIMEOUT_MS = 20000

    private fun cacheDir(context: Context): File {
        val dir = File(context.applicationContext.filesDir, CACHE_DIR)
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    private fun keyFor(url: String, maxPixelSize: Int): String {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest("$url@$maxPixelSize".toByteArray())
        return digest.joinToString("") { "%02x".format(it) } + ".jpg"
    }

    /**
     * Returns the absolute path to a downsampled local JPEG for [urlString], or
     * null if the URL is blank or the download/decode fails. Never throws.
     */
    fun cacheImage(context: Context, urlString: String?, maxPixelSize: Int): String? {
        if (urlString.isNullOrBlank()) return null

        val target = File(cacheDir(context), keyFor(urlString, maxPixelSize))
        if (target.exists() && target.length() > 0) {
            return target.absolutePath
        }

        return try {
            val bytes = download(urlString) ?: return null
            val bitmap = decodeDownsampled(bytes, maxPixelSize) ?: return null
            target.outputStream().use { out ->
                bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, 82, out)
            }
            bitmap.recycle()
            target.absolutePath
        } catch (t: Throwable) {
            if (target.exists()) target.delete()
            null
        }
    }

    private fun download(urlString: String): ByteArray? {
        val connection = (URL(urlString).openConnection() as HttpURLConnection).apply {
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            instanceFollowRedirects = true
            requestMethod = "GET"
        }
        return try {
            if (connection.responseCode !in 200..299) return null
            connection.inputStream.use { it.readBytes() }
        } finally {
            connection.disconnect()
        }
    }

    /**
     * Decodes [bytes] with `inSampleSize` so a large source image never sits fully
     * decoded in memory, matching the iOS ImageIO thumbnail approach.
     */
    private fun decodeDownsampled(bytes: ByteArray, maxPixelSize: Int): android.graphics.Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)

        var sample = 1
        val largestSide = maxOf(bounds.outWidth, bounds.outHeight)
        if (largestSide > maxPixelSize && maxPixelSize > 0) {
            while (largestSide / (sample * 2) >= maxPixelSize) {
                sample *= 2
            }
        }

        val decodeOptions = BitmapFactory.Options().apply {
            inSampleSize = sample
            inPreferredConfig = android.graphics.Bitmap.Config.RGB_565
        }
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, decodeOptions)
    }
}
