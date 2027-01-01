package ai.shadow.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NoticeClassifierTest {
    @Test
    fun dropsOtpAndPromos() {
        assertTrue(NoticeClassifier.looksLikeOtp("Your OTP is 448291"))
        assertFalse(NoticeClassifier.classify("HDFC", "OTP 448291 for login", "com.snapwork.hdfc", 0).keep)
        assertFalse(NoticeClassifier.classify("Shop", "Flat 40% off sale today", "com.shop", 0).keep)
    }

    @Test
    fun keepsMoneyDeliveryAndFrequentMessages() {
        assertEquals("money", NoticeClassifier.classify("GPay", "You paid Rs 200 to Cafe", "com.google.android.apps.nbu.paisa.user", 0).kind)
        assertEquals("delivery", NoticeClassifier.classify("Amazon", "Out for delivery", "com.amazon.mShop.android.shopping", 0).kind)
        assertEquals("message", NoticeClassifier.classify("Rahul", "Call me", "com.whatsapp", 3).kind)
        assertFalse(NoticeClassifier.classify("Rahul", "Call me", "com.whatsapp", 1).keep)
    }
}
