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

    @Test
    fun keepsRealJobUpdatesAndDropsJobNoise() {
        assertEquals("job", NoticeClassifier.classify("Gmail", "Application for Back Office Executive role in Example Company has been submitted successfully", "com.google.android.gm", 0).kind)
        assertEquals("job", NoticeClassifier.classify("LinkedIn", "Interview invitation for Analyst at Example Company", "com.linkedin.android", 0).kind)
        assertEquals("job", NoticeClassifier.classify("Naukri", "Congratulations, we are extending a job offer to you", "com.naukri.android", 0).kind)
        assertFalse(NoticeClassifier.classify("Naukri", "Job alert: 12 new jobs for you", "com.naukri.android", 0).keep)
        assertFalse(NoticeClassifier.classify("LinkedIn", "You appeared in 8 recent searches", "com.linkedin.android", 0).keep)
        assertFalse(NoticeClassifier.classify("Gmail", "Your OTP is 448291 for the job portal", "com.google.android.gm", 0).keep)
    }
}
