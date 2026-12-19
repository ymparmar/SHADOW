package ai.shadow.companion

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent

class ShadowAccessibilityService : AccessibilityService() {
    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Device actions will be added as explicit, user-approved commands.
        // No screen content is uploaded or recorded by this starter service.
    }
    override fun onInterrupt() {}
}
