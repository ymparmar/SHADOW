package ai.shadow.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class SmartAlertParserTest {
    private val today = LocalDate.of(2026, 12, 28)

    @Test
    fun parsesViPostpaidBillDueEmail() {
        val parsed = SmartAlertParser.parse(
            "Vi Postpaid bill due",
            "Your Vi postpaid bill of ₹650.18 is due on 01-Jan-2027. Please pay to avoid late payment charges.",
            "com.google.android.gm",
            1_767_000_000_000,
            today
        )
        assertNotNull(parsed)
        assertEquals("Vi Postpaid", parsed!!.service)
        assertEquals("bill_due", parsed.category)
        assertEquals("₹650.18", parsed.amount)
        assertEquals("2027-01-01", parsed.dueDate)
        assertTrue(parsed.dedupeKey.contains("bill_due"))
    }

    @Test
    fun parsesGooglePlayXPremiumAutoRenewReceipt() {
        val parsed = SmartAlertParser.parse(
            "Google Play",
            "Your subscription for X Premium will be automatically charged ₹3,399 on 5 Jan 2027. Subscription purchase.",
            "com.android.vending",
            1_767_000_000_000,
            today
        )
        assertNotNull(parsed)
        assertEquals("X Premium", parsed!!.service)
        assertEquals("subscription_renewal", parsed.category)
        assertEquals("upcoming", parsed.urgency)
        assertEquals("₹3,399", parsed.amount)
        assertEquals("2027-01-05", parsed.dueDate)
    }

    @Test
    fun parsesNetflixPaymentFailedAlert() {
        val parsed = SmartAlertParser.parse(
            "Netflix",
            "Payment failed. We could not process your payment for Netflix. Action needed: update payment.",
            "com.netflix.mediaclient",
            1_767_000_000_000,
            today
        )
        assertNotNull(parsed)
        assertEquals("Netflix", parsed!!.service)
        assertEquals("payment_failed", parsed.category)
        assertEquals("critical", parsed.urgency)
    }

    @Test
    fun rejectsPromotionalSpam() {
        assertNull(
            SmartAlertParser.parse(
                "Vi offer",
                "Upgrade now and get 20% off on roaming plan. Limited offer.",
                "com.google.android.apps.messaging",
                1L,
                today
            )
        )
        assertNull(
            SmartAlertParser.parse(
                "Festive sale",
                "Win a cashback of ₹500. Sale ends tonight.",
                "com.google.android.gm",
                1L,
                today
            )
        )
    }

    @Test
    fun rejectsOtpMessages() {
        assertNull(
            SmartAlertParser.parse(
                "HDFC Bank",
                "Your OTP is 448821 for payment of ₹99. Do not share this verification code.",
                "com.google.android.apps.messaging",
                1L,
                today
            )
        )
    }

    @Test
    fun parsesTelecomDataUsageAndValiditySms() {
        val usage = SmartAlertParser.parse(
            "Jio",
            "Dear Jio user, 90% data exhausted. Plan expires on 01-Jan-2027.",
            "com.google.android.apps.messaging",
            1_767_000_000_000,
            today
        )
        assertNotNull(usage)
        assertEquals("Jio", usage!!.service)
        assertEquals("telecom_usage", usage.category)
        assertEquals("critical", usage.urgency)
        assertEquals("2027-01-01", usage.dueDate)

        val recharge = SmartAlertParser.parse(
            "Airtel",
            "Recharge successful for ₹299. Validity ends on 25-Jan-2027.",
            "com.myairtelapp",
            1_767_000_000_000,
            today
        )
        assertNotNull(recharge)
        assertEquals("Airtel", recharge!!.service)
        assertEquals("telecom_usage", recharge.category)
    }

    @Test
    fun capturesImportantGmailAndXNotifications() {
        val mail = SmartAlertParser.parse(
            "HDFC Bank",
            "Interview scheduled tomorrow at 11 AM. Please confirm.",
            "com.google.android.gm",
            1_767_000_000_000,
            today
        )
        assertNotNull(mail)
        assertEquals("email_alert", mail!!.category)

        val social = SmartAlertParser.parse(
            "X",
            "Asha sent you a message",
            "com.twitter.android",
            1_767_000_000_000,
            today
        )
        assertNotNull(social)
        assertEquals("social_alert", social!!.category)
    }

    @Test
    fun buildsStableDedupeKeyForDuplicateNotifications() {
        val first = SmartAlertParser.parse(
            "Netflix",
            "Payment declined for Netflix. Update payment.",
            "com.netflix.mediaclient",
            10L,
            today
        )
        val second = SmartAlertParser.parse(
            "Netflix",
            "Payment declined for Netflix. Update payment.",
            "com.netflix.mediaclient",
            99L,
            today
        )
        assertNotNull(first)
        assertEquals(first!!.dedupeKey, second!!.dedupeKey)
    }
}
