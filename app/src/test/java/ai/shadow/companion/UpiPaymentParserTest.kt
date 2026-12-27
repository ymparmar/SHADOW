package ai.shadow.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UpiPaymentParserTest {
    @Test
    fun ignoresFailedDeclinedOtpAndCollectRequests() {
        assertNull(UpiPaymentParser.parsePayment("Payment of ₹450.00 failed"))
        assertNull(UpiPaymentParser.parsePayment("UPI payment declined for Rs 1200"))
        assertNull(UpiPaymentParser.parsePayment("Your OTP is 448821 for payment of ₹99"))
        assertNull(UpiPaymentParser.parsePayment("Collect request of ₹250 from rahul@upi"))
        assertNull(UpiPaymentParser.parsePayment("Rahul is requesting ₹80. Tap to approve"))
        assertNull(UpiPaymentParser.parsePayment("Payment pending ₹199.00"))
        assertNull(UpiPaymentParser.parsePayment("Transaction reversed ₹500 credited"))
    }

    @Test
    fun doesNotDefaultAmbiguousAmountToDebit() {
        assertNull(UpiPaymentParser.parsePayment("INR 450.00 on A/c XX1234"))
        assertNull(UpiPaymentParser.parsePayment("₹1,200.50 available balance"))
    }

    @Test
    fun parsesBankAlertWithoutCurrencySymbol() {
        val debit = UpiPaymentParser.parsePayment("A/c XX1234 debited by 450.00 on 27-12-26")
        assertNotNull(debit)
        assertEquals(450.00, debit!!.amount, 0.001)
        assertEquals("debit", debit.type)

        val debitFor = UpiPaymentParser.parsePayment("Your account has been debited for 450 towards UPI")
        assertNotNull(debitFor)
        assertEquals(450.0, debitFor!!.amount, 0.001)
        assertEquals("debit", debitFor.type)

        val credit = UpiPaymentParser.parsePayment("A/c XX9988 credited with 1200.50 from salary")
        assertNotNull(credit)
        assertEquals(1200.50, credit!!.amount, 0.001)
        assertEquals("credit", credit.type)

        val trailing = UpiPaymentParser.parsePayment("INR amount 450.00 debited from A/c XX1234")
        assertNotNull(trailing)
        assertEquals(450.00, trailing!!.amount, 0.001)
    }

    @Test
    fun parsesCurrencyMarkedUpiDebitAndCredit() {
        val debit = UpiPaymentParser.parsePayment("You paid ₹199.00 to chaiwala@upi")
        assertNotNull(debit)
        assertEquals("debit", debit!!.type)
        assertEquals(199.0, debit.amount, 0.001)
        assertEquals("chaiwala@upi", debit.merchant)

        val credit = UpiPaymentParser.parsePayment("Received Rs 80 from amit@oksbi")
        assertNotNull(credit)
        assertEquals("credit", credit!!.type)
        assertEquals(80.0, credit.amount, 0.001)
    }

    @Test
    fun parsesMultiLineInboxStyleText() {
        val combined = UpiPaymentParser.combineNotificationText(
            title = "HDFC Bank",
            text = "Txn alert",
            bigText = null,
            textLines = arrayOf(
                "A/c XX4411",
                "debited by 450.00",
                "UPI/merchant@upi"
            )
        )
        assertTrue(combined.contains("debited by 450.00"))
        val parsed = UpiPaymentParser.parsePayment(combined)
        assertNotNull(parsed)
        assertEquals(450.0, parsed!!.amount, 0.001)
        assertEquals("debit", parsed.type)
    }

    @Test
    fun mapsExpandedSmsAndFintechPackages() {
        assertEquals("SMS", UpiPaymentParser.sourceFor("com.google.android.apps.messaging"))
        assertEquals("SMS", UpiPaymentParser.sourceFor("com.samsung.android.messaging"))
        assertEquals("Truecaller", UpiPaymentParser.sourceFor("com.truecaller"))
        assertEquals("CRED", UpiPaymentParser.sourceFor("com.dreamplug.androidapp"))
        assertEquals("Jupiter", UpiPaymentParser.sourceFor("money.jupiter"))
        assertEquals("Fi", UpiPaymentParser.sourceFor("com.epifi.paisa"))
        assertEquals("Slice", UpiPaymentParser.sourceFor("indwin.c3.shareapp"))
        assertEquals("Amazon Pay", UpiPaymentParser.sourceFor("in.amazon.mShop.android.shopping"))
        assertEquals("Navi", UpiPaymentParser.sourceFor("com.naviapp"))
        assertEquals("Super.money", UpiPaymentParser.sourceFor("money.super.payments"))
        assertEquals("FamPay", UpiPaymentParser.sourceFor("com.fampay.in"))
        assertEquals("WhatsApp Pay", UpiPaymentParser.sourceFor("com.whatsapp"))
    }
}
