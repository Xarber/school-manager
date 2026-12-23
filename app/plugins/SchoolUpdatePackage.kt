// SPDX-License-Identifier: AGPL-3.0-only
package com.xarber.schoolmanager

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

// The config plugin includes exactly one implementation in the binary.
class SchoolUpdatePackage : BaseReactPackage() {
    override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
        if (name == "SchoolUpdate") SchoolUpdate(reactContext) else null

    override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
        mapOf("SchoolUpdate" to ReactModuleInfo(
            "SchoolUpdate", SchoolUpdate::class.java.name, false, false, false, false
        ))
    }
}
