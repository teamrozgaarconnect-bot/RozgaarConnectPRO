const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
admin.initializeApp();
const db = admin.firestore();

const AI_API_KEY = defineSecret("AI_API_KEY");
const ALLOWED_CATEGORIES = [
  "Government", "Private", "Banking", "Education", "Healthcare",
  "Engineering", "IT & Software", "Finance & Accounting", "Administration",
  "Police & Security", "Armed Forces", "NGO & Development", "Internships",
  "Skilled Trades", "Sales & Marketing", "Hospitality", "Other"
];

function clean(v, max = 1200) {
  return String(v || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
function validHttpUrl(value) {
  try { const u = new URL(value); return u.protocol === "https:"; } catch { return false; }
}
function normalizeVacancy(raw, source) {
  return {
    title: clean(raw.title, 180),
    organization: clean(raw.organization || source.organization || source.name, 180),
    category: ALLOWED_CATEGORIES.includes(raw.category) ? raw.category : source.category || "Other",
    location: clean(raw.location || "Pakistan", 120),
    education: clean(raw.education, 400),
    age: clean(raw.age, 250),
    experience: clean(raw.experience, 250),
    domicile: clean(raw.domicile, 250),
    skills: Array.isArray(raw.skills) ? raw.skills.map(x => clean(x, 80)).slice(0, 30) : [],
    documents: Array.isArray(raw.documents) ? raw.documents.map(x => clean(x, 100)).slice(0, 20) : [],
    deadline: clean(raw.deadline, 80),
    description: clean(raw.description, 3000),
    sourceUrl: clean(raw.sourceUrl, 1000),
    sourceName: clean(source.name, 160),
    sourceType: source.type,
    status: "pending_verification",
    verification: { sourceAllowlisted: false, https: false, requiredFields: false, deadlineValid: false },
    publishedAt: null,
    lastVerifiedAt: admin.firestore.FieldValue.serverTimestamp(),
    importedAt: admin.firestore.FieldValue.serverTimestamp()
  };
}
function hasFutureDeadline(deadline) {
  // Require ISO date YYYY-MM-DD to avoid guessing date formats.
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(deadline || "")) return false;
  const d = new Date(`${deadline}T23:59:59+05:00`);
  return Number.isFinite(d.getTime()) && d.getTime() > Date.now();
}
function verification(raw, source, job) {
  const host = (() => { try { return new URL(job.sourceUrl).hostname.toLowerCase(); } catch { return ""; } })();
  const allowed = (source.allowedDomains || []).some(d => host === d || host.endsWith("." + d));
  const secure = validHttpUrl(job.sourceUrl);
  const fields = !!(job.title && job.organization && job.category && job.location && job.description && job.sourceUrl);
  const deadline = hasFutureDeadline(job.deadline);
  return { sourceAllowlisted: allowed, https: secure, requiredFields: fields, deadlineValid: deadline };
}
async function fetchSource(source) {
  if (!source.feedUrl || !validHttpUrl(source.feedUrl)) throw new Error("Missing HTTPS feedUrl");
  const res = await fetch(source.feedUrl, { headers: { "User-Agent": "RozgaarConnectBot/1.0 (+official vacancy feed importer)" }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Feed returned HTTP ${res.status}`);
  const body = await res.text();
  if (source.format === "json") {
    const parsed = JSON.parse(body);
    return Array.isArray(parsed) ? parsed : (parsed.items || parsed.jobs || []);
  }
  // RSS/Atom support is deliberately conservative; feed must expose standard tags.
  const blocks = body.match(/<item\\b[\\s\\S]*?<\\/item>|<entry\\b[\\s\\S]*?<\\/entry>/gi) || [];
  return blocks.map(block => {
    const get = tag => {
      const m = block.match(new RegExp(`<${tag}(?:\\\\s[^>]*)?>([\\\\s\\\\S]*?)<\\\\/${tag}>`, "i"));
      return m ? clean(m[1].replace(/<!\\[CDATA\\[|\\]\\]>/g, "")) : "";
    };
    const link = get("link") || ((block.match(/<link[^>]+href=["']([^"']+)/i) || [])[1] || "");
    return { title: get("title"), organization: get("author") || source.organization, description: get("description") || get("summary") || get("content"), sourceUrl: link, deadline: get("deadline"), location: get("location"), category: source.category };
  });
}

exports.dailyVacancyRefresh = onSchedule(
  { schedule: "every day 07:00", timeZone: "Asia/Karachi", region: "asia-south1", timeoutSeconds: 540 },
  async () => {
    const sources = await db.collection("jobSources").where("enabled", "==", true).get();
    let imported = 0, published = 0, held = 0, failed = 0;
    for (const sourceDoc of sources.docs) {
      const source = { id: sourceDoc.id, ...sourceDoc.data() };
      try {
        const records = await fetchSource(source);
        for (const raw of records.slice(0, 250)) {
          const job = normalizeVacancy(raw, source);
          const checks = verification(raw, source, job);
          job.verification = checks;
          // Auto-publish only deterministic high-confidence records from allowlisted
          // official domains with a future ISO deadline and all core fields.
          const verified = checks.sourceAllowlisted && checks.https && checks.requiredFields && checks.deadlineValid;
          job.status = verified ? "published" : "pending_verification";
          job.verification.method = "allowlist_and_required_fields";
          job.verification.autoPublished = verified;
          if (verified) job.publishedAt = admin.firestore.FieldValue.serverTimestamp();
          const fingerprint = `${source.id}_${Buffer.from(job.sourceUrl).toString("base64url").slice(0, 90)}`;
          await db.collection("vacancies").doc(fingerprint).set(job, { merge: true });
          imported++;
          if (verified) published++; else held++;
        }
        await sourceDoc.ref.update({ lastCheckedAt: admin.firestore.FieldValue.serverTimestamp(), lastError: null });
      } catch (e) {
        failed++;
        await sourceDoc.ref.update({ lastCheckedAt: admin.firestore.FieldValue.serverTimestamp(), lastError: clean(e.message, 500) });
      }
    }
    await db.collection("automationRuns").add({
      imported, published, held, failed,
      completedAt: admin.firestore.FieldValue.serverTimestamp(),
      mode: "allowlisted_feed_auto_publish"
    });
  }
);

exports.analyseCandidate = onCall({ region: "asia-south1" }, async request => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in required.");
  const { skills = [], education = "", city = "", experience = "" } = request.data || {};
  if (!Array.isArray(skills) || skills.length > 40) throw new HttpsError("invalid-argument", "Invalid skills list.");
  const snap = await db.collection("vacancies").where("status", "==", "published").limit(250).get();
  const terms = [...skills, education, experience, city].map(x => clean(x, 100).toLowerCase()).filter(Boolean);
  const matches = snap.docs.map(doc => {
    const v = doc.data();
    const haystack = [v.title, v.organization, v.category, v.location, v.education, v.experience, v.description, ...(v.skills || [])].join(" ").toLowerCase();
    const hits = terms.filter(t => t.length > 1 && haystack.includes(t));
    return { id: doc.id, title: v.title, organization: v.organization, location: v.location,
      sourceUrl: v.sourceUrl, deadline: v.deadline, educationCriteria: v.education,
      matchedTerms: hits, matchScore: terms.length ? Math.round(hits.length / terms.length * 100) : 0,
      note: "Keyword-based preliminary match only. Check the official notice for complete eligibility." };
  }).filter(x => x.matchScore > 0).sort((a,b) => b.matchScore-a.matchScore).slice(0,20);
  return { status: "preliminary_matches", matches };
});

exports.saveAlertPreferences = onCall({ region: "asia-south1" }, async request => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in required.");
  const { whatsappNumber, skills = [], locations = [], consent = false } = request.data || {};
  if (!consent) throw new HttpsError("failed-precondition", "WhatsApp opt-in consent is required.");
  if (typeof whatsappNumber !== "string" || !/^\\+[1-9]\\d{7,14}$/.test(whatsappNumber)) {
    throw new HttpsError("invalid-argument", "Enter WhatsApp number in international format, e.g. +923001234567.");
  }
  await db.collection("jobAlerts").doc(request.auth.uid).set({
    whatsappNumber, skills: skills.slice(0,40), locations: locations.slice(0,20),
    whatsappConsent: true, consentAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(), status: "preferences_saved"
  }, { merge: true });
  return { status: "saved", message: "Preferences saved. WhatsApp sending activates after provider configuration." };
});


// Employer job posting: first 20 approved submissions per employer account are free.
// The allowance is lifetime per employer UID; active employer membership unlocks further posts.
exports.postEmployerJob = onCall({ region: "asia-south1" }, async request => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in as an employer to post a vacancy.");
  const uid = request.auth.uid;
  const data = request.data || {};
  const required = ["title", "organization", "category", "location", "education", "description", "deadline", "sourceUrl"];
  for (const field of required) {
    if (!clean(data[field], 3000)) throw new HttpsError("invalid-argument", `Missing required field: ${field}`);
  }
  if (!validHttpUrl(data.sourceUrl)) throw new HttpsError("invalid-argument", "Provide a secure HTTPS application or official vacancy URL.");
  if (!hasFutureDeadline(data.deadline)) throw new HttpsError("invalid-argument", "Deadline must be a future date in YYYY-MM-DD format.");
  if (!ALLOWED_CATEGORIES.includes(data.category)) throw new HttpsError("invalid-argument", "Choose a supported job category.");

  const employerRef = db.collection("employers").doc(uid);
  const postRef = db.collection("employerSubmissions").doc();
  const result = await db.runTransaction(async tx => {
    const employerSnap = await tx.get(employerRef);
    const employer = employerSnap.exists ? employerSnap.data() : {};
    const used = Number(employer.freePostsUsed || 0);
    const membershipActive = employer.membershipStatus === "active" &&
      employer.membershipExpiresAt && employer.membershipExpiresAt.toDate() > new Date();
    if (used >= 20 && !membershipActive) {
      throw new HttpsError("failed-precondition", "Your 20 free job posts have been used. Activate employer membership to post more jobs.");
    }
    tx.set(postRef, {
      employerUid: uid,
      title: clean(data.title, 180),
      organization: clean(data.organization, 180),
      category: data.category,
      location: clean(data.location, 160),
      education: clean(data.education, 500),
      experience: clean(data.experience, 300),
      age: clean(data.age, 250),
      domicile: clean(data.domicile, 250),
      description: clean(data.description, 3000),
      deadline: clean(data.deadline, 80),
      sourceUrl: clean(data.sourceUrl, 1000),
      status: "pending_review",
      billing: used < 20 ? "free_allowance" : "employer_membership",
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
    tx.set(employerRef, {
      freePostsUsed: used < 20 ? used + 1 : used,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    return { submissionId: postRef.id, freePostsUsed: used < 20 ? used + 1 : used, status: "pending_review" };
  });
  return result;
});
