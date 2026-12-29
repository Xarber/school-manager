// SPDX-License-Identifier: AGPL-3.0-only
package com.xarber.schoolmanager

import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.view.View
import android.view.ViewTreeObserver
import android.view.WindowManager
import android.view.inspector.WindowInspector

/**
 * Android can keep drawing the resumed activity inside Overview. Opting out
 * of saved task screenshots doesn't cover that live surface.
 */
internal class SchoolTaskPreview(private val main: View) :
    ViewTreeObserver.OnWindowFocusChangeListener, View.OnAttachStateChangeListener {

    private val windows = mutableSetOf<View>()
    private val covers = mutableMapOf<View, ColorDrawable>()
    private val resize = View.OnLayoutChangeListener { view, _, _, _, _, _, _, _, _ ->
        covers[view]?.setBounds(0, 0, view.width, view.height)
    }

    // Let focus move between the activity and one of its dialogs before
    // deciding to cover either. A modal can itself lose focus to Overview.
    private val checkFocus = Runnable {
        if (!main.isAttachedToWindow) return@Runnable
        if (Build.VERSION.SDK_INT >= 29) {
            val owner = (main.layoutParams as? WindowManager.LayoutParams)?.token
            for (view in WindowInspector.getGlobalWindowViews()) {
                val token = (view.layoutParams as? WindowManager.LayoutParams)?.token
                if (view.isAttachedToWindow && ((owner != null && token == owner) ||
                    view.applicationWindowToken == main.windowToken)) {
                    watch(view)
                }
            }
        }

        if (windows.any { it.hasWindowFocus() }) windows.forEach(::uncover)
        else windows.forEach(::cover)
    }

    init {
        watch(main)
    }

    private fun watch(view: View) {
        if (!windows.add(view)) return
        view.addOnAttachStateChangeListener(this)
        if (view.isAttachedToWindow) onViewAttachedToWindow(view)
    }

    override fun onViewAttachedToWindow(view: View) {
        view.viewTreeObserver.addOnWindowFocusChangeListener(this)
    }

    override fun onViewDetachedFromWindow(view: View) {
        if (view === main) main.removeCallbacks(checkFocus)
        view.viewTreeObserver.removeOnWindowFocusChangeListener(this)
        view.removeOnAttachStateChangeListener(this)
        windows.remove(view)
        uncover(view)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        main.removeCallbacks(checkFocus)
        if (hasFocus) windows.forEach(::uncover)
        else main.postOnAnimation(checkFocus)
    }

    private fun cover(view: View) {
        if (view in covers) return
        val mode = view.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        val cover = ColorDrawable(if (mode == Configuration.UI_MODE_NIGHT_YES) Color.BLACK else Color.WHITE)
        cover.setBounds(0, 0, view.width, view.height)
        covers[view] = cover
        view.addOnLayoutChangeListener(resize)
        view.overlay.add(cover)
    }

    private fun uncover(view: View) {
        val cover = covers.remove(view) ?: return
        view.removeOnLayoutChangeListener(resize)
        view.overlay.remove(cover)
    }
}
