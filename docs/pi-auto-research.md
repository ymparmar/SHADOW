# P.I. automatic inference research

This note records the research used to design SHADOW v8.5.0 Personal Intelligence. The goal is zero daily input: the phone already holds the signals, and P.I. turns them into a timeline, sleep estimate, place labels, habit streaks, a non-clinical mood proxy, and concrete suggestions. Every inferred insight must show a confidence and the signals that produced it.

Research was done against primary documentation and published studies before the implementation was finished. Commercial apps rarely publish their exact models. Where a vendor only describes the user-visible behavior, that limit is stated.

## Decision summary

| Insight | Preferred source | Fallback | Why |
| --- | --- | --- | --- |
| Sleep window | Health Connect `SleepSessionRecord` when the user has granted read access | Google Play services Sleep API `SleepSegmentEvent`, then a local heuristic | Health Connect can carry staged sleep written by a watch or Samsung Health. The Sleep API uses motion and ambient light and reports a daily segment after wake. The heuristic is the method phone-only trackers already use: longest night inactivity, with screen-off, charging, and stillness as supporting signals. |
| Steps | Health Connect aggregated `StepsRecord.COUNT_TOTAL` | `Sensor.TYPE_STEP_COUNTER` | Aggregation avoids double counting across a watch and the phone. On Android 14 with SDK extension 20, Health Connect itself counts phone steps. |
| Places | Stay points clustered at about 200–250 m | Coarse location samples, then no place label | Stay-point extraction plus spatial clustering is the method used in smartphone place-of-interest work and in AWARE/RAPIDS mobility features. |
| Screen time, unlocks, app mix | `UsageStatsManager` events | None; show that usage access is missing | Digital Wellbeing is built on the same event stream. |
| Activity | Activity Recognition Transition API | Step-counter deltas | Transitions are event-driven and cheaper than polling. |
| Mood / stress proxy | Weighted local features with a confidence cap | Hide the score until at least two real signals exist | Passive features correlate with self-reported mood and stress in small studies. They are not a diagnosis. Daylio and Moodpath remain self-report tools; SHADOW does not pretend a sensor score is a mood the user confirmed. |
| Delivery | WorkManager for periodic collection; inexact idle-safe alarms for briefs | WorkManager only | Android 14 denies exact alarms by default for most new installs. Doze defers ordinary jobs and alarms. |

## 1. How leading apps infer from passive phone data

### Google Digital Wellbeing

Digital Wellbeing reports screen time, unlocks, and notifications. Forensic inspection of its `app_usage` database shows that it stores the same event type codes as Android Usage Stats: `ACTIVITY_RESUMED` (1), `ACTIVITY_PAUSED` (2), notification events, and `KEYGUARD_HIDDEN` (18) as the unlock marker. Screen time is foreground duration between resume and pause. Unlock count is the number of keyguard-hidden events.

- Android `UsageEvents` constants: https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/java/android/app/usage/UsageEvents.java
- `UsageStats` foreground accounting: https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/app/usage/UsageStats.java
- Digital Wellbeing event mapping: https://thebinaryhick.blog/2020/02/22/walking-the-android-timeline-using-androids-digital-wellbeing-to-timeline-android-activity/

SHADOW already reads this stream. v8.5.0 keeps it as the source of truth for screen minutes, unlocks, social-app share, and late-night use. Usage events are retained by the system for only a few days, so the app must persist daily summaries locally.

### Apple Screen Time and Journal suggestions

Screen Time reports three separate measures: time an app is frontmost, total time the screen stayed on, and pickups, including pickups that opened no app. Notifications are counted per day and per app. Apple’s public pages describe the reports; the developer definitions are the precise ones.

- Screen Time introduction: https://www.apple.com/newsroom/2018/06/ios-12-introduces-new-features-to-reduce-interruptions-and-manage-screen-time/
- Child Screen Time report contents: https://support.apple.com/guide/child-safety/check-your-childs-screen-time-activity-iqq3w0eqiq1j/web
- Frontmost-time definition, summarized from Apple’s Device Activity docs: https://hellosparky.app/blog/how-iphone-screen-time-counts-usage

Journal suggestions are created on device from workouts, media, communications, photos, significant locations, and logged state of mind. The user chooses which categories feed suggestions. Bluetooth is used only as a count of nearby contacts or nearby Apple devices, not as names or shared locations.

- Journaling Suggestions privacy: https://www.apple.com/legal/privacy/data/en/journaling-suggestions/
- Journal launch: https://www.apple.com/newsroom/2023/12/apple-launches-journal-app-a-new-app-for-reflecting-on-everyday-moments/

SHADOW cannot read Apple data. The transferable design is: group the day’s real events into moments, write a short diary from those moments, and let the user correct or ignore it. Suggestions should name the place, the app, the step count, or the calendar title that caused them.

### Samsung Health phone sleep

Samsung documents that a phone without a wearable can estimate sleep. The official description is that the phone treats a long stretch of non-use as sleep, and treats the morning screen-on or pickup as wake. A sleep goal must be set before the estimate is shown, and the user confirms or edits the times. A Galaxy Watch is recommended for stages and vital signs.

- Samsung Health sleep FAQ: https://www.samsung.com/nz/apps/samsung-health/
- Samsung moderator description of phone sleep estimation: https://community.samsung.com/kr/conversations/samsung-health/%EC%82%BC%EC%84%B1%ED%97%AC%EC%8A%A4-%EC%9E%90%EB%8F%99%EC%88%98%EB%A9%B4%EA%B8%B0%EB%A1%9D-%ED%8F%B0%EC%9C%BC%EB%A1%9C%EB%A7%8C/r1_29614419

Phone-only sleep is therefore an estimate of the overnight inactivity window. SHADOW should label it that way, ignore very short night screen checks, and let the user override the times.

### Sleep as Android

Sleep as Android is an active tracker. Accelerometer tracking requires the phone on the mattress. Sonar tracking uses the speaker and microphone from a bedside table and can estimate breathing in good conditions. Both methods are actigraphy: they infer light and deep phases from movement, and the vendor states this is less accurate than polysomnography.

- Sleep tracking sensors: https://docs.sleep.urbandroid.org/sleep/sleep_tracking.html
- Actigraphy explanation: https://docs.sleep.urbandroid.org/sleep/sleep_tracking_theory.html
- Sonar: https://sleep.urbandroid.org/introducing-sonar-as-sensor/

SHADOW should not run overnight sonar or keep the microphone open. That would drain battery, need a continuous foreground service, and conflict with a zero-input companion. Movement during the night is useful only as a supporting stillness signal when the activity recognizer already reports `STILL`.

### RescueTime

RescueTime tracks the active window, categorizes each app or site, and scores time from Focus Work (100) through Distracting (0). A Productivity Pulse near the high 50s is described as common. The score is a trend, and the user can recategorize an activity. Inactive time after five minutes is not counted as work.

- How tracking works: https://help.rescuetime.com/article/245-how-rescuetime-works
- Categories and productivity levels: https://help.rescuetime.com/article/456-managing-your-activities-categories-and-productivity-levels
- Pulse calculation: https://help.rescuetime.com/article/461-understanding-your-data

SHADOW can compute a similar on-device mix from package names: social and short-video apps versus productivity apps. The score should be shown as a personal trend with the categories named, and the user remains the authority on whether an app is distracting.

### Exist.io

Exist syncs steps, sleep, calendar, and coarse location from other services, and asks for a daily mood rating. Correlations are the product: mood against sleep, steps, or location, shown with strength after enough weeks of data. Location is coarse and is also used for weather.

- Data sources: https://exist.io/apps-data-syncing/
- Mood tracking: https://exist.io/about/mood/
- Location use: https://kb.exist.io/article/100-how-is-location-data-used
- Product overview: https://exist.io/

The useful rule is to wait for repeated days before claiming a personal correlation, and to keep mood optional. SHADOW can show “on the last 7 nights, sleep under 6 hours lined up with a lower next-day estimate” only when both series exist. It should not invent a correlation from one day.

### Gyroscope

Gyroscope builds a dashboard mostly from Apple Health and connected devices: sleep duration and stages, steps, and automatically detected places. Mood and food are logged. When two sources report the same metric, the primary device wins and the rest is deduplicated.

- App tracking: https://gyrosco.pe/app/
- Data sources and deduplication: https://gyrosco.pe/support/tracking/
- Places timeline: https://gyrosco.pe/

SHADOW should prefer one step total and one sleep session, and should say which source won.

### Moodpath and Daylio

Daylio is a micro-diary: a five-point mood, activity tags, and an optional note. Moodpath used repeated self-report blocks and compared a 14-day assessment with PHQ-9 in a pilot sample. Both depend on the user answering. Self-report has recall bias, missing days, and burden. A review of digital mood tracking notes that EMA still depends on subjective ratings, and that more frequent prompts become intrusive.

- Daylio one-month use and limits: https://www.androidpolice.com/i-used-daylio-track-moods-for-month/
- Moodpath screening pilot: https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0244955
- Limits of digital mood assessment: https://pmc.ncbi.nlm.nih.gov/articles/PMC10516397/

SHADOW’s automatic mood is a behavioral proxy for days the user does not log. A user log, when present, outranks the proxy. The proxy must say “estimate” and “not a medical reading.”

## 2. Academic digital-phenotyping methods

### StudentLife

StudentLife measured 48 Dartmouth students across a term. On-phone classifiers inferred activity, sleep, and conversation. Sleep used ambient light, audio amplitude, movement, and screen on/off, and produced onset, wake time, and duration. A later analysis describes that sleep measure as accurate within about 30 minutes for duration. Conversation detection extracted audio features and never stored raw audio. Days with fewer than about 15 hours of sensor coverage were dropped.

- StudentLife paper: https://studentlife.cs.dartmouth.edu/studentlife.pdf
- Study site: https://studentlife.cs.dartmouth.edu/
- Dataset sensors, including phone charge and phone lock: https://studentlife.cs.dartmouth.edu/dataset.html
- Sleep feature description and the 30-minute claim: https://mhealth.jmir.org/2019/3/e12084
- Term-long activity and sociability methods: https://studentlife.cs.dartmouth.edu/pattern_behav_chg.pdf

SHADOW should use screen, lock, charge, and stillness. It should not run a continuous conversation classifier. Notification counts and social-app minutes are a weaker, privacy-preserving sociability proxy, and the confidence should reflect that.

### Beiwe

Beiwe is a research platform that records raw sensors and phone logs on a configurable duty cycle: accelerometer, GPS, power state, screen-related state, Wi-Fi, and call or text metadata without content. The design goal is reproducible raw data, with surveys as the active channel.

- Beiwe platform paper: https://doi.org/10.21105/joss.03417

SHADOW is a personal app, so it should store derived daily features on device rather than upload raw GPS traces. Power-state and screen events are the Beiwe signals that map cleanly onto Android broadcasts and Usage Stats.

### mindLAMP

mindLAMP collects GPS, accelerometer, steps, device state, and sleep from wearables and health platforms, including Health Connect. Derived features include home time, mobility, sleep duration, and step counts. The product description emphasizes routine change: where the person goes, how long they stay, and whether the pattern is shifting.

- mindLAMP passive collection: https://docs.lamp.digital/capabilities/collect/

### AWARE and RAPIDS-style features

AWARE collects accelerometer, applications, battery, screen, light, location, and calls. A published feature paper extracts location variance, distance, circadian movement, significant places via DBSCAN, transitions, radius of gyration, time at the top places, phone-use windows, steps, and sleep bouts. Features are computed for morning, afternoon, evening, and night, and also as change from the person’s own baseline.

- AWARE feature extraction: https://arxiv.org/html/1812.10394
- GLOBEM notes that its sensor features came from an AWARE-based app and RAPIDS: https://the-globem.github.io/datasets/datatypes/sensors

SHADOW should compute a small subset that a phone can support without a research duty cycle: significant place count, time at home, late-night phone use, social-app share, steps, sleep duration, and day-to-day regularity of bedtime and first unlock.

### Sleep from screen, charging, and stillness

A multiverse study of subjective sleep quality used accelerometer, charging, light, activity recognition, screen state, and Wi-Fi. Charging was the most robust single sensor in that instructed sample, where participants were asked to charge the phone at night. Screen interactions shorter than 12 seconds were ignored because notifications light the screen. Activity recognition “Still” was treated as evidence of sleep.

- Mobile sensing of sleep quality and mood: https://pmc.ncbi.nlm.nih.gov/articles/PMC8976254/

An experimental phone sleep study defined sleep as the longest non-use period, ignored phone use shorter than 5 minutes inside the sleep window, and ended sleep at the first screen-on at or after the planned wake time.

- Smartphone sensors for individual sleep patterns: https://www.scitepress.org/Papers/2023/118951/118951.pdf

Chosen heuristic, used only when Health Connect and the Sleep API have no segment:

1. Look from 20:00 to 12:00 local time.
2. Build screen-off gaps from `SCREEN_NON_INTERACTIVE` to the next `SCREEN_INTERACTIVE` or unlock.
3. Drop gaps shorter than 3 hours. A shorter gap is a nap candidate only if it starts between 12:00 and 18:00 and lasts at least 20 minutes.
4. Ignore screen-on bursts shorter than 5 minutes inside the candidate night gap, matching the experimental rule and Samsung’s observed tolerance for brief night checks.
5. Raise confidence when the phone was charging, when activity recognition stayed `STILL`, and when the gap sits inside the person’s recent bedtime window.
6. Lower confidence when the phone was used for more than 5 minutes after 01:00, or when usage access is missing and only a coarse lock estimate exists.

### Place clustering

Montoliu and colleagues define a stay point as a run of locations that stays within `Dmax` for longer than `Tmin`, and add a maximum gap `Tmax` between consecutive points. Their experiments used `Tmin` of 30 minutes, `Dmax` of 250 m, and `Tmax` of 10 minutes, then clustered stay points into stay regions. DBSCAN with `minPts` 2 and the same distance merged more semantically different places than a grid method in that study. Later comparisons found that plain DBSCAN can bias stay duration when GPS sampling is sparse, and that a time-aware variant holds up better out to about a 5-minute log interval.

- Stay points and stay regions: https://doi.org/10.1007/s11042-011-0982-z
- Stay-point algorithm comparison: https://doi.org/10.1016/j.procs.2024.06.095

Chosen on-device method:

1. Accept a location sample only when accuracy is better than 100 m, or when the sample is the fused coarse fix and no finer fix exists.
2. Open a stay when successive samples remain within 200 m for at least 15 minutes. Fifteen minutes is shorter than the 30-minute research default because SHADOW samples sparsely to save battery; the shorter dwell is labeled with lower confidence.
3. Close the stay when a sample lands more than 200 m away, or when no sample arrives for 45 minutes.
4. Cluster stays whose centroids are within 200 m. This is a single-linkage radius cluster, the same neighborhood idea as DBSCAN with `eps` 200 m, without claiming DBSCAN’s density proof on sparse points.
5. Label Home as the cluster with the most overnight minutes between 00:00 and 06:00 across at least 3 nights.
6. Label Work as the weekday cluster with the most minutes between 10:00 and 17:00, excluding Home, after at least 3 weekdays.
7. Label Frequent when a cluster has at least 3 visits and is neither Home nor Work.
8. Keep raw coordinates on device. The UI shows the label and the visit duration.

Geofences are optional after a cluster exists. Android allows 100 geofences per app, and background geofencing needs background location. SHADOW should register geofences only for Home, Work, and the top frequent places, and only after the user has granted background location. Without that grant, place visits come from opportunistic fixes while the app or an existing location session is allowed to run.

- Geofencing limits and permissions: https://developer.android.com/develop/sensors-and-location/location/geofencing
- Background location: https://developer.android.com/develop/sensors-and-location/location/background

### Mood and stress features

Saeb and colleagues found, in 28 adults over two weeks, that circadian movement correlated with PHQ-9 at r = -0.63, normalized location entropy at r = -0.58, and location variance at r = -0.58. Phone-use duration and frequency also correlated. The authors state that the study shows association, not cause, and that the sample is small.

- Saeb et al., 2015: https://www.jmir.org/2015/7/e175

StudentLife stress analyses used sleep, activity, conversation, and phone use together with daily self-reports. The sleep inference itself was the light, audio, movement, and screen combination described above.

- StudentLife stress correlates: https://mhealth.jmir.org/2019/3/e12084

Night phone use has a separate sleep literature. A 2025 meta-analysis of 21 cohorts reported that each extra hour of daily screen time was associated with about 3 to 5 minutes less sleep and higher odds of short sleep. In adults, daily screen use before bed was associated with shorter sleep and poorer sleep quality. In youths, screen use after getting into bed, especially interactive use, was associated with shorter sleep that night.

- Screen time and sleep meta-analysis: https://pmc.ncbi.nlm.nih.gov/articles/PMC12754674/
- Adult pre-bed screen use: https://pmc.ncbi.nlm.nih.gov/articles/PMC11950897/
- Bedtime screen use in youths: https://jamanetwork.com/journals/jamapediatrics/fullarticle/2822859

Chosen mood proxy, scored only as a local estimate from 1 to 10:

- Start from the existing sleep, screen, social-share, late-night, and place inputs.
- Add steps when a step source exists. Very low steps relative to the person’s own 7-day median lowers the estimate slightly.
- Add circadian regularity: the standard deviation of the last 7 bedtimes and first unlocks. A spread above 90 minutes lowers confidence in a “steady routine” claim and slightly lowers the estimate.
- Add notification load only as a secondary signal.
- Require at least two real signals. Confidence rises with the number of signals and with the quality of the sleep source. Cap confidence at 70 for the heuristic, 80 when Health Connect or a successful Sleep API segment supplied sleep, and never present the number as a clinical score.
- If the user logged a mood that day, show the log and keep the estimate as a separate line.

### Habit and routine detection

A habit is a repeated pairing of time window, place or app, and weekday pattern. The research platforms above treat routine as regularity: home time, circadian movement, and change from the person’s baseline. SHADOW should mark a habit only after the same pattern appears on at least 3 of the last 7 days, store the streak from those automatic detections, and suggest a goal only when the recent baseline is known. A suggested step goal should be near the person’s own median, not a generic 10,000.

## 3. Android APIs and limits on Android 13, 14, and 15

### UsageStatsManager

`queryEvents` returns `ACTIVITY_RESUMED`, `ACTIVITY_PAUSED`, `SCREEN_INTERACTIVE`, `SCREEN_NON_INTERACTIVE`, `KEYGUARD_SHOWN`, and `KEYGUARD_HIDDEN`. Most methods need `PACKAGE_USAGE_STATS`. Declaring that permission is not enough; the user must grant Usage access in Settings. On Android 11 and later, queries return null while the user is locked. The system keeps events for only a few days. `queryEvents(long, long)` is deprecated in favor of `UsageEventsQuery` on newer platform levels, and the older call remains the compatible path for this app’s `minSdk` 26.

- UsageStatsManager: https://developer.android.com/reference/android/app/usage/UsageStatsManager
- Event constants: https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/java/android/app/usage/UsageEvents.java

### Activity Recognition Transition API

The Transition API notifies the app when the user enters or exits `IN_VEHICLE`, `ON_BICYCLE`, `RUNNING`, `WALKING`, or `STILL`. It needs Google Play services location 12.0.0 or newer and `ACTIVITY_RECOGNITION` on Android 10 and later. Detection latency varies by device. The app should re-register after reboot.

- Transition guide: https://developer.android.com/develop/sensors-and-location/location/transitions
- ActivityRecognitionClient: https://developers.google.com/android/reference/com/google/android/gms/location/ActivityRecognitionClient

### Sleep API

The Sleep API needs `minSdk` 29, Play services, and `ACTIVITY_RECOGNITION`. After a high-confidence wake, the app receives a `SleepSegmentEvent` with start, end, duration, and a status of successful, missing data, or not detected. Detection uses device motion and ambient light. Power saving can reduce quality. The API is not supported on watches. Registration should be repeated after reboot or app update. `SleepClassifyEvent` can arrive about every 10 minutes with sleep confidence, light, and motion.

- Sleep API guide: https://developers.google.com/location-context/sleep
- SleepSegmentEvent: https://developers.google.com/android/reference/com/google/android/gms/location/SleepSegmentEvent
- requestSleepSegmentUpdates: https://developers.google.com/android/reference/com/google/android/gms/location/ActivityRecognitionClient

SHADOW’s `minSdk` is 26, so the Sleep API is used only on API 29 and newer, and only when Play services accepts the registration. A failed registration falls through to the heuristic.

### Health Connect

Health Connect reads need declared permissions such as `android.permission.health.READ_STEPS` and `android.permission.health.READ_SLEEP`, plus a runtime grant. Steps should be read with `aggregate` and `StepsRecord.COUNT_TOTAL`. Sleep is read as `SleepSessionRecord`, which may include stages. Background reads need `READ_HEALTH_DATA_IN_BACKGROUND`. By default, other apps’ history is limited to 30 days. On Android 14 with SDK extension 20, Health Connect can count phone steps once any app holds `READ_STEPS`. If Health Connect is absent or permission is denied, the app continues with the step sensor and the sleep fallbacks.

- Health Connect setup: https://developer.android.com/health-and-fitness/health-connect/get-started
- Sleep sessions: https://developer.android.com/health-and-fitness/health-connect/features/sleep-sessions
- Reading and aggregating steps: https://developer.android.com/health-and-fitness/health-connect/read-data

### Location, geofencing, and background limits

Fused location is the practical source for stay points. Android 10 and later require `ACCESS_BACKGROUND_LOCATION` for all-the-time access, and geofencing documentation lists fine location plus background location when the app targets API 29 or higher. Android 14 tightened background location for foreground services. SHADOW should request background location only from the P.I. setup checklist, explain that it is used to label Home and Work, and keep working without it.

- Background location: https://developer.android.com/develop/sensors-and-location/location/background
- Geofencing: https://developer.android.com/develop/sensors-and-location/location/geofencing

### WorkManager, exact alarms, notifications, and Doze

Doze starts when the device is unplugged, still, and screen-off. During Doze, network is suspended, standard alarms are deferred, and JobScheduler work, including WorkManager, does not run until a maintenance window. `setAndAllowWhileIdle` and `setExactAndAllowWhileIdle` can fire in Doze, and each is limited to about once per 9 minutes per app.

- Doze: https://developer.android.com/training/monitoring-device-state/doze-standby

On Android 14, `SCHEDULE_EXACT_ALARM` is denied by default for most newly installed apps that target Android 13 or higher. The app must call `canScheduleExactAlarms()` and otherwise use an inexact alarm. Morning and evening briefs do not need second-level precision.

- Exact alarms on Android 14: https://developer.android.com/about/versions/14/changes/schedule-exact-alarms

WorkManager periodic work has a 15-minute minimum. Collection should be a periodic worker with no network constraint, plus a one-time worker after boot. Briefs should be scheduled with `setAndAllowWhileIdle` at the next 08:00, 21:00, and Sunday 10:00, and rescheduled after each fire and after boot.

- WorkManager constraints: https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work

Android 8 and later drop a notification that has no channel. Channel importance cannot be changed by the app after creation. Android 13 made `POST_NOTIFICATIONS` a runtime permission. Quiet hours from 23:00 to 07:00 should suppress nudges; briefs wait until the morning window.

- Notification channels: https://developer.android.com/develop/ui/views/notifications/channels
- Android 13 notification permission: https://developer.android.com/develop/ui/views/notifications/notification-permission

## 4. Confidence and suggestion rules

Every inferred card carries:

- `confidence` from 0 to 100
- `source`, such as `health_connect`, `sleep_api`, `screen_charge_still`, `usage_stats`, or `stay_cluster`
- `why`, a short list of the measured facts
- `disclaimer` when the card is a mood or stress proxy

Suggestion examples that follow from the sources above:

- If last night’s screen-on time after 23:00 exceeded 30 minutes and sleep was under 7 hours, suggest putting the phone down at the user’s own median bedtime. The bedtime screen-use studies are the reason, and the suggestion names the measured minutes.
- If steps are below half of the person’s 7-day median and the afternoon was mostly `STILL`, suggest a 10-minute walk before the usual evening screen peak.
- If social-app share is above 40% of screen time and unlocks are above the person’s median, name the top app and its minutes.
- If Home and Work are both labeled and weekday departure is more than 45 minutes later than the 7-day median, mention the late start as a routine change, not as a judgment.
- If fewer than 3 days of data exist, say that P.I. is still learning the baseline and withhold trend claims.

## 5. What SHADOW will not do

- It will not record microphone audio or run Sleep as Android-style sonar.
- It will not upload location, usage, or health data for inference.
- It will not diagnose depression, anxiety, or a sleep disorder.
- It will not require the user to type a diary, a mood, or a habit in order to see the day. Manual entry remains available and overrides the estimate.
- It will not claim Health Connect or Sleep API results on a device where those APIs are missing. The fallback and its lower confidence are shown instead.

## 6. From a measured day to an action, a story, and a dashboard

v8.6.0 treats a P.I. insight as raw material. The phone already measured the day. The next step is a concrete action, a story the person can swipe, and a dashboard that only draws numbers that exist. The products and papers below are the design references. SHADOW does not copy their scores, and it does not invent a readiness number when the underlying signal is missing.

### Apple Journal, Screen Time, and Focus

Apple Journal builds writing suggestions on the device from workouts, media, communications, photos, significant locations, and logged state of mind. The person chooses which categories feed suggestions, and notifications can follow routines rather than a fixed clock. Source: [Apple Newsroom, Journal](https://www.apple.com/newsroom/2023/12/apple-launches-journal-app-a-new-app-for-reflecting-on-everyday-moments/) and [Journaling Suggestions & Privacy](https://www.apple.com/legal/privacy/data/en/journaling-suggestions/).

Screen Time reports app and website time and lets the person set allowances and schedules. Source: [Set up Screen Time](https://support.apple.com/en-gb/guide/iphone/iphbfa595995/ios). Focus silences chosen notifications and can turn on by time, location, or app. Source: [Set up a Focus](https://support.apple.com/en-in/guide/iphone/iphd6288a67f/ios).

SHADOW takeaway: a story card should be assembled from moments the phone already recorded, and a focus action should point at the system control the person already has, not at a fake lock inside SHADOW.

### Spotify Wrapped

Wrapped is a data story with explicit counting rules. A song counts after more than 30 seconds. Totals use actual listening time. Rankings use the metric that fits the story: plays for songs, weighted streams for artists, minutes for podcasts. A personalized Wrapped requires a minimum amount of real listening. Private sessions can count toward minutes without shaping taste stories. Sources: [How Wrapped is calculated](https://support.spotify.com/us/article/spotify-wrapped-calculation/), [2025 methodology](https://newsroom.spotify.com/2025-12-05/wrapped-methodology-explained/), [2026 Wrapped explained](https://newsroom.spotify.com/2026-12-02/wrapped-explained-listening-receipts/).

SHADOW takeaway: Life Story and monthly Wrapped cards use only recorded minutes, places, sleep, and spend. If the month does not yet have those records, the card says it is still collecting. No placeholder totals.

### WHOOP Recovery and Oura Readiness

WHOOP Recovery is a morning 0–100 score from the previous day and sleep: resting heart rate, HRV, respiratory rate, sleep, skin temperature, and blood oxygen. Green is 67–100, yellow 34–66, red 0–33. The score does not change during the day unless sleep is edited. Sources: [WHOOP 101](https://developer.whoop.com/docs/whoop-101/), [How WHOOP Recovery works](https://www.whoop.com/us/en/thelocker/how-does-whoop-recovery-work-101/).

Oura Readiness is also 0–100, from recovery, sleep, and body-balance contributors, compared with the person's own baseline. Some contributors need about two weeks. Bands are 85–100 optimal, 70–84 good, 60–69 fair, and below 60 pay attention. Sources: [Readiness Score](https://support.ouraring.com/hc/en-us/articles/360025589793-Readiness-Score), [Readiness Contributors](https://ouraringhelp.zendesk.com/hc/en-us/articles/360057791533-Readiness-Contributors).

SHADOW takeaway: the Life OS rings are sleep, focus, movement, and balance, each computed only from signals SHADOW actually has (sleep duration, non-social foreground time, steps or places, and the spread between those). A missing signal leaves that ring in a collecting state. SHADOW does not present these rings as WHOOP or Oura scores, and it does not claim HRV.

### Rise Science sleep debt

Rise compares sleep actually obtained with a personal sleep need over a rolling 14 nights. A shortfall adds debt. Extra sleep pays it down. Recent nights weigh more: last night is about 15 percent, and the other 85 percent is spread across the prior 13 nights. Rise recommends keeping debt under five hours. Sources: [How sleep debt is calculated](https://help.risescience.com/hc/en-us/articles/40621334445335-How-is-my-sleep-debt-calculated), [Why debt can rise after a good night](https://help.risescience.com/hc/en-us/articles/40610367729687-Why-did-my-sleep-debt-go-up-even-though-I-slept-well).

SHADOW takeaway: sleep-debt actions wait until at least three recorded nights exist. The need is the median of those recorded nights, not a guessed 8 hours. Debt is the sum of shortfalls against that median. Wind-down, bedtime, and wake-alarm actions use the person's own median bedtime and wake time.

### Google Digital Wellbeing

Digital Wellbeing shows screen time, opens, and notifications. App timers close an app when the daily limit is used and reset at midnight. Focus mode pauses chosen apps and can follow a schedule. Sources: [Android Help](https://support.google.com/android/answer/9346420?hl=en), [Focus mode](https://blog.google/products-and-platforms/platforms/android/android-focus-mode/), [Digital Wellbeing on Play](https://play.google.com/store/apps/details?id=com.google.android.apps.wellbeing).

SHADOW takeaway: when social or reels time is high, SHADOW can save a focus plan and a nudge reminder itself, and it can open Digital Wellbeing so the person sets the system app limit. SHADOW does not silently change another app's timer.

### Implementation intentions

An implementation intention is an if-then plan: when situation X happens, I will do Y. Gollwitzer and Sheeran (2006) pooled 94 tests and reported a medium-to-large effect on goal attainment (d = .65). A later review of 642 tests found a smaller overall effect (d = .36, about .35 after a publication-bias adjustment) and larger effects when the plan used a contingent if-then format. Sources: [Gollwitzer & Sheeran 2006](https://doi.org/10.1016/s0065-2601(06)38002-1), [Sheeran et al. 2024](https://www.tandfonline.com/doi/full/10.1080/10463283.2024.2334563).

SHADOW takeaway: each action names the cue and the act. "If social time is already high, remind me at the usual peak hour." Place actions are arrive and leave rules on a recorded cluster, not a vague "be more present."

### BJ Fogg, Tiny Habits

The Fogg Behavior Model says a behavior happens when motivation, ability, and a prompt meet. Tiny Habits anchors a very small behavior to a routine the person already does: "After I …, I will …." Sources: [Fogg Behavior Model](https://behaviordesign.stanford.edu/resources/fogg-behavior-model), [Tiny Habits recipes](https://www.tinyhabits.com/welcome/).

SHADOW takeaway: a detected habit becomes a short reminder at the usual time, not a large new program. The one-tap apply is the prompt. Auto-pilot is off until the person turns that action type on.

### Just-in-time adaptive interventions

A JITAI delivers the right support at the right time by adapting to the person's current state and context. Nahum-Shani and colleagues name six parts: distal outcome, proximal outcomes, decision points, intervention options, tailoring variables, and decision rules. Support should arrive when the person is vulnerable or has an opportunity, and is receptive. Sources: [Nahum-Shani et al., Annals of Behavioral Medicine](https://pmc.ncbi.nlm.nih.gov/articles/PMC5364076/), [JITAI organizing paper](https://cmapspublic2.ihmc.us/rid=1P0PJNP7V-12LPKBQ-273F/Nahum-Shanietal.-2014-Justintimeadaptiveinterventions(jitais)Ano.pdf).

SHADOW takeaway: decision points are the measured events already on the phone: sleep debt after nights accumulate, social minutes crossing a recorded threshold, steps below the person's own median, a calendar day with several events, arrival at a clustered place, and spend above the person's usual day. The default option is a suggestion. Auto-apply is a separate switch per action type. Every executed action is logged and can be undone.

### Android actions SHADOW can actually fire

A wake alarm uses `AlarmClock.ACTION_SET_ALARM` with hour, minutes, and a message. The calling app needs `com.android.alarm.permission.SET_ALARM`. Source: [AlarmClock](https://developer.android.com/reference/android/provider/AlarmClock) and [common intents](https://developer.android.com/guide/components/intents-common).

A place map can draw recorded coordinates without a key. If OpenStreetMap tiles are shown, the tile policy requires the exact tile URL, visible attribution, and no bulk prefetch. Source: [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/) and [attribution guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines). SHADOW draws the place timeline from on-device coordinates first, so the map still works offline.

### What v8.6.0 will not do

- It will not auto-apply an action until that action type is switched on.
- It will not show a score, a story total, or a Wrapped number that was not computed from stored records.
- It will not treat a Life OS ring as a medical readiness score.
- It will not download map tiles in the background for offline packs.

## 7. Telegram delivery from the phone

SHADOW already has Telegram configured. Profile stores the bot token and chat id in `shadow_alert_config_v5`, Save Alerts copies them into Android `UpiAlertStore`, and trade alerts read the same pair from `AutoTradeStore`. Existing sends use `sendMessage` only. Nothing in SHADOW currently calls `getUpdates` or sets a webhook. v8.6.0 reuses that saved token and chat id. It does not add a second bot setup.

BotFather is still how a Telegram bot is created, and the token remains the bot password. Sources: [BotFather](https://t.me/BotFather), [bot tutorial](https://core.telegram.org/bots/tutorial), [bots introduction](https://core.telegram.org/bots). SHADOW does not ask the person to repeat that setup.

### Sending and receiving without a SHADOW server

All Bot API calls are HTTPS requests to `https://api.telegram.org/bot<token>/METHOD`. `sendMessage` needs `chat_id` and `text`. `parse_mode=HTML` allows a small set of tags, so the app must escape `<`, `>`, and `&` in life text. `sendPhoto` uploads a PNG as multipart form data. `reply_markup` can attach an inline keyboard whose buttons carry `callback_data`. Source: [Telegram Bot API](https://core.telegram.org/bots/api).

Updates arrive either by webhook or by `getUpdates`. The two cannot run together. `getUpdates` returns `Update` objects, including `message` and `callback_query`. The app confirms them by calling again with `offset` set to the last `update_id + 1`. A `callback_query` must be answered with `answerCallbackQuery`. Sources: [getUpdates](https://core.telegram.org/bots/api#getupdates), [Bots FAQ](https://core.telegram.org/bots/faq/).

SHADOW polls from the phone with WorkManager, and only when the existing token and chat id are already saved. The first poll records the current offset and ignores older messages, so a backlog is not replayed. If `getWebhookInfo` shows a webhook URL, SHADOW does not call `deleteWebhook` and does not poll, because that would steal updates from whatever already owns the bot. Outbound P.I. messages still use `sendMessage` and `sendPhoto`. No SHADOW server stores the life text.

### Rate limits and retries

In one chat, bots should avoid more than about one message per second. A flood response is HTTP 429 with `parameters.retry_after` in seconds. The sender must wait that long before repeating the request. Sources: [Bots FAQ broadcasting limits](https://core.telegram.org/bots/faq/#broadcasting-to-users), [ResponseParameters](https://core.telegram.org/bots/api#responseparameters).

SHADOW also rate-limits live "now" updates to one per 30 minutes, and it holds those updates during quiet hours unless the item is marked important. Failed sends stay in an on-device queue with backoff. Offline sends wait in the same queue.

### What the research requires of the product

- P.I. uses the Telegram bot already saved in Profile. The status line says "Using your connected Telegram bot."
- Every Telegram message is built from recorded P.I. data. If the data is missing, the bot says it is still collecting. The existing Test Telegram button stays the only test send.
- Buttons Apply, Snooze, and Undo are processed by polling, not by a webhook server.
- Commands `/now`, `/today`, `/next`, and `/week`, plus short Hinglish questions, reply from the same on-device snapshot.
