// SPDX-License-Identifier: AGPL-3.0-only
package com.xarber.schoolmanager

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import com.facebook.react.bridge.ReactApplicationContext
import java.lang.ref.WeakReference

// PackageInstaller can report the result after the app has restarted. Keep
// only the expected build and session ID, never a download URL or an account.
class SchoolInstallResult : BroadcastReceiver() {
    companion object {
        private const val ACTION = "com.xarber.schoolmanager.PACKAGE_RESULT"
        private fun store(context: Context) = context.getSharedPreferences("school-update", Context.MODE_PRIVATE)
        private var client: WeakReference<ReactApplicationContext>? = null

        fun connect(context: ReactApplicationContext) {
            client = WeakReference(context)
        }

        fun callback(context: Context, id: Int, archive: SchoolArchive): PendingIntent {
            val intent = Intent(context, SchoolInstallResult::class.java).setAction(ACTION)
            // Android 15+ requires a mutable callback so the system can add
            // status extras. The destination is an explicit private receiver.
            val mutable = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
            val result = PendingIntent.getBroadcast(context, id, intent, mutable or PendingIntent.FLAG_UPDATE_CURRENT)
            val saved = store(context).edit().clear().putInt("session", id).putLong("build", archive.build)
                .putLong("started", System.currentTimeMillis()).putString("result", "pending").commit()
            if (!saved) throw UpdateFailure("E_STORAGE")
            return result
        }

        fun finish(context: Context, outcome: String) {
            store(context).edit().putString("result", outcome).remove("session").commit()
            client?.get()?.let { app ->
                if (app.hasActiveReactInstance()) app.emitDeviceEvent("schoolUpdateChanged", null)
            }
        }

        @Suppress("DEPRECATION")
        fun status(context: Context): String? {
            val prefs = store(context)
            val target = prefs.getLong("build", -1)
            if (target < 0) return null
            val manager = context.packageManager
            val installed = manager.getPackageInfo(context.packageName, 0).buildNumber()
            val id = prefs.getInt("session", -1)
            val result = prefs.getString("result", null)
            if (installed >= target) {
                prefs.edit().clear().apply()
                return if (installed == target) "installed" else null
            }
            if (result == "pending") {
                val elapsed = System.currentTimeMillis() - prefs.getLong("started", 0)
                if (elapsed < 0 || elapsed > 15 * 60_000L ||
                    (elapsed > 5000 && manager.packageInstaller.getSessionInfo(id) == null)) {
                    if (id >= 0) runCatching { manager.packageInstaller.abandonSession(id) }
                    prefs.edit().clear().apply()
                    return "failed"
                }
                return "pending"
            }
            // A successful delivery receipt alone never proves installation.
            prefs.edit().clear().apply()
            return if (result == "cancelled") result else "failed"
        }
    }

    @Suppress("DEPRECATION")
    override fun onReceive(context: Context, intent: Intent) {
        val session = store(context).getInt("session", -1)
        if (intent.action != ACTION || session < 0 ||
            intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1) != session) return
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val confirm = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
                    else intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                val activity = client?.get()?.currentActivity
                // The system owns this confirmation. If the initiating app
                // has closed, cancel the session so the user can try again.
                if (activity != null && !activity.isFinishing && !activity.isDestroyed && confirm != null) {
                    if (runCatching { activity.startActivity(confirm) }.isSuccess) return
                }
                runCatching { context.packageManager.packageInstaller.abandonSession(session) }
                finish(context, "failed")
            }
            PackageInstaller.STATUS_SUCCESS -> finish(context, "reported")
            PackageInstaller.STATUS_FAILURE_ABORTED -> finish(context, "cancelled")
            else -> finish(context, "failed")
        }
    }
}
