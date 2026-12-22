package com.awac8989.quanlychitieu.reminder

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.awac8989.quanlychitieu.MainActivity
import com.awac8989.quanlychitieu.R
import com.awac8989.quanlychitieu.bridge.DailyReminderModule

/**
 * Handles offline local reminder broadcasts scheduled via
 * AlarmManager.setAndAllowWhileIdle: daily evening reminders (which reschedule
 * for the next day) and one-shot debt reminders (independent channel and ID).
 */
class DailyReminderReceiver : BroadcastReceiver() {

  override fun onReceive(context: Context, intent: Intent) {
    val mode = intent.getStringExtra(EXTRA_MODE) ?: MODE_DAILY
    if (mode == MODE_ONE_SHOT) {
      handleOneShot(context, intent)
    } else {
      handleDaily(context, intent)
    }
  }

  private fun handleDaily(context: Context, intent: Intent) {
    val prefs = context.getSharedPreferences(DailyReminderModule.PREFS_NAME, Context.MODE_PRIVATE)
    if (!prefs.getBoolean(DailyReminderModule.KEY_ENABLED, false)) {
      return
    }

    val hour = prefs.getInt(DailyReminderModule.KEY_HOUR, 21)
    val minute = prefs.getInt(DailyReminderModule.KEY_MINUTE, 0)
    val title =
        intent.getStringExtra(EXTRA_TITLE)
            ?: prefs.getString(DailyReminderModule.KEY_TITLE, DEFAULT_TITLE)
            ?: DEFAULT_TITLE
    val body =
        intent.getStringExtra(EXTRA_BODY)
            ?: prefs.getString(DailyReminderModule.KEY_BODY, DEFAULT_BODY)
            ?: DEFAULT_BODY

    postNotificationIfPermitted(
        context = context,
        channelId = CHANNEL_ID,
        channelName = DAILY_CHANNEL_NAME,
        channelDescription = DAILY_CHANNEL_DESCRIPTION,
        notificationId = NOTIFICATION_ID,
        title = title,
        body = body,
        useBigTextStyle = false,
    )
    // Schedule tomorrow's reminder strictly offline.
    DailyReminderModule.scheduleAlarm(context, hour, minute, title, body)
  }

  private fun handleOneShot(context: Context, intent: Intent) {
    val title =
        intent.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: DEFAULT_ONE_SHOT_TITLE
    val body =
        intent.getStringExtra(EXTRA_BODY)?.takeIf { it.isNotBlank() } ?: DEFAULT_ONE_SHOT_BODY
    val notificationId =
        intent.getIntExtra(EXTRA_NOTIFICATION_ID, DEFAULT_ONE_SHOT_NOTIFICATION_ID)

    postNotificationIfPermitted(
        context = context,
        channelId = DEBT_CHANNEL_ID,
        channelName = DEBT_CHANNEL_NAME,
        channelDescription = DEBT_CHANNEL_DESCRIPTION,
        notificationId = notificationId,
        title = title,
        body = body,
        useBigTextStyle = true,
    )
  }

  private fun postNotificationIfPermitted(
      context: Context,
      channelId: String,
      channelName: String,
      channelDescription: String,
      notificationId: Int,
      title: String,
      body: String,
      useBigTextStyle: Boolean,
  ) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      val granted =
          ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
              PackageManager.PERMISSION_GRANTED
      if (!granted) {
        return
      }
    }

    val manager =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel =
          NotificationChannel(
                  channelId,
                  channelName,
                  NotificationManager.IMPORTANCE_DEFAULT,
              )
              .apply { description = channelDescription }
      manager.createNotificationChannel(channel)
    }

    val launchIntent =
        Intent(context, MainActivity::class.java).apply {
          flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
    val contentIntent =
        PendingIntent.getActivity(
            context,
            notificationId,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    val builder =
        NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.drawable.ic_tile_add)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setContentIntent(contentIntent)

    if (useBigTextStyle) {
      builder.setStyle(NotificationCompat.BigTextStyle().bigText(body))
    }

    manager.notify(notificationId, builder.build())
  }

  companion object {
    const val CHANNEL_ID = "daily_expense_reminder"
    const val DEBT_CHANNEL_ID = "debt_reminder"
    const val NOTIFICATION_ID = 2801
    const val DEFAULT_ONE_SHOT_NOTIFICATION_ID = 9999
    const val EXTRA_MODE = "reminder_mode"
    const val MODE_DAILY = "daily"
    const val MODE_ONE_SHOT = "one_shot"
    const val EXTRA_NOTIFICATION_ID = "notification_id"
    const val EXTRA_TITLE = "reminder_title"
    const val EXTRA_BODY = "reminder_body"
    private const val DAILY_CHANNEL_NAME = "Nhắc ghi chi tiêu hàng ngày"
    private const val DAILY_CHANNEL_DESCRIPTION = "Thông báo nhắc nhẹ 100% offline mỗi tối"
    private const val DEBT_CHANNEL_NAME = "Nhắc lịch công nợ"
    private const val DEBT_CHANNEL_DESCRIPTION =
        "Thông báo nhắc lịch thu nợ và trả nợ 100% offline"
    private const val DEFAULT_TITLE = "Ghi chép chi tiêu hôm nay"
    private const val DEFAULT_BODY = "Bạn có khoản chi nào hôm nay chưa ghi lại không?"
    private const val DEFAULT_ONE_SHOT_TITLE = "Nhắc lịch công nợ"
    private const val DEFAULT_ONE_SHOT_BODY = "Bạn có lịch công nợ cần xử lý"
  }
}
