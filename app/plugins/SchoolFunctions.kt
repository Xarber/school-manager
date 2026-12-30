// SPDX-License-Identifier: AGPL-3.0-only
package com.xarber.schoolmanager

import android.app.PendingIntent
import android.content.Intent
import android.os.PersistableBundle
import androidx.annotation.RequiresApi
import androidx.appfunctions.AppFunctionDeclaration
import androidx.appfunctions.AppFunctionSerializable
import androidx.appfunctions.AppFunctionService
import androidx.appfunctions.AppFunctionServiceEntryPoint

/** An explicit action the user can launch to continue in School Manager. */
@AppFunctionSerializable(isDescribedByKDoc = true)
data class SchoolDestination(val intentToOpen: PendingIntent)

@RequiresApi(36)
@AppFunctionServiceEntryPoint(
    serviceName = "SchoolAssistantService",
    appFunctionXmlFileName = "school_planner_actions",
)
abstract class SchoolFunctions : AppFunctionService() {
    // Use the same intent as expo-quick-actions. A caller cannot supply a
    // URL, a record ID or an operation to run on another person's behalf.
    private fun destination(code: Int, action: String): SchoolDestination {
        val shortcut = PersistableBundle().apply { putString("id", action) }
        val intent = Intent(this, MainActivity::class.java).apply {
            setAction("expo.modules.quickactions.SHORTCUT")
            putExtra("shortcut_data", shortcut)
        }
        return SchoolDestination(PendingIntent.getActivity(this, code, intent, PendingIntent.FLAG_IMMUTABLE))
    }

    /** Return an action to open the school calendar. No events are read. */
    @AppFunctionDeclaration(isDescribedByKDoc = true)
    fun openSchoolCalendar(): SchoolDestination = destination(701, "calendar")

    /** Open a personal homework draft for the user to fill in and save. */
    @AppFunctionDeclaration(isDescribedByKDoc = true)
    fun draftHomework(): SchoolDestination = destination(702, "homework")

    /** Open a new study session for the user to plan and save. */
    @AppFunctionDeclaration(isDescribedByKDoc = true)
    fun planStudySession(): SchoolDestination = destination(703, "study")

    /** Return an action to open search in School Manager. No results leave the app. */
    @AppFunctionDeclaration(isDescribedByKDoc = true)
    fun openSchoolSearch(): SchoolDestination = destination(704, "search")
}
