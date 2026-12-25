// SPDX-License-Identifier: AGPL-3.0-only
package com.xarber.schoolmanager

import android.content.ComponentName
import android.content.pm.PackageManager
import android.os.Build
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

class SchoolLauncherPackage : BaseReactPackage() {
    override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
        if (name == "SchoolLauncher") SchoolLauncher(reactContext) else null

    override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
        mapOf("SchoolLauncher" to ReactModuleInfo(
            "SchoolLauncher", SchoolLauncher::class.java.name, false, false, false, false
        ))
    }
}

class SchoolLauncher(private val app: ReactApplicationContext) : ReactContextBaseJavaModule(app) {
    override fun getName() = "SchoolLauncher"

    private val aliases = listOf("IconDefault", "IconExams", "IconRainbow", "IconRedgradient")

    @ReactMethod
    fun select(name: String?, promise: Promise) {
        try {
            val selected = name ?: "IconDefault"
            require(selected in aliases)
            val manager = app.packageManager
            val main = ComponentName(app, MainActivity::class.java)
            val changes = mutableListOf<Pair<ComponentName, Int>>()

            // Earlier versions disabled the main activity itself. It now owns
            // all app links and never appears in the launcher on its own.
            if (manager.getComponentEnabledSetting(main) == PackageManager.COMPONENT_ENABLED_STATE_DISABLED) {
                changes.add(main to PackageManager.COMPONENT_ENABLED_STATE_DEFAULT)
            }

            // The component that launched this Activity can be several theme
            // changes out of date. Read each alias from the package manager.
            for (alias in aliases.sortedByDescending { it == selected }) {
                val component = ComponentName(app.packageName, main.className + alias)
                val enabled = when (manager.getComponentEnabledSetting(component)) {
                    PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> alias == "IconDefault"
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
                    else -> false
                }
                if (enabled == (alias == selected)) continue
                val desired = if (alias == selected) PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                    else PackageManager.COMPONENT_ENABLED_STATE_DISABLED
                changes.add(component to desired)
            }
            if (changes.isNotEmpty()) {
                val flags = PackageManager.DONT_KILL_APP
                if (Build.VERSION.SDK_INT >= 33) {
                    manager.setComponentEnabledSettings(changes.map { (component, state) ->
                        PackageManager.ComponentEnabledSetting(component, state, flags)
                    })
                } else {
                    // Enable the destination first so an interruption never
                    // leaves a phone without a launcher entry.
                    for ((component, state) in changes) manager.setComponentEnabledSetting(component, state, flags)
                }
            }
            promise.resolve(name)
        } catch (error: Exception) {
            promise.reject("E_ICON", "Could not update the launcher icon.", error)
        }
    }
}
