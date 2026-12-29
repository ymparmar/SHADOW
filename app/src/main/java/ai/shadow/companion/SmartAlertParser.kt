package ai.shadow.companion

import java.time.LocalDate
import java.time.Month
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.regex.Pattern

object SmartAlertParser {
    data class Parsed(
        val service: String,
        val category: String,
        val urgency: String,
        val amount: String?,
        val dueDate: String?,
        val title: String,
        val body: String,
        val sourcePackage: String,
        val timestamp: Long,
        val dedupeKey: String
    )

    val SOURCE_BY_PACKAGE: Map<String, String> = mapOf(
        "com.google.android.gm" to "Gmail",
        "com.microsoft.office.outlook" to "Outlook",
        "com.google.android.apps.messaging" to "SMS",
        "com.samsung.android.messaging" to "SMS",
        "com.android.mms" to "SMS",
        "com.android.messaging" to "SMS",
        "com.truecaller" to "Truecaller",
        "com.android.vending" to "Google Play",
        "com.google.android.apps.walletnfcrel" to "Google Wallet",
        "com.vodafone.mva" to "Vi",
        "com.mventus.selfcare.activity" to "Vi",
        "com.jio.myjio" to "Jio",
        "com.jio.media.ondemand" to "JioCinema",
        "com.myairtelapp" to "Airtel",
        "com.bsnl.selfcare" to "BSNL",
        "com.airtel.tv" to "Airtel Xstream",
        "com.netflix.mediaclient" to "Netflix",
        "com.hotstar.android" to "Hotstar",
        "in.startv.hotstar" to "Hotstar",
        "com.amazon.avod.thirdpartyclient" to "Prime Video",
        "com.amazon.mShop.android.shopping" to "Amazon",
        "com.spotify.music" to "Spotify",
        "com.twitter.android" to "X",
        "com.google.android.youtube" to "YouTube",
        "com.snapwork.hdfc" to "HDFC",
        "com.hdfcbank.payzapp" to "HDFC",
        "com.sbi.lotusintouch" to "SBI",
        "com.csam.icici.bank.imobile" to "ICICI",
        "com.axis.mobile" to "Axis",
        "com.msf.kbank.mobile" to "Kotak",
        "com.dreamplug.androidapp" to "CRED",
        "com.google.android.apps.nbu.paisa.user" to "GPay",
        "com.phonepe.app" to "PhonePe",
        "net.one97.paytm" to "Paytm"
    )

    private val SERVICE_PATTERNS = listOf(
        "X Premium" to Pattern.compile("\\b(x premium|twitter blue|x\\.com premium)\\b", Pattern.CASE_INSENSITIVE),
        "Netflix" to Pattern.compile("\\bnetflix\\b", Pattern.CASE_INSENSITIVE),
        "Vi Postpaid" to Pattern.compile("\\b(vi postpaid|vodafone idea|\\bvi\\b.{0,24}bill|postpaid bill)\\b", Pattern.CASE_INSENSITIVE),
        "Jio" to Pattern.compile("\\b(jio|reliance jio)\\b", Pattern.CASE_INSENSITIVE),
        "Airtel" to Pattern.compile("\\bairtel\\b", Pattern.CASE_INSENSITIVE),
        "Google Play" to Pattern.compile("\\b(google play|play store)\\b", Pattern.CASE_INSENSITIVE),
        "Hotstar" to Pattern.compile("\\b(hotstar|disney\\+? hotstar)\\b", Pattern.CASE_INSENSITIVE),
        "Prime Video" to Pattern.compile("\\b(prime video|amazon prime)\\b", Pattern.CASE_INSENSITIVE),
        "Spotify" to Pattern.compile("\\bspotify\\b", Pattern.CASE_INSENSITIVE),
        "YouTube Premium" to Pattern.compile("\\byoutube premium\\b", Pattern.CASE_INSENSITIVE),
        "CRED" to Pattern.compile("\\bcred\\b", Pattern.CASE_INSENSITIVE),
        "BSNL" to Pattern.compile("\\bbsnl\\b", Pattern.CASE_INSENSITIVE)
    )

    private val OTP = Pattern.compile(
        "\\b(otp|one[\\s-]?time password|verification code|do not share|don't share|login code)\\b",
        Pattern.CASE_INSENSITIVE
    )
    private val PROMO = Pattern.compile(
        "\\b(roaming plan|upgrade now|cashback|off on|%\\s*off|sale|win a|lucky draw|flat\\s+\\d+%|limited offer)\\b",
        Pattern.CASE_INSENSITIVE
    )
    private val FAILED = Pattern.compile(
        "payment failed|payment declined|action needed:\\s*update payment|account on hold|" +
            "subscription suspended|will be cancelled|will be canceled|could not be processed|" +
            "couldn't be processed|unable to process|card declined|billing problem",
        Pattern.CASE_INSENSITIVE
    )
    private val RENEWAL = Pattern.compile(
        "auto-renew|auto renew|will be automatically charged|renews on|free trial ends|" +
            "trial ending|subscription purchase|subscription will renew|membership renew",
        Pattern.CASE_INSENSITIVE
    )
    private val EMAIL_PACKAGES = setOf("com.google.android.gm", "com.microsoft.office.outlook")
    private val SOCIAL_PACKAGES = setOf("com.twitter.android")
    private val EMAIL_IMPORTANT = Pattern.compile(
        "invoice|payment|due|interview|offer letter|deadline|urgent|ticket|booking|order|delivered|statement|otp is not|verify your|security alert|password",
        Pattern.CASE_INSENSITIVE
    )
    private val TELECOM = Pattern.compile(
        "([0-9]{1,3})\\s*%\\s*(?:of\\s+)?(?:daily\\s+)?data\\s+used|data\\s+exhausted|plan expires on|" +
            "validity ends|recharge successful|daily data used|high speed data(?: is)? over",
        Pattern.CASE_INSENSITIVE
    )
    private val USAGE_PCT = Pattern.compile("([0-9]{1,3})\\s*%\\s*(?:of\\s+)?(?:daily\\s+)?data", Pattern.CASE_INSENSITIVE)
    private val BILL = Pattern.compile(
        "bill due|payment will be due|due on|due date|overdue|late payment charges|late fee|" +
            "credit card bill|emi due|minimum amount due|amount due|pay by|payment due",
        Pattern.CASE_INSENSITIVE
    )
    private val CRITICAL_BILL = Pattern.compile(
        "\\b(overdue|late payment charges|late fee|account on hold|will be cancelled|will be canceled)\\b",
        Pattern.CASE_INSENSITIVE
    )
    private val AMOUNT = Pattern.compile(
        "(?:(?:rs\\.?|inr|₹)\\s*([0-9]+(?:,[0-9]{2,3})*(?:\\.[0-9]{1,2})?))|(?:([0-9]+(?:,[0-9]{2,3})*(?:\\.[0-9]{1,2})?)\\s*(?:rs\\.?|inr|₹))",
        Pattern.CASE_INSENSITIVE
    )
    private val ISO_DATE = Pattern.compile("\\b(20\\d{2})-(\\d{2})-(\\d{2})\\b")
    private val DMY_DATE = Pattern.compile("\\b(\\d{1,2})[/-](\\d{1,2})[/-](20\\d{2}|\\d{2})\\b")
    private val NAMED_DATE = Pattern.compile(
        "\\b(\\d{1,2})(?:st|nd|rd|th)?[-\\s]+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)[-\\s,]+(20\\d{2})?\\b",
        Pattern.CASE_INSENSITIVE
    )
    private val NAMED_DATE_MDY = Pattern.compile(
        "\\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*,?\\s*(20\\d{2})?\\b",
        Pattern.CASE_INSENSITIVE
    )

    fun watchedPackage(packageName: String?): Boolean {
        if (packageName.isNullOrBlank()) return false
        if (packageName == "ai.shadow.companion") return false
        return SOURCE_BY_PACKAGE.containsKey(packageName)
    }

    fun parse(
        title: String?,
        body: String?,
        packageName: String?,
        timestamp: Long,
        today: LocalDate = LocalDate.now(IstCalendar.ZONE)
    ): Parsed? {
        val cleanTitle = title?.replace('\u00a0', ' ')?.trim().orEmpty()
        val cleanBody = body?.replace('\u00a0', ' ')?.replace('\n', ' ')?.trim().orEmpty()
        val combined = listOf(cleanTitle, cleanBody).filter { it.isNotBlank() }.joinToString(" · ")
        if (combined.isBlank()) return null
        if (OTP.matcher(combined).find()) return null

        val failed = FAILED.matcher(combined).find()
        val renewal = RENEWAL.matcher(combined).find()
        val bill = BILL.matcher(combined).find()
        val telecom = TELECOM.matcher(combined).find()
        val pkgName = packageName.orEmpty()
        val email = EMAIL_PACKAGES.contains(pkgName) && EMAIL_IMPORTANT.matcher(combined).find()
        val social = SOCIAL_PACKAGES.contains(pkgName) && combined.length >= 8
        if (!failed && !renewal && !bill && !telecom && !email && !social) return null
        if (PROMO.matcher(combined).find() && !failed && !CRITICAL_BILL.matcher(combined).find() && !telecom && !email && !social) return null

        val category = when {
            failed -> "payment_failed"
            telecom && !bill -> "telecom_usage"
            bill -> "bill_due"
            email -> "email_alert"
            social -> "social_alert"
            else -> "subscription_renewal"
        }
        val dueDate = extractDueDate(combined, today)
        val usagePct = USAGE_PCT.matcher(combined).let { if (it.find()) it.group(1)?.toIntOrNull() else null }
        val urgency = when {
            failed || CRITICAL_BILL.matcher(combined).find() -> "critical"
            usagePct != null && usagePct >= 90 -> "critical"
            dueDate != null && daysUntil(dueDate, today) <= 3 -> "critical"
            telecom && combined.contains("recharge successful", ignoreCase = true) -> "info"
            else -> "upcoming"
        }
        val pkg = packageName.orEmpty()
        val service = detectService(combined, pkg)
        val amount = extractAmount(combined)
        val dedupeKey = listOf(
            category,
            service.lowercase(Locale.US),
            amount.orEmpty(),
            dueDate.orEmpty(),
            cleanTitle.lowercase(Locale.US).take(48)
        ).joinToString("|")

        return Parsed(
            service = service,
            category = category,
            urgency = urgency,
            amount = amount,
            dueDate = dueDate,
            title = cleanTitle.ifBlank { service },
            body = cleanBody.ifBlank { combined }.take(280),
            sourcePackage = pkg,
            timestamp = timestamp,
            dedupeKey = dedupeKey
        )
    }

    fun extractAmount(text: String): String? {
        val matcher = AMOUNT.matcher(text)
        if (!matcher.find()) return null
        val matched = (matcher.group(1) ?: matcher.group(2) ?: return null)
        val value = matched.replace(",", "").toDoubleOrNull() ?: return null
        if (value <= 0.0) return null
        return "₹$matched"
    }

    fun extractDueDate(text: String, today: LocalDate = LocalDate.now(IstCalendar.ZONE)): String? {
        val iso = ISO_DATE.matcher(text)
        if (iso.find()) {
            return runCatching {
                LocalDate.of(iso.group(1)!!.toInt(), iso.group(2)!!.toInt(), iso.group(3)!!.toInt()).toString()
            }.getOrNull()
        }
        val named = NAMED_DATE.matcher(text)
        if (named.find()) {
            val day = named.group(1)!!.toInt()
            val month = monthOf(named.group(2) ?: "") ?: return null
            val year = named.group(3)?.toInt() ?: inferYear(month, day, today)
            return runCatching { LocalDate.of(year, month, day).toString() }.getOrNull()
        }
        val mdy = NAMED_DATE_MDY.matcher(text)
        if (mdy.find()) {
            val month = monthOf(mdy.group(1) ?: "") ?: return null
            val day = mdy.group(2)!!.toInt()
            val year = mdy.group(3)?.toInt() ?: inferYear(month, day, today)
            return runCatching { LocalDate.of(year, month, day).toString() }.getOrNull()
        }
        val dmy = DMY_DATE.matcher(text)
        if (dmy.find()) {
            val day = dmy.group(1)!!.toInt()
            val month = dmy.group(2)!!.toInt()
            var year = dmy.group(3)!!.toInt()
            if (year < 100) year += 2000
            return runCatching { LocalDate.of(year, month, day).toString() }.getOrNull()
        }
        return null
    }

    private fun detectService(text: String, packageName: String): String {
        for ((name, pattern) in SERVICE_PATTERNS) {
            if (pattern.matcher(text).find()) return name
        }
        return SOURCE_BY_PACKAGE[packageName] ?: packageName.substringAfterLast('.').ifBlank { "Alert" }
    }

    private fun monthOf(raw: String): Month? {
        val key = raw.lowercase(Locale.US).take(3)
        return when (key) {
            "jan" -> Month.JANUARY
            "feb" -> Month.FEBRUARY
            "mar" -> Month.MARCH
            "apr" -> Month.APRIL
            "may" -> Month.MAY
            "jun" -> Month.JUNE
            "jul" -> Month.JULY
            "aug" -> Month.AUGUST
            "sep" -> Month.SEPTEMBER
            "oct" -> Month.OCTOBER
            "nov" -> Month.NOVEMBER
            "dec" -> Month.DECEMBER
            else -> null
        }
    }

    private fun inferYear(month: Month, day: Int, today: LocalDate): Int {
        val candidate = runCatching { LocalDate.of(today.year, month, day) }.getOrNull() ?: return today.year
        return if (candidate.isBefore(today.minusDays(45))) today.year + 1 else today.year
    }

    private fun daysUntil(dueDate: String, today: LocalDate): Long {
        return try {
            java.time.temporal.ChronoUnit.DAYS.between(today, LocalDate.parse(dueDate, DateTimeFormatter.ISO_LOCAL_DATE))
        } catch (_: Exception) {
            99
        }
    }
}
