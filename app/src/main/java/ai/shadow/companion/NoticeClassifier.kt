package ai.shadow.companion

object NoticeClassifier {
    data class Result(
        val keep: Boolean,
        val kind: String,
        val title: String,
        val body: String,
        val reason: String
    )

    private val otp = Regex("\\b(otp|one[\\s-]?time password|verification code|login code|do not share|don't share)\\b", RegexOption.IGNORE_CASE)
    private val promo = Regex("\\b(sale|% ?off|cashback|offer|win a|lucky draw|unsubscribe|promo|discount|limited time|upgrade now)\\b", RegexOption.IGNORE_CASE)
    private val money = Regex("\\b(debited|credited|upi|paid|received|spent|withdrawn|a/c|account|imps|neft|rs\\.?|inr|₹)\\b", RegexOption.IGNORE_CASE)
    private val bill = Regex("\\b(bill|due|invoice|electricity|postpaid|recharge due|payment due|overdue)\\b", RegexOption.IGNORE_CASE)
    private val delivery = Regex("\\b(out for delivery|delivered|shipped|courier|arriving|dispatched|order update)\\b", RegexOption.IGNORE_CASE)
    private val calendar = Regex("\\b(meeting|calendar|appointment|event starts)\\b", RegexOption.IGNORE_CASE)
    private val work = Regex("\\b(meeting|invoice|deadline|interview|action required|please review|standup)\\b", RegexOption.IGNORE_CASE)
    private val mail = Regex("gmail|outlook|google\\.android\\.gm|office\\.outlook", RegexOption.IGNORE_CASE)
    private val jobNoise = Regex("\\b(job alert|jobs? for you|recommended jobs?|jobs? you may like|new jobs? match|you appeared in|recent searches|people viewed|hiring now|apply now to|top companies are hiring|job recommendations?)\\b", RegexOption.IGNORE_CASE)
    private val jobKeep = Regex("\\b(application (?:for|submitted|received|incomplete|sent)|applied successfully|submitted successfully|shortlisted|assessment|interview|job offer|offer letter|extending a (?:job )?offer|not moving forward|unfortunately|rejected|rejection|recruiter|आवेदन|इंटरव्यू|साक्षात्कार|शॉर्टलिस्ट|नौकरी का ऑफर|अस्वीकार)\\b", RegexOption.IGNORE_CASE)

    fun looksLikeOtp(text: String): Boolean = otp.containsMatchIn(text)

    fun redact(text: String): String {
        return text.replace(Regex("\\b(otp|code)\\s*(is|:)?\\s*\\d{4,8}\\b", RegexOption.IGNORE_CASE), "$1 [code removed]")
    }

    fun classify(title: String, body: String, packageName: String, senderCount: Int): Result {
        val text = "$title $body".trim()
        if (text.isBlank()) return Result(false, "empty", "", "", "empty")
        if (looksLikeOtp(text)) return Result(false, "otp", "", "", "otp")
        if (!jobNoise.containsMatchIn(text) && jobKeep.containsMatchIn(text)) {
            return Result(true, "job", redact(title).take(120), redact(body).take(280), "Job application update")
        }
        if (promo.containsMatchIn(text)) return Result(false, "promo", "", "", "promo")
        val safeTitle = redact(title).take(120)
        val safeBody = redact(body).take(280)
        if (money.containsMatchIn(text)) return Result(true, "money", safeTitle, safeBody, "Bank or UPI movement")
        if (bill.containsMatchIn(text)) return Result(true, "bill", safeTitle, safeBody, "Bill or due date")
        if (delivery.containsMatchIn(text)) return Result(true, "delivery", safeTitle, safeBody, "Delivery update")
        if (calendar.containsMatchIn(text) || packageName.contains("calendar", ignoreCase = true)) {
            return Result(true, "calendar", safeTitle, safeBody, "Calendar")
        }
        if (senderCount >= 3) return Result(true, "message", safeTitle, safeBody, "Frequent contact")
        if (mail.containsMatchIn(packageName) && work.containsMatchIn(text)) {
            return Result(true, "work", safeTitle, safeBody, "Work mail")
        }
        return Result(false, "other", "", "", "not important")
    }
}
