package com.awac8989.quanlychitieu.bridge

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import com.awac8989.quanlychitieu.reminder.DailyReminderReceiver
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import java.util.Calendar
import java.util.TimeZone

/**
 * Offline daily evening reminder TurboModule. Uses inexact AlarmManager
 * (`setAndAllowWhileIdle`) so Android 14+ requires no `SCHEDULE_EXACT_ALARM`
 * special permission and zero network access.
 */
class DailyReminderModule(reactContext: ReactApplicationContext) : NativeDailyReminderSpec(reactContext) {

  override fun scheduleDaily(
      hour: Double,
      minute: Double,
      title: String,
      body: String,
      promise: Promise,
  ) {
    try {
      val safeHour = hour.toInt().coerceIn(0, 23)
      val safeMinute = minute.toInt().coerceIn(0, 59)
      val ctx = reactApplicationContext
      ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
          .edit()
          .putBoolean(KEY_ENABLED, true)
          .putInt(KEY_HOUR, safeHour)
          .putInt(KEY_MINUTE, safeMinute)
          .putString(KEY_TITLE, title)
          .putString(KEY_BODY, body)
          .apply()

      scheduleAlarm(ctx, safeHour, safeMinute, title, body)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("REMINDER_ERROR", e.message, e)
    }
  }

  override fun cancelDaily() {
    val ctx = reactApplicationContext
    ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        .edit()
        .putBoolean(KEY_ENABLED, false)
        .apply()
    cancelAlarm(ctx)
  }

  override fun scheduleOneShot(
      id: String,
      triggerAtMillis: Double,
      title: String,
      body: String,
      promise: Promise,
  ) {
    try {
      val trimmedId = id.trim()
      if (trimmedId.isEmpty()) {
        promise.reject("REMINDER_INVALID_ID", "Reminder id must not be blank")
        return
      }
      if (!triggerAtMillis.isFinite()) {
        promise.reject("REMINDER_INVALID_TIME", "Reminder trigger time must be finite")
        return
      }
      val triggerAt = triggerAtMillis.toLong()
      if (triggerAt <= System.currentTimeMillis()) {
        promise.resolve(false)
        return
      }
      val scheduled = scheduleOneShotAlarm(reactApplicationContext, trimmedId, triggerAt, title, body)
      promise.resolve(scheduled)
    } catch (e: Exception) {
      promise.reject("REMINDER_ERROR", e.message, e)
    }
  }

  override fun cancelOneShot(id: String) {
    val trimmedId = id.trim()
    if (trimmedId.isEmpty()) {
      return
    }
    cancelOneShotAlarm(reactApplicationContext, trimmedId)
  }

  companion object {
    const val PREFS_NAME = "quanlychitieu_daily_reminder"
    const val KEY_ENABLED = "enabled"
    const val KEY_HOUR = "hour"
    const val KEY_MINUTE = "minute"
    const val KEY_TITLE = "title"
    const val KEY_BODY = "body"
    const val ONE_SHOT_ACTION_PREFIX = "com.awac8989.quanlychitieu.REMINDER_ONE_SHOT."
    private const val REQUEST_CODE = 2802
    private const val ONE_SHOT_REQUEST_CODE_BASE = 10_000
    private const val ONE_SHOT_REQUEST_CODE_SPAN = 1_000_000

    fun oneShotRequestCode(id: String): Int =
        ONE_SHOT_REQUEST_CODE_BASE + ((id.hashCode() and 0x7fffffff) % ONE_SHOT_REQUEST_CODE_SPAN)

    fun oneShotAction(id: String): String = "$ONE_SHOT_ACTION_PREFIX$id"

    fun isFutureTrigger(triggerAtMillis: Double, nowMillis: Long): Boolean =
        triggerAtMillis.isFinite() && triggerAtMillis.toLong() > nowMillis

    fun computeNextTriggerMillis(
        nowMillis: Long,
        hour: Int,
        minute: Int,
        timeZone: TimeZone = TimeZone.getDefault(),
    ): Long {
      val safeHour = hour.coerceIn(0, 23)
      val safeMinute = minute.coerceIn(0, 59)
      val cal =
          Calendar.getInstance(timeZone).apply {
            timeInMillis = nowMillis
            set(Calendar.HOUR_OF_DAY, safeHour)
            set(Calendar.MINUTE, safeMinute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
          }
      if (cal.timeInMillis <= nowMillis) {
        cal.add(Calendar.DAY_OF_YEAR, 1)
      }
      return cal.timeInMillis
    }

    fun scheduleAlarm(
        context: Context,
        hour: Int,
        minute: Int,
        title: String,
        body: String,
    ) {
      val alarmManager =
          context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
      val pending = buildPendingIntent(context, title, body)
      val triggerAt = computeNextTriggerMillis(System.currentTimeMillis(), hour, minute)
      alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending)
    }

    fun cancelAlarm(context: Context) {
      val alarmManager =
          context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
      val pending = buildPendingIntent(context, "", "")
      alarmManager.cancel(pending)
    }

    fun scheduleOneShotAlarm(
        context: Context,
        id: String,
        triggerAtMillis: Long,
        title: String,
        body: String,
        nowMillis: Long = System.currentTimeMillis(),
    ): Boolean {
      val trimmedId = id.trim()
      if (trimmedId.isEmpty() || triggerAtMillis <= nowMillis) {
        return false
      }
      val alarmManager =
          context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return false
      val pending = buildOneShotPendingIntent(context, trimmedId, title, body) ?: return false
      alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pending)
      return true
    }

    fun cancelOneShotAlarm(context: Context, id: String) {
      val trimmedId = id.trim()
      if (trimmedId.isEmpty()) {
        return
      }
      val alarmManager =
          context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
      val pending =
          buildOneShotPendingIntent(
              context = context,
              id = trimmedId,
              title = "",
              body = "",
              flags = PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
          ) ?: return
      alarmManager.cancel(pending)
      pending.cancel()
    }

    private fun buildPendingIntent(
        context: Context,
        title: String,
        body: String,
    ): PendingIntent {
      val intent =
          Intent(context, DailyReminderReceiver::class.java).apply {
            putExtra(DailyReminderReceiver.EXTRA_MODE, DailyReminderReceiver.MODE_DAILY)
            putExtra(DailyReminderReceiver.EXTRA_TITLE, title)
            putExtra(DailyReminderReceiver.EXTRA_BODY, body)
          }
      return PendingIntent.getBroadcast(
          context,
          REQUEST_CODE,
          intent,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }

    private fun buildOneShotPendingIntent(
        context: Context,
        id: String,
        title: String,
        body: String,
        flags: Int = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    ): PendingIntent? {
      val requestCode = oneShotRequestCode(id)
      val intent =
          Intent(context, DailyReminderReceiver::class.java).apply {
            action = oneShotAction(id)
            putExtra(DailyReminderReceiver.EXTRA_MODE, DailyReminderReceiver.MODE_ONE_SHOT)
            putExtra(DailyReminderReceiver.EXTRA_NOTIFICATION_ID, requestCode)
            putExtra(DailyReminderReceiver.EXTRA_TITLE, title)
            putExtra(DailyReminderReceiver.EXTRA_BODY, body)
          }
      return PendingIntent.getBroadcast(context, requestCode, intent, flags)
    }
  }
}
