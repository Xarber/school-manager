// SPDX-License-Identifier: AGPL-3.0-only
package com.xarber.schoolmanager

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import com.facebook.react.bridge.ReadableMap
import java.io.File
import java.security.MessageDigest
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.util.zip.ZipFile
import okhttp3.HttpUrl.Companion.toHttpUrl

internal class UpdateFailure(val code: String) : Exception(code)

@Suppress("DEPRECATION")
internal fun PackageInfo.buildNumber(): Long =
    if (Build.VERSION.SDK_INT >= 28) longVersionCode else versionCode.toLong()

@Suppress("DEPRECATION")
private fun PackageInfo.releaseSignature(): String {
    val signatures = if (Build.VERSION.SDK_INT >= 28) signingInfo?.apkContentsSigners else this.signatures
    val bytes = signatures?.singleOrNull()?.toByteArray() ?: throw UpdateFailure("E_SIGNATURE")
    val cert = CertificateFactory.getInstance("X.509").generateCertificate(bytes.inputStream()) as X509Certificate
    if (cert.subjectX500Principal.name.contains("CN=Android Debug", ignoreCase = true)) throw UpdateFailure("E_SIGNATURE")
    return MessageDigest.getInstance("SHA-256").digest(bytes).hex()
}

private fun ByteArray.hex() = joinToString("") { "%02x".format(it) }

@Suppress("DEPRECATION")
internal fun allowsDirectInstall(context: Context): Boolean {
    val owner = if (Build.VERSION.SDK_INT >= 30) {
        context.packageManager.getInstallSourceInfo(context.packageName).installingPackageName
    } else {
        context.packageManager.getInstallerPackageName(context.packageName)
    }
    // A user-managed package may come from Android's installer, adb or
    // Obtainium. Never switch an app owned by a store to direct updates.
    return owner == null || owner in setOf(
        context.packageName, "com.android.shell", "com.android.packageinstaller", "com.google.android.packageinstaller",
        "com.samsung.android.packageinstaller", "dev.imranr.obtainium", "dev.imranr.obtainium.fdroid"
    )
}

internal class SchoolArchive(context: Context, data: ReadableMap) {
    val size = data.getDouble("size").toLong()
    val build = data.getDouble("build").toLong()
    val sha256 = data.getString("sha256").orEmpty()
    val url = data.getString("url").orEmpty().toHttpUrl()
    private val version = data.getString("version").orEmpty()
    private val expectedSigner = data.getString("certificate").orEmpty()
    private val digest = Regex("[a-f0-9]{64}")

    init {
        val path = Regex("/Xarber/school-manager/releases/download/v([0-9.]+)(?:-(?:alpha|beta)(?:\\.[0-9]+)?)?/school-manager-[a-zA-Z0-9_.-]+\\.apk",
            RegexOption.IGNORE_CASE)
        val match = path.matchEntire(url.encodedPath)
        if (!url.isHttps || url.host != "github.com" || url.port != 443 || url.query != null ||
            url.fragment != null || url.username.isNotEmpty() || url.password.isNotEmpty() ||
            match?.groupValues?.get(1) != version || !Regex("\\d+\\.\\d+\\.\\d+").matches(version) ||
            !digest.matches(sha256) || !digest.matches(expectedSigner) ||
            size !in 1L..2_000_000_000L || build !in 2L..2_100_000_000L) throw UpdateFailure("E_CHANGED")
    }

    // Only the validated digest is used in paths. The caller cannot select a
    // source filesystem path or direct an installer to a different package.
    val file = File(context.cacheDir, "school-update-" + sha256 + ".apk")

    @Suppress("DEPRECATION")
    fun verify(context: Context) {
        if (file.length() != size) throw UpdateFailure("E_INTEGRITY")
        val hash = MessageDigest.getInstance("SHA-256")
        file.inputStream().buffered().use { input ->
            val block = ByteArray(128 * 1024)
            while (true) {
                val count = input.read(block)
                if (count < 0) break
                hash.update(block, 0, count)
            }
        }
        if (hash.digest().hex() != sha256) throw UpdateFailure("E_INTEGRITY")

        val manager = context.packageManager
        val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
        val current = manager.getPackageInfo(context.packageName, flags)
        val archive = manager.getPackageArchiveInfo(file.absolutePath, flags) ?: throw UpdateFailure("E_SIGNATURE")
        val details = archive.applicationInfo ?: throw UpdateFailure("E_CHANGED")
        if (archive.packageName != context.packageName || archive.buildNumber() != build ||
            build <= current.buildNumber() || archive.versionName != version || details.minSdkVersion > Build.VERSION.SDK_INT) {
            throw UpdateFailure("E_CHANGED")
        }
        if (details.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0 ||
            current.releaseSignature() != expectedSigner || archive.releaseSignature() != expectedSigner) {
            throw UpdateFailure("E_SIGNATURE")
        }
        ZipFile(file).use { zip ->
            val arch = zip.entries().asSequence().map { it.name }
                .filter { it.startsWith("lib/") && it.endsWith(".so") }.map { it.split('/')[1] }.toSet()
            if (!arch.containsAll(setOf("arm64-v8a", "armeabi-v7a", "x86", "x86_64")) ||
                Build.SUPPORTED_ABIS.none { it in arch }) throw UpdateFailure("E_CHANGED")
        }
    }
}
