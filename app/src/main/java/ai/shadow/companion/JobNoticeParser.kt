package ai.shadow.companion

object JobNoticeParser {
    data class Parsed(
        val status: String,
        val company: String,
        val role: String
    )

    private val otp = Regex("\\b(otp|one[\\s-]?time password|verification code|login code|do not share|don't share)\\b", RegexOption.IGNORE_CASE)
    private val noise = Regex("\\b(job alert|jobs? for you|recommended jobs?|jobs? you may like|new jobs? match|you appeared in|recent searches|people viewed|hiring now|apply now to|top companies are hiring|job recommendations?|reviews?\\s*&\\s*salaries|interview questions|how to answer|tell me about a time|weekly newsletter|read reviews)\\b", RegexOption.IGNORE_CASE)
    private val keep = Regex("\\b(application (?:for|to|submitted|received|incomplete|sent)|applied for|you applied|applications were sent|applied successfully|submitted successfully|successfully submitted|has been submitted|complete your application|shortlisted|assessment|interview invitation|interview scheduled|job offer|offer letter|extending a (?:job )?offer|not moving forward|unfortunately|rejected|rejection|recruiter|hr wants to connect|interested in connecting|आवेदन|इंटरव्यू|साक्षात्कार|शॉर्टलिस्ट|नौकरी का ऑफर|अस्वीकार)\\b", RegexOption.IGNORE_CASE)
    private val context = Regex("\\b(application|applied|naukri|wellfound|apna|linkedin|recruiter|interview|job opening|opening for)\\b", RegexOption.IGNORE_CASE)
    private val payment = Regex("\\b(debited|credited|upi|paid|withdrawn|imps|neft)\\b", RegexOption.IGNORE_CASE)

    fun isNoise(text: String): Boolean = noise.containsMatchIn(text)

    fun looksLikeJob(text: String): Boolean {
        return text.isNotBlank() && !otp.containsMatchIn(text) && !isNoise(text) && keep.containsMatchIn(text)
    }

    fun looksLikeJobContext(text: String): Boolean = context.containsMatchIn(text) && !payment.containsMatchIn(text)

    fun parse(title: String, body: String): Parsed? {
        val text = "$title $body".trim()
        if (!looksLikeJob(text)) return null
        val company = extractCompany(text)
        val role = extractRole(text, company)
        return Parsed(statusOf(text), company, role)
    }

    fun statusOf(text: String): String {
        val value = text.lowercase()
        return when {
            Regex("job offer|offer letter|extending a (?:job )?offer|नौकरी का ऑफर").containsMatchIn(value) -> "offer"
            Regex("interview invitation|interview scheduled|invite(?:d)? (?:you )?to interview|इंटरव्यू|साक्षात्कार").containsMatchIn(value) -> "interview"
            Regex("shortlisted|शॉर्टलिस्ट").containsMatchIn(value) -> "shortlisted"
            Regex("assessment").containsMatchIn(value) -> "assessment"
            Regex("rejected|rejection|not moving forward|unfortunately|अस्वीकार").containsMatchIn(value) -> "rejected"
            Regex("incomplete|complete your application").containsMatchIn(value) -> "incomplete"
            Regex("recruiter|hr wants to connect|interested in connecting|messaged you").containsMatchIn(value) -> "recruiter"
            Regex("submitted|received|applied|applications were sent|आवेदन").containsMatchIn(value) -> "applied"
            else -> "update"
        }
    }

    private fun extractRole(text: String, company: String): String {
        val patterns = listOf(
            Regex("application for\\s+(.+?)\\s+(?:role|job)\\b", RegexOption.IGNORE_CASE),
            Regex("complete your application for\\s+(.+?)\\s+job\\b", RegexOption.IGNORE_CASE),
            Regex("for the\\s+(.+?)\\s+position\\b", RegexOption.IGNORE_CASE),
            Regex("for\\s+(.+?)\\s+application\\b", RegexOption.IGNORE_CASE),
            Regex("opening for\\s+(.+?)(?:\\s+\\.\\.\\.|\\s+at\\s+|$)", RegexOption.IGNORE_CASE)
        )
        for (pattern in patterns) {
            val match = pattern.find(text)?.groupValues?.getOrNull(1)?.trim().orEmpty()
            if (match.isNotBlank()) return match.take(80)
        }
        if (company.isNotBlank()) {
            val wellfound = Regex("submitted!\\s+(.+?)\\s+${Regex.escape(company)}", RegexOption.IGNORE_CASE).find(text)
            val role = wellfound?.groupValues?.getOrNull(1)?.trim().orEmpty()
            if (role.isNotBlank()) return role.take(80)
        }
        return ""
    }

    private fun extractCompany(text: String): String {
        val patterns = listOf(
            Regex("application to\\s+(.+?)\\s+successfully", RegexOption.IGNORE_CASE),
            Regex("hr team at\\s+(.+?)\\s+viewed", RegexOption.IGNORE_CASE),
            Regex("positions filling fast at\\s+(.+?)(?:\\.|$)", RegexOption.IGNORE_CASE),
            Regex("\\b(?:at|from|with)\\s+([A-Z][\\w&.\\- ]{1,60}?)(?:\\s+has|\\s+for|\\s+invited|\\s+viewed|\\.|$)", RegexOption.IGNORE_CASE),
            Regex("\\b([A-Z][\\w&.\\- ]{2,60}?(?:Services|Consultancy|Limited|Ltd))\\b")
        )
        for (pattern in patterns) {
            val match = pattern.find(text)?.groupValues?.getOrNull(1)?.trim().orEmpty()
            if (match.isNotBlank()) return match.take(80)
        }
        return ""
    }
}
