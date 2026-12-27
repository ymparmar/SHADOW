package ai.shadow.companion

import java.util.Locale
import java.util.regex.Pattern

object UpiPaymentParser {
    data class Parsed(val amount: Double, val type: String, val merchant: String)

    val SOURCE_BY_PACKAGE: Map<String, String> = mapOf(
        "com.google.android.apps.nbu.paisa.user" to "GPay",
        "com.phonepe.app" to "PhonePe",
        "net.one97.paytm" to "Paytm",
        "in.org.npci.upiapp" to "BHIM",
        "in.amazon.mShop.android.shopping" to "Amazon Pay",
        "com.amazon.mShop.android.shopping" to "Amazon Pay",
        "com.snapwork.hdfc" to "HDFC",
        "com.hdfcbank.payzapp" to "HDFC",
        "com.hdfc.bank" to "HDFC",
        "com.sbi.lotusintouch" to "SBI",
        "com.sbi.SBIFreedomPlus" to "SBI",
        "com.csam.icici.bank.imobile" to "ICICI",
        "com.axis.mobile" to "Axis",
        "com.msf.kbank.mobile" to "Kotak",
        "com.kotak.bank.mobile" to "Kotak",
        "com.dreamplug.androidapp" to "CRED",
        "money.jupiter" to "Jupiter",
        "com.epifi.paisa" to "Fi",
        "indwin.c3.shareapp" to "Slice",
        "com.naviapp" to "Navi",
        "money.super.payments" to "Super.money",
        "com.fampay.in" to "FamPay",
        "com.whatsapp" to "WhatsApp Pay",
        "com.google.android.apps.messaging" to "SMS",
        "com.samsung.android.messaging" to "SMS",
        "com.android.mms" to "SMS",
        "com.android.messaging" to "SMS",
        "com.truecaller" to "Truecaller",
        "com.sonyericsson.conversations" to "SMS",
        "com.oneplus.mms" to "SMS",
        "com.motorola.messaging" to "SMS",
        "com.miui.smsextra" to "SMS",
        "com.samsung.android.spay" to "Samsung Wallet",
        "com.mobikwik_new" to "MobiKwik"
    )

    private val AMOUNT = Pattern.compile(
        "(?:(?:rs\\.?|inr|₹)\\s*([0-9]+(?:,[0-9]{2,3})*(?:\\.[0-9]{1,2})?))|(?:([0-9]+(?:,[0-9]{2,3})*(?:\\.[0-9]{1,2})?)\\s*(?:rs\\.?|inr|₹))",
        Pattern.CASE_INSENSITIVE
    )
    private val BARE_AMOUNT = Pattern.compile(
        "(?:debited|credited|debit|credit|withdrawn|deposited|paid|received|sent)\\s+(?:by|for|with|of|from|to)?\\s*(?:rs\\.?|inr|₹)?\\s*([0-9]+(?:,[0-9]{2,3})*(?:\\.[0-9]{1,2})?)" +
            "|(?<![A-Za-z0-9.])([0-9]+(?:,[0-9]{2,3})*(?:\\.[0-9]{1,2})?)\\s+(?:has been |was |is )?(?:debited|credited|withdrawn|deposited)",
        Pattern.CASE_INSENSITIVE
    )
    private val CREDIT = Pattern.compile(
        "\\b(credited|received|received from|deposited|refund(?:ed)?|cashback)\\b",
        Pattern.CASE_INSENSITIVE
    )
    private val DEBIT = Pattern.compile(
        "\\b(debited|paid|sent|spent|withdrawn|purchase|paid to|sent to)\\b",
        Pattern.CASE_INSENSITIVE
    )
    private val MERCHANT = Pattern.compile(
        "(?:to|from|at|towards)\\s+([A-Za-z0-9 .&'_-]{2,48}|[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,})",
        Pattern.CASE_INSENSITIVE
    )
    private val VPA = Pattern.compile("[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,}")
    private val IGNORE = Pattern.compile(
        "\\b(failed|declined|reversed|unsuccessful|cancelled|canceled|expired|pending|" +
            "requested|requesting|collect(?:ed)?\\s+request|payment request|collect money|" +
            "approve|otp|one[\\s-]?time password|verification code|verify(?:ing)?(?:\\s+otp)?|" +
            "do not share|don't share)\\b",
        Pattern.CASE_INSENSITIVE
    )

    fun sourceFor(packageName: String?): String? {
        if (packageName.isNullOrBlank()) return null
        return SOURCE_BY_PACKAGE[packageName]
    }

    fun combineNotificationText(
        title: String?,
        text: String?,
        bigText: String?,
        textLines: Array<CharSequence>?,
        subText: String? = null,
        summaryText: String? = null,
        infoText: String? = null
    ): String {
        val parts = mutableListOf<String>()
        fun add(value: String?) {
            val clean = value?.replace('\u00a0', ' ')?.trim().orEmpty()
            if (clean.isNotBlank() && parts.none { it.equals(clean, ignoreCase = true) }) {
                parts.add(clean)
            }
        }
        add(title)
        add(text)
        add(bigText)
        add(subText)
        add(summaryText)
        add(infoText)
        textLines?.forEach { add(it?.toString()) }
        return parts.joinToString(" · ")
    }

    fun parsePayment(raw: String): Parsed? {
        val text = raw.replace('\u00a0', ' ').replace('\n', ' ').trim()
        if (text.isBlank()) return null
        if (IGNORE.matcher(text).find()) return null

        val amount = extractAmount(text) ?: return null
        if (amount <= 0.0 || amount > 1_000_000.0) return null

        val credit = CREDIT.matcher(text).find()
        val debit = DEBIT.matcher(text).find()
        val type = when {
            credit && !debit -> "credit"
            debit && !credit -> "debit"
            debit && credit -> if (text.lowercase(Locale.US).contains("credited")) "credit" else "debit"
            else -> return null
        }

        val vpa = VPA.matcher(text).let { if (it.find()) it.group() else "" }
        val merchantMatch = MERCHANT.matcher(text)
        val merchant = when {
            vpa.isNotBlank() -> vpa
            merchantMatch.find() -> merchantMatch.group(1)?.trim().orEmpty()
            else -> "UPI"
        }.ifBlank { "UPI" }
        return Parsed(amount, type, merchant.take(48))
    }

    private fun extractAmount(text: String): Double? {
        val currency = AMOUNT.matcher(text)
        if (currency.find()) {
            val raw = (currency.group(1) ?: currency.group(2) ?: return null).replace(",", "")
            return raw.toDoubleOrNull()
        }
        val bare = BARE_AMOUNT.matcher(text)
        if (bare.find()) {
            val raw = (bare.group(1) ?: bare.group(2) ?: return null).replace(",", "")
            return raw.toDoubleOrNull()
        }
        return null
    }
}
