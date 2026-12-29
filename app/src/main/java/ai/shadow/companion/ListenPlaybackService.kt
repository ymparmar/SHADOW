package ai.shadow.companion

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.IBinder
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

class ListenPlaybackService : Service(), TextToSpeech.OnInitListener {
    private var tts: TextToSpeech? = null
    private var ready = false
    private var pendingText: String? = null
    private var rate = 1.0f
    private var voiceName = ""

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
        ensureChannel()
        tts = TextToSpeech(this, this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(NOTIFY_ID, notification(intent?.getStringExtra(EXTRA_TITLE) ?: "SHADOW Listen"))
        when (intent?.action) {
            ACTION_SPEAK -> {
                rate = intent.getStringExtra(EXTRA_RATE)?.toFloatOrNull() ?: 1.0f
                voiceName = intent.getStringExtra(EXTRA_VOICE).orEmpty()
                speak(intent.getStringExtra(EXTRA_TEXT).orEmpty())
            }
            ACTION_PAUSE, ACTION_STOP -> {
                tts?.stop()
                if (intent.action == ACTION_STOP) {
                    stopForeground(STOP_FOREGROUND_REMOVE)
                    stopSelf()
                }
            }
            ACTION_RATE -> {
                rate = intent.getStringExtra(EXTRA_RATE)?.toFloatOrNull() ?: rate
                tts?.setSpeechRate(rate)
            }
        }
        return START_STICKY
    }

    override fun onInit(status: Int) {
        ready = status == TextToSpeech.SUCCESS
        if (!ready) {
            MainActivity.notifyListen("error")
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return
        }
        tts?.language = Locale("en", "IN")
        tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {
                MainActivity.notifyListen("start")
            }
            override fun onDone(utteranceId: String?) {
                MainActivity.notifyListen("end")
            }
            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
                MainActivity.notifyListen("error")
            }
        })
        pendingText?.let { speak(it) }
        pendingText = null
    }

    override fun onDestroy() {
        tts?.stop()
        tts?.shutdown()
        if (instance === this) instance = null
        super.onDestroy()
    }

    fun voicesJson(): String {
        val array = JSONArray()
        val voices = tts?.voices ?: emptySet()
        for (voice in voices) {
            array.put(
                JSONObject()
                    .put("name", voice.name)
                    .put("lang", voice.locale?.toLanguageTag() ?: "")
                    .put("source", "android")
            )
        }
        return array.toString()
    }

    private fun speak(text: String) {
        if (text.isBlank()) return
        if (!ready) {
            pendingText = text
            return
        }
        applyVoice()
        tts?.setSpeechRate(rate.coerceIn(0.75f, 2.0f))
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "shadow-listen")
    }

    private fun applyVoice() {
        val engine = tts ?: return
        if (voiceName.isBlank()) return
        val match: Voice = engine.voices?.firstOrNull { it.name == voiceName } ?: return
        engine.voice = match
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL, "SHADOW Listen", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Background read-aloud playback"
                setSound(null, null)
            }
        )
    }

    private fun notification(title: String): Notification {
        val launch = PendingIntent.getActivity(
            this,
            79,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_shadow)
            .setContentTitle(title.take(80))
            .setContentText("Read-aloud is playing")
            .setOngoing(true)
            .addAction(0, "Stop", PendingIntent.getService(this, 7902, Intent(this, ListenPlaybackService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            .setContentIntent(launch)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .build()
    }

    companion object {
        const val CHANNEL = "shadow_listen_v79"
        const val NOTIFY_ID = 7901
        const val ACTION_SPEAK = "ai.shadow.companion.LISTEN_SPEAK"
        const val ACTION_PAUSE = "ai.shadow.companion.LISTEN_PAUSE"
        const val ACTION_STOP = "ai.shadow.companion.LISTEN_STOP"
        const val ACTION_RATE = "ai.shadow.companion.LISTEN_RATE"
        const val EXTRA_TEXT = "text"
        const val EXTRA_RATE = "rate"
        const val EXTRA_VOICE = "voice"
        const val EXTRA_TITLE = "title"

        @Volatile
        var instance: ListenPlaybackService? = null
    }
}
