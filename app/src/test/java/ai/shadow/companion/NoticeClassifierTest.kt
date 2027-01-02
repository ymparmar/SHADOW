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
        assertEquals("job", NoticeClassifier.classify("Naukri", "You applied for 4 jobs on 01 Jan Your applications were sent, Good luck! Applied on January 01, 2027 Opening For Bank Officer ... Aspire Consultancy Services", "com.naukri.android", 0).kind)
        assertEquals("job", NoticeClassifier.classify("Wellfound", "Application to Example Company successfully submitted Your application has been submitted! AI Engineer Example Company · Ahmedabad Salary Rs 12 LPA", "com.wellfound.android", 0).kind)
        assertEquals("job", NoticeClassifier.classify("Apna", "HR wants to connect with you for Back Office Executive application The HR team at Example Company viewed your profile and is interested in connecting with you for the Back Office Executive position.", "com.apna.jobs", 0).kind)
        assertFalse(NoticeClassifier.classify("Naukri", "Reviews & Salaries of Example Company, and Other Companies you Applied to. Read reviews, salaries, and interview questions", "com.naukri.android", 0).keep)
        assertFalse(NoticeClassifier.classify("LinkedIn", "How to Answer Tell Me About a Time You Failed in an Interview", "com.linkedin.android", 0).keep)
        assertEquals("money", NoticeClassifier.classify("GPay", "You paid Rs 200 to Cafe", "com.google.android.apps.nbu.paisa.user", 0).kind)
    }

    @Test
    fun parsesLiveJobFields() {
        val incomplete = JobNoticeParser.parse("Apna", "Complete your application for Factory Supervisor job. Positions filling fast at Example Company")
        assertEquals("incomplete", incomplete?.status)
        assertEquals("Factory Supervisor", incomplete?.role)
        assertEquals("Example Company", incomplete?.company)
        val wellfound = JobNoticeParser.parse("Wellfound", "Application to Example Company successfully submitted Your application has been submitted! AI Engineer Example Company · Ahmedabad")
        assertEquals("AI Engineer", wellfound?.role)
        assertEquals("Example Company", wellfound?.company)
    }
}
