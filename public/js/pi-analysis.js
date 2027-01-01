const PROFILE_DAYS = 3;
const TREND_DAYS = 7;

export function analyzeLife(data = {}) {
  const days = Number(data.daysRecorded || 0);
  if (days < PROFILE_DAYS) {
    return {
      ready: false,
      daysRecorded: days,
      daysNeeded: PROFILE_DAYS - days,
      message: `Not enough data yet. P.I. needs ${PROFILE_DAYS - days} more day${PROFILE_DAYS - days === 1 ? "" : "s"} of real phone data.`
    };
  }

  const apps = ranked(data.apps);
  const places = ranked(data.places);
  const spend = ranked(data.spendCategories);
  const rhythm = data.rhythm || {};
  const balance = balanceScores(data);
  const improvements = improvementsFor(data, apps);
  const trends = days >= TREND_DAYS * 2 ? trendsFor(data) : {
    ready: false,
    message: `Not enough data yet. Weekly trends need ${TREND_DAYS * 2 - days} more days.`
  };

  return {
    ready: true,
    daysRecorded: days,
    most: {
      app: apps[0] || null,
      place: places[0] || null,
      spend: spend[0] || null
    },
    least: {
      app: apps.length ? apps[apps.length - 1] : null,
      place: places.length ? places[places.length - 1] : null,
      spend: spend.length ? spend[spend.length - 1] : null
    },
    rhythm: {
      wake: rhythm.wake || null,
      sleep: rhythm.sleep || null,
      peakHour: Number.isFinite(rhythm.peakHour) ? rhythm.peakHour : null,
      activeMin: Number.isFinite(rhythm.activeMin) ? rhythm.activeMin : null,
      idleMin: Number.isFinite(rhythm.idleMin) ? rhythm.idleMin : null
    },
    strengths: strengthsFor(balance),
    improvements,
    trends,
    balance,
    summary: rulesSummary(apps, improvements, balance)
  };
}

export function answerAnalysis(question, analysis) {
  const q = String(question || "").toLowerCase();
  if (!analysis?.ready) return analysis?.message || "Not enough data yet.";
  if (/zyada|most|sabse/.test(q)) {
    const app = analysis.most.app;
    return app ? `Sabse zyada ${app.name}: ${app.minutes} min.` : "App usage abhi record nahi hua.";
  }
  if (/improve|sudhar|behtar/.test(q)) {
    return analysis.improvements[0]?.text || "Abhi koi measurable improvement signal nahi hai.";
  }
  return analysis.summary;
}

function ranked(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row?.name && Number(row.minutes ?? row.amount) > 0)
    .map((row) => ({ name: row.name, minutes: Number(row.minutes || 0), amount: Number(row.amount || 0) }))
    .sort((a, b) => (b.minutes || b.amount) - (a.minutes || a.amount));
}

function balanceScores(data) {
  const dims = [
    scoreDim("sleep", data.sleepMin, 450, "Sleep estimate from screen and unlock gaps."),
    scoreDim("focus", data.focusMin, 90, "Foreground time outside social apps."),
    scoreDim("social", data.socialMin == null ? null : Math.max(0, 180 - data.socialMin), 120, "Lower social time scores higher."),
    scoreDim("movement", data.places, 3, "Distinct places visited."),
    scoreDim("money", data.spendDays, 3, "Days with a logged expense."),
    scoreDim("learning", data.learnMin, 15, "Minutes spent in Learn or Books.")
  ];
  return dims;
}

function scoreDim(id, value, target, why) {
  if (value == null || !Number.isFinite(Number(value))) {
    return { id, score: null, why: `${why} Not enough data yet.` };
  }
  const score = Math.max(0, Math.min(100, Math.round((Number(value) / target) * 100)));
  return { id, score, why: `${why} Measured value ${value}.` };
}

function strengthsFor(balance) {
  return balance.filter((row) => row.score != null && row.score >= 70).map((row) => `${row.id} is a strength at ${row.score}.`);
}

function improvementsFor(data, apps) {
  const rows = [];
  if (Number.isFinite(data.weekdaySleepMin) && data.weekdaySleepMin < 450) {
    const gap = 450 - data.weekdaySleepMin;
    rows.push({ impact: gap, text: `Sleep ${Math.floor(gap / 60)}h ${gap % 60}m more on weekdays.` });
  }
  const social = apps.find((app) => /instagram/i.test(app.name));
  if (social && Number.isFinite(data.instagramOverMin) && data.instagramOverMin > 0) {
    const peak = data.instagramPeak || "late evening";
    rows.push({ impact: data.instagramOverMin, text: `Cut Instagram ${data.instagramOverMin}m/day, it peaks ${peak}.` });
  }
  if (data.learnMin === 0 && data.daysRecorded >= PROFILE_DAYS) {
    rows.push({ impact: 15, text: "You read 0 min this week; try 15 min after lunch." });
  }
  return rows.sort((a, b) => b.impact - a.impact);
}

function trendsFor(data) {
  if (!Number.isFinite(data.screenThisWeek) || !Number.isFinite(data.screenLastWeek)) {
    return { ready: false, message: "Not enough data yet. Screen-time trend needs both weeks." };
  }
  const delta = data.screenThisWeek - data.screenLastWeek;
  return {
    ready: true,
    screenDeltaMin: delta,
    text: delta === 0 ? "Screen time is unchanged versus last week." : `Screen time is ${Math.abs(delta)} min ${delta > 0 ? "higher" : "lower"} than last week.`
  };
}

function rulesSummary(apps, improvements, balance) {
  const top = apps[0] ? `Sabse zyada ${apps[0].name} chalta hai.` : "App profile abhi incomplete hai.";
  const next = improvements[0]?.text || "Koi ranked improvement abhi nahi hai.";
  const scored = balance.filter((row) => row.score != null).length;
  return `${top} ${next} Balance ke ${scored} hisse real data se bane hain.`;
}
