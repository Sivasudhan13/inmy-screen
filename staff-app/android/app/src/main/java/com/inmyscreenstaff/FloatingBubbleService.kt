package com.inmyscreenstaff

import android.app.Service
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.IBinder
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.abs

class FloatingBubbleService : Service() {
  private var windowManager: WindowManager? = null
  private var bubbleView: LinearLayout? = null
  private var labelView: TextView? = null
  private var ordersCount = 0
  private var sosCount = 0

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent == null) {
      return START_STICKY
    }
    ordersCount = intent.getIntExtra("ordersCount", 0)
    sosCount = intent.getIntExtra("sosCount", 0)

    ensureBubble()
    updateLabel()
    return START_STICKY
  }

  private fun ensureBubble() {
    if (bubbleView != null) return
    windowManager = getSystemService(WINDOW_SERVICE) as WindowManager

    val layout = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      setPadding(36, 22, 36, 22)
      elevation = 14f
    }

    val text = TextView(this).apply {
      setTextColor(Color.WHITE)
      textSize = 13f
      setTypeface(typeface, android.graphics.Typeface.BOLD)
    }
    layout.addView(text)
    labelView = text
    bubbleView = layout

    val layoutType =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
      else
        @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE

    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      layoutType,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.START
      x = 24
      y = 260
    }

    var initialX = 0
    var initialY = 0
    var initialTouchX = 0f
    var initialTouchY = 0f
    var moved = false

    layout.setOnTouchListener { _: View, event: MotionEvent ->
      when (event.action) {
        MotionEvent.ACTION_DOWN -> {
          initialX = params.x
          initialY = params.y
          initialTouchX = event.rawX
          initialTouchY = event.rawY
          moved = false
          true
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = (event.rawX - initialTouchX).toInt()
          val dy = (event.rawY - initialTouchY).toInt()
          if (abs(dx) > 8 || abs(dy) > 8) moved = true
          params.x = initialX + dx
          params.y = initialY + dy
          windowManager?.updateViewLayout(bubbleView, params)
          true
        }
        MotionEvent.ACTION_UP -> {
          if (!moved) {
            val launch = Intent(this, MainActivity::class.java).apply {
              addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
              putExtra("openTab", if (sosCount > 0) "sos" else "queue")
            }
            startActivity(launch)
          }
          true
        }
        else -> false
      }
    }

    windowManager?.addView(bubbleView, params)
  }

  private fun updateLabel() {
    val bg = GradientDrawable().apply {
      cornerRadius = 60f
      setColor(if (sosCount > 0) Color.parseColor("#C81E2B") else Color.parseColor("#14161A"))
      setStroke(3, Color.parseColor(if (sosCount > 0) "#FCA5A5" else "#C81E2B"))
    }
    bubbleView?.background = bg

    val parts = mutableListOf<String>()
    if (sosCount > 0) parts.add("🚨 SOS: $sosCount")
    if (ordersCount > 0) parts.add("🍿 Orders: $ordersCount")
    if (parts.isEmpty()) parts.add("🟢 IMS Online")
    labelView?.text = parts.joinToString("  •  ")
  }

  private fun removeBubble() {
    bubbleView?.let {
      try {
        windowManager?.removeView(it)
      } catch (_: Exception) {}
    }
    bubbleView = null
    labelView = null
  }

  override fun onDestroy() {
    removeBubble()
    super.onDestroy()
  }
}
