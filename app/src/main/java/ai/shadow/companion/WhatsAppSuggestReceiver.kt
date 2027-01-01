package ai.shadow.companion

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class WhatsAppSuggestReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != ACTION_SEND) return
        val key = intent.getStringExtra("key") ?: return
        val reply = intent.getStringExtra("reply") ?: return
        val sbn = WhatsAppReplyHandler.pendingSuggestions.remove(key) ?: return
        WhatsAppReplyHandler.sendPending(context.applicationContext, sbn, reply)
    }

    companion object {
        const val ACTION_SEND = "ai.shadow.companion.WA_SUGGEST_SEND"
    }
}
