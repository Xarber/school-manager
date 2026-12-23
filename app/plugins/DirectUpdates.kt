// SPDX-License-Identifier: AGPL-3.0-only
package com.xarber.schoolmanager

import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import java.io.FileOutputStream
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import okhttp3.Call
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request

class SchoolUpdate(private val app: ReactApplicationContext) : ReactContextBaseJavaModule(app) {
    private val worker = Executors.newSingleThreadExecutor()
    private val busy = AtomicBoolean(false)
    private val paused = AtomicBoolean(false)
    private val network = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).build()
    @Volatile private var activeCall: Call? = null

    override fun getName() = "SchoolUpdate"

    override fun invalidate() {
        pause()
        worker.shutdown()
        super.invalidate()
    }

    @ReactMethod
    fun status(promise: Promise) {
        SchoolInstallResult.connect(app)
        worker.execute {
            try {
                val data = Arguments.createMap()
                data.putString("variant", if (allowsDirectInstall(app)) "direct" else "unsupported")
                SchoolInstallResult.status(app)?.let { data.putString("result", it) }
                promise.resolve(data)
            } catch (_: Exception) {
                promise.reject("E_STATUS", "Could not read the installation status.")
            }
        }
    }

    private fun run(data: ReadableMap, promise: Promise, work: (SchoolArchive) -> Any?) {
        if (!busy.compareAndSet(false, true)) {
            promise.reject("E_BUSY", "An update is in progress.")
            return
        }
        paused.set(false)
        worker.execute {
            var archive: SchoolArchive? = null
            try {
                if (!allowsDirectInstall(app)) throw UpdateFailure("E_SOURCE")
                archive = SchoolArchive(app, data)
                promise.resolve(work(archive))
            } catch (failure: UpdateFailure) {
                if (failure.code in setOf("E_INTEGRITY", "E_SIGNATURE", "E_CHANGED")) archive?.file?.delete()
                promise.reject(failure.code, "The update could not be verified.")
            } catch (_: Exception) {
                promise.reject("E_UPDATE", "The update could not be completed.")
            } finally {
                activeCall = null
                busy.set(false)
            }
        }
    }

    @ReactMethod
    fun transfer(data: ReadableMap, promise: Promise) {
        run(data, promise) { archive ->
            val file = archive.file
            app.cacheDir.listFiles()?.filter {
                it != file && Regex("school-update-[a-f0-9]{64}\\.apk").matches(it.name)
            }?.forEach { it.delete() }
            if (file.length() > archive.size) file.delete()
            if (app.cacheDir.usableSpace < 2 * archive.size - file.length() + 16_777_216L) throw UpdateFailure("E_STORAGE")
            if (file.length() < archive.size) receive(archive, archive.url, 0)
            if (paused.get()) throw UpdateFailure("E_PAUSED")
            archive.verify(app)
            null
        }
    }

    private fun progress(item: SchoolArchive, bytes: Long) {
        val event = Arguments.createMap()
        event.putDouble("bytes", bytes.toDouble())
        event.putString("sha256", item.sha256)
        if (app.hasActiveReactInstance()) app.emitDeviceEvent("schoolUpdateProgress", event)
    }

    // Download into the app's cache only. No account cookies, redirects to
    // other services or bytes beyond the published package are permitted.
    private fun receive(item: SchoolArchive, url: HttpUrl, redirects: Int) {
        if (redirects > 4 || !url.isHttps || url.port != 443 || url.username.isNotEmpty() ||
            url.password.isNotEmpty() || url.host !in setOf("github.com", "release-assets.githubusercontent.com",
                "objects.githubusercontent.com", "github-releases.githubusercontent.com")) {
            throw UpdateFailure("E_SOURCE")
        }
        val offset = item.file.length()
        val request = Request.Builder().url(url).header("Accept-Encoding", "identity")
        if (offset > 0) request.header("Range", "bytes=" + offset + "-")
        val call = network.newCall(request.build())
        activeCall = call
        if (paused.get()) throw UpdateFailure("E_PAUSED")
        val next = call.execute().use { response ->
            if (response.isRedirect) {
                val location = response.header("Location") ?: throw UpdateFailure("E_SOURCE")
                return@use url.resolve(location) ?: throw UpdateFailure("E_SOURCE")
            }
            val append = response.code == 206
            if (append) {
                val range = "bytes " + offset + "-" + (item.size - 1) + "/" + item.size
                if (response.header("Content-Range") != range) throw UpdateFailure("E_INTEGRITY")
            } else if (response.code != 200) throw UpdateFailure("E_DOWNLOAD")
            val body = response.body ?: throw UpdateFailure("E_DOWNLOAD")
            var written = if (append) offset else 0L
            val advertised = body.contentLength()
            if (advertised > 0 && advertised + written != item.size) throw UpdateFailure("E_INTEGRITY")
            FileOutputStream(item.file, append).use { output ->
                val input = body.byteStream()
                val block = ByteArray(128 * 1024)
                var last = SystemClock.elapsedRealtime()
                progress(item, written)
                while (!paused.get()) {
                    val count = input.read(block)
                    if (count < 0) break
                    if (written + count > item.size) throw UpdateFailure("E_INTEGRITY")
                    output.write(block, 0, count)
                    written += count
                    val now = SystemClock.elapsedRealtime()
                    if (now - last >= 250 || written == item.size) {
                        progress(item, written)
                        last = now
                    }
                }
                output.fd.sync()
            }
            if (written != item.size) throw UpdateFailure("E_DOWNLOAD")
            null
        }
        if (next != null) receive(item, next, redirects + 1)
    }

    @ReactMethod
    fun pause() {
        paused.set(true)
        activeCall?.cancel()
    }

    @ReactMethod
    fun discard(data: ReadableMap, promise: Promise) {
        run(data, promise) { item ->
            if (item.file.exists() && !item.file.delete()) throw UpdateFailure("E_STORAGE")
            null
        }
    }

    @ReactMethod
    fun install(data: ReadableMap, promise: Promise) {
        run(data, promise) { item ->
            if (SchoolInstallResult.status(app) == "pending") return@run "pending"
            item.verify(app)
            if (Build.VERSION.SDK_INT >= 26 && !app.packageManager.canRequestPackageInstalls()) {
                val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + app.packageName))
                app.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return@run "permission"
            }
            if (item.file.length() + 16_777_216L > app.cacheDir.usableSpace) throw UpdateFailure("E_STORAGE")
            val installer = app.packageManager.packageInstaller
            val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
            params.setAppPackageName(app.packageName)
            params.setSize(item.size)
            if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED)
            val id = installer.createSession(params)
            try {
                installer.openSession(id).use { session ->
                    session.openWrite("base.apk", 0, item.size).use { output ->
                        item.file.inputStream().use { input -> input.copyTo(output) }
                        session.fsync(output)
                    }
                    val callback = SchoolInstallResult.callback(app, id, item)
                    session.commit(callback.intentSender)
                }
                "pending"
            } catch (failure: Exception) {
                runCatching { installer.abandonSession(id) }
                SchoolInstallResult.finish(app, "failed")
                throw failure
            }
        }
    }
}
