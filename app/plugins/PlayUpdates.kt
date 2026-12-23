// SPDX-License-Identifier: AGPL-3.0-only
package com.xarber.schoolmanager

import android.app.Activity
import android.content.Context
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability

// This source is included only in the Play build. Google Play owns the
// download and install. The direct-package implementation is absent.
class SchoolUpdate(private val app: ReactApplicationContext) : ReactContextBaseJavaModule(app) {
    private val manager = AppUpdateManagerFactory.create(app)
    private val store = app.getSharedPreferences("school-play-update", Context.MODE_PRIVATE)
    private val listener = InstallStateUpdatedListener { state ->
        when (state.installStatus()) {
            InstallStatus.CANCELED -> store.edit().putString("result", "cancelled").apply()
            InstallStatus.FAILED -> store.edit().putString("result", "failed").apply()
            InstallStatus.DOWNLOADED, InstallStatus.INSTALLED -> Unit
            else -> return@InstallStateUpdatedListener
        }
        if (app.hasActiveReactInstance()) app.emitDeviceEvent("schoolUpdateChanged", null)
    }

    override fun getName() = "SchoolUpdate"

    override fun initialize() {
        super.initialize()
        manager.registerListener(listener)
    }

    override fun invalidate() {
        manager.unregisterListener(listener)
        super.invalidate()
    }

    @ReactMethod
    fun status(promise: Promise) {
        manager.appUpdateInfo.addOnSuccessListener { info ->
            val data = Arguments.createMap()
            data.putString("variant", "play")
            val ready = info.installStatus() == InstallStatus.DOWNLOADED
            val active = info.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS
            val offered = info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE
            if (ready || active || offered) data.putInt("playBuild", info.availableVersionCode())
            data.putBoolean("ready", ready)
            val requested = store.getInt("build", -1)
            if (requested > 0) {
                val result = when {
                    requested == BuildConfig.VERSION_CODE -> "installed"
                    info.installStatus() == InstallStatus.DOWNLOADING -> "pending"
                    else -> store.getString("result", null)
                }
                if (result != null) data.putString("result", result)
                if (result != "pending" && !ready) store.edit().clear().apply()
            }
            promise.resolve(data)
        }.addOnFailureListener { promise.reject("E_CHECK", "Google Play is unavailable.") }
    }

    @ReactMethod
    fun play(build: Double, critical: Boolean, promise: Promise) {
        manager.appUpdateInfo.addOnSuccessListener { info ->
            val activity = app.currentActivity
            if (activity == null || activity.isFinishing || activity.isDestroyed ||
                build.toInt() != info.availableVersionCode() || build.toInt() <= BuildConfig.VERSION_CODE) {
                promise.reject("E_CHANGED", "The offered update has changed.")
                return@addOnSuccessListener
            }
            store.edit().clear().putInt("build", build.toInt()).apply()
            if (info.installStatus() == InstallStatus.DOWNLOADED) {
                manager.completeUpdate().addOnSuccessListener { promise.resolve("requested") }
                    .addOnFailureListener { promise.resolve("failed") }
                return@addOnSuccessListener
            }
            val immediate = critical || info.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS
            val type = if (immediate && info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)) {
                AppUpdateType.IMMEDIATE
            } else AppUpdateType.FLEXIBLE
            if (!info.isUpdateTypeAllowed(type)) {
                promise.reject("E_CHANGED", "This installation method is unavailable.")
                return@addOnSuccessListener
            }
            val options = AppUpdateOptions.newBuilder(type).build()
            manager.startUpdateFlow(info, activity, options)
                .addOnSuccessListener { result ->
                    promise.resolve(when (result) {
                        Activity.RESULT_OK -> "requested"
                        Activity.RESULT_CANCELED -> "cancelled"
                        else -> "failed"
                    })
                }
                .addOnFailureListener { promise.resolve("failed") }
        }.addOnFailureListener { promise.reject("E_CHECK", "Google Play is unavailable.") }
    }
}
