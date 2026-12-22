package com.awac8989.quanlychitieu.bridge

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import com.awac8989.quanlychitieu.reminder.DailyReminderReceiver
import java.util.Calendar
import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf

@RunWith(RobolectricTestRunner::class)
class DailyReminderModuleTest {

  private val utc = TimeZone.getTimeZone("UTC")
  private val context: Context = RuntimeEnvironment.getApplication()

  @Test
  fun schedulesSameDayWhenTargetTimeIsStillInFuture() {
    val now =
        Calendar.getInstance(utc).apply {
          set(2026, Calendar.DECEMBER, 22, 18, 30, 0)
          set(Calendar.MILLISECOND, 0)
        }
    val trigger = DailyReminderModule.computeNextTriggerMillis(now.timeInMillis, 21, 0, utc)
    val result = Calendar.getInstance(utc).apply { timeInMillis = trigger }

    assertEquals(2026, result.get(Calendar.YEAR))
    assertEquals(Calendar.DECEMBER, result.get(Calendar.MONTH))
    assertEquals(22, result.get(Calendar.DAY_OF_MONTH))
    assertEquals(21, result.get(Calendar.HOUR_OF_DAY))
    assertEquals(0, result.get(Calendar.MINUTE))
  }

  @Test
  fun rollsOverToNextDayWhenTargetTimeAlreadyPassed() {
    val now =
        Calendar.getInstance(utc).apply {
          set(2026, Calendar.DECEMBER, 22, 21, 15, 0)
          set(Calendar.MILLISECOND, 0)
        }
    val trigger = DailyReminderModule.computeNextTriggerMillis(now.timeInMillis, 21, 0, utc)
    val result = Calendar.getInstance(utc).apply { timeInMillis = trigger }

    assertEquals(23, result.get(Calendar.DAY_OF_MONTH))
    assertEquals(21, result.get(Calendar.HOUR_OF_DAY))
    assertEquals(0, result.get(Calendar.MINUTE))
  }

  @Test
  fun clampsOutOfRangeHourAndMinuteSafely() {
    val now =
        Calendar.getInstance(utc).apply {
          set(2026, Calendar.DECEMBER, 22, 10, 0, 0)
          set(Calendar.MILLISECOND, 0)
        }
    val trigger = DailyReminderModule.computeNextTriggerMillis(now.timeInMillis, 29, 99, utc)
    val result = Calendar.getInstance(utc).apply { timeInMillis = trigger }

    assertEquals(22, result.get(Calendar.DAY_OF_MONTH))
    assertEquals(23, result.get(Calendar.HOUR_OF_DAY))
    assertEquals(59, result.get(Calendar.MINUTE))
  }

  @Test
  fun oneShotRequestCodeIsDeterministicNonNegativeAndDisjointFromDailyIds() {
    val samples =
        listOf(
            "rem_1",
            "rem_2",
            "debt-reminder-abc-123",
            "polygenelubricants", // hashCode() == Int.MIN_VALUE
            "a",
            "zzzzzzzzzzzzzzzzzzzzzzzz",
            "-1",
        )

    for (id in samples) {
      val first = DailyReminderModule.oneShotRequestCode(id)
      val second = DailyReminderModule.oneShotRequestCode(id)
      assertEquals("requestCode must be deterministic for $id", first, second)
      assertTrue("requestCode must be >= 10_000 for $id (was $first)", first >= 10_000)
      assertTrue("requestCode must be < 1_010_000 for $id (was $first)", first < 1_010_000)
      assertNotEquals(DailyReminderReceiver.NOTIFICATION_ID, first)
      assertNotEquals(2802, first)
    }

    assertNotEquals(
        DailyReminderModule.oneShotRequestCode("rem_1"),
        DailyReminderModule.oneShotRequestCode("rem_2"),
    )
  }

  @Test
  fun validatesOneShotTriggerTimestamps() {
    val now = 1_797_900_000_000L
    assertFalse(DailyReminderModule.isFutureTrigger(Double.NaN, now))
    assertFalse(DailyReminderModule.isFutureTrigger(Double.POSITIVE_INFINITY, now))
    assertFalse(DailyReminderModule.isFutureTrigger(Double.NEGATIVE_INFINITY, now))
    assertFalse(DailyReminderModule.isFutureTrigger((now - 1L).toDouble(), now))
    assertFalse(DailyReminderModule.isFutureTrigger(now.toDouble(), now))
    assertTrue(DailyReminderModule.isFutureTrigger((now + 1_000L).toDouble(), now))
  }

  @Test
  fun schedulesAndCancelsIndependentOneShotAlarms() {
    val alarms = shadowOf(context.getSystemService(AlarmManager::class.java))
    val now = 1_797_900_000_000L
    val triggerA = now + 60_000L
    val triggerB = now + 120_000L

    assertFalse(DailyReminderModule.scheduleOneShotAlarm(context, "  ", triggerA, "T", "B", now))
    assertFalse(DailyReminderModule.scheduleOneShotAlarm(context, "rem_past", now, "T", "B", now))
    assertEquals(0, alarms.scheduledAlarms.size)

    assertTrue(
        DailyReminderModule.scheduleOneShotAlarm(
            context,
            "rem_a",
            triggerA,
            "Nhắc đòi nợ Nam",
            "Thu 500.000đ từ Nam",
            now,
        ),
    )
    assertTrue(
        DailyReminderModule.scheduleOneShotAlarm(
            context,
            "rem_b",
            triggerB,
            "Nhắc trả nợ Dũng",
            "Trả 300.000đ cho Dũng",
            now,
        ),
    )
    assertEquals(2, alarms.scheduledAlarms.size)

    val alarmA = alarms.scheduledAlarms.first { it.getTriggerAtMs() == triggerA }
    assertEquals(AlarmManager.RTC_WAKEUP, alarmA.getType())
    assertTrue(alarmA.isAllowWhileIdle())
    @Suppress("DEPRECATION")
    val intentA = shadowOf(alarmA.operation).savedIntent
    assertEquals(DailyReminderReceiver::class.java.name, intentA.component?.className)
    assertEquals("com.awac8989.quanlychitieu.REMINDER_ONE_SHOT.rem_a", intentA.action)
    assertEquals(
        DailyReminderReceiver.MODE_ONE_SHOT,
        intentA.getStringExtra(DailyReminderReceiver.EXTRA_MODE),
    )
    assertEquals(
        DailyReminderModule.oneShotRequestCode("rem_a"),
        intentA.getIntExtra(DailyReminderReceiver.EXTRA_NOTIFICATION_ID, -1),
    )
    assertEquals("Nhắc đòi nợ Nam", intentA.getStringExtra(DailyReminderReceiver.EXTRA_TITLE))
    assertEquals("Thu 500.000đ từ Nam", intentA.getStringExtra(DailyReminderReceiver.EXTRA_BODY))

    DailyReminderModule.cancelOneShotAlarm(context, "rem_a")
    assertEquals(1, alarms.scheduledAlarms.size)
    assertEquals(triggerB, alarms.scheduledAlarms.single().getTriggerAtMs())

    // Canceling a non-existent or blank id is a safe no-op.
    DailyReminderModule.cancelOneShotAlarm(context, "rem_missing")
    DailyReminderModule.cancelOneShotAlarm(context, "   ")
    assertEquals(1, alarms.scheduledAlarms.size)
  }

  @Test
  fun receiverPostsOneShotOnDebtChannelEvenWhenDailyDisabledWithoutRescheduling() {
    shadowOf(RuntimeEnvironment.getApplication())
        .grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
    val notificationManager = context.getSystemService(NotificationManager::class.java)
    val shadowNotifications = shadowOf(notificationManager)
    val alarms = shadowOf(context.getSystemService(AlarmManager::class.java))

    context
        .getSharedPreferences(DailyReminderModule.PREFS_NAME, Context.MODE_PRIVATE)
        .edit()
        .putBoolean(DailyReminderModule.KEY_ENABLED, false)
        .apply()

    val notifId = DailyReminderModule.oneShotRequestCode("debt_42")
    val intent =
        Intent(context, DailyReminderReceiver::class.java).apply {
          action = DailyReminderModule.oneShotAction("debt_42")
          putExtra(DailyReminderReceiver.EXTRA_MODE, DailyReminderReceiver.MODE_ONE_SHOT)
          putExtra(DailyReminderReceiver.EXTRA_NOTIFICATION_ID, notifId)
          putExtra(DailyReminderReceiver.EXTRA_TITLE, "Nhắc đòi nợ Huy")
          putExtra(DailyReminderReceiver.EXTRA_BODY, "Huy vay 1.000.000đ đến hạn cuối tháng")
        }

    DailyReminderReceiver().onReceive(context, intent)

    val posted = shadowNotifications.getNotification(notifId)
    assertNotNull("Expected one-shot notification to be posted", posted)
    assertEquals(DailyReminderReceiver.DEBT_CHANNEL_ID, posted.channelId)
    assertEquals(
        "Nhắc đòi nợ Huy",
        posted.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString(),
    )
    assertEquals(
        "Huy vay 1.000.000đ đến hạn cuối tháng",
        posted.extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString(),
    )
    val channel = notificationManager.getNotificationChannel(DailyReminderReceiver.DEBT_CHANNEL_ID)
    assertNotNull(channel)
    assertEquals("Nhắc lịch công nợ", channel.name.toString())
    assertEquals("One-shot reminder must not reschedule daily alarm", 0, alarms.scheduledAlarms.size)
  }

  @Test
  fun receiverGatesOneShotOnPostNotificationsPermission() {
    val notificationManager = context.getSystemService(NotificationManager::class.java)
    val shadowNotifications = shadowOf(notificationManager)

    val notifId = DailyReminderModule.oneShotRequestCode("debt_denied")
    val intent =
        Intent(context, DailyReminderReceiver::class.java).apply {
          putExtra(DailyReminderReceiver.EXTRA_MODE, DailyReminderReceiver.MODE_ONE_SHOT)
          putExtra(DailyReminderReceiver.EXTRA_NOTIFICATION_ID, notifId)
          putExtra(DailyReminderReceiver.EXTRA_TITLE, "Nhắc trả nợ Dũng")
          putExtra(DailyReminderReceiver.EXTRA_BODY, "Trả 500.000đ cho Dũng")
        }

    DailyReminderReceiver().onReceive(context, intent)

    assertEquals(0, shadowNotifications.size())
  }

  @Test
  fun receiverPreservesDailyBehaviorWhenModeOmittedOrDaily() {
    shadowOf(RuntimeEnvironment.getApplication())
        .grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
    val notificationManager = context.getSystemService(NotificationManager::class.java)
    val shadowNotifications = shadowOf(notificationManager)
    val alarms = shadowOf(context.getSystemService(AlarmManager::class.java))

    context
        .getSharedPreferences(DailyReminderModule.PREFS_NAME, Context.MODE_PRIVATE)
        .edit()
        .putBoolean(DailyReminderModule.KEY_ENABLED, true)
        .putInt(DailyReminderModule.KEY_HOUR, 21)
        .putInt(DailyReminderModule.KEY_MINUTE, 0)
        .apply()

    // Legacy daily intent without EXTRA_MODE defaults to MODE_DAILY.
    val intent =
        Intent(context, DailyReminderReceiver::class.java).apply {
          putExtra(DailyReminderReceiver.EXTRA_TITLE, "Ghi chi tiêu")
          putExtra(DailyReminderReceiver.EXTRA_BODY, "Đừng quên ghi lại hôm nay")
        }

    DailyReminderReceiver().onReceive(context, intent)

    val posted = shadowNotifications.getNotification(DailyReminderReceiver.NOTIFICATION_ID)
    assertNotNull("Expected daily notification to be posted", posted)
    assertEquals(DailyReminderReceiver.CHANNEL_ID, posted.channelId)
    assertEquals("Daily reminder must reschedule next day", 1, alarms.scheduledAlarms.size)
  }
}
