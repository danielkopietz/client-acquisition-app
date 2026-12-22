// ─────────────────────────────────────────────────────────────
// KONFIGURATION – hier anpassen
// ─────────────────────────────────────────────────────────────
const CONFIG = {
  AUTH0_DOMAIN: "login.automatisierungen-ki.de",
  AUTH0_CLIENT_ID: "alAJW2uzmK4f55iAvRC3JhwMND0rbRUT",
  AUTH0_AUDIENCE: "https://api.automatisierungen-ki.de",
  API_BASE: "https://api.automatisierungen-ki.de",
  N8N_WEBHOOK_BASE: "https://automatisierung.automatisierungen-ki.de/webhook",
  POLL_INTERVAL: 5000,
};

// ─────────────────────────────────────────────────────────────
// TENANT POLICIES – Auswahl-Analyse sauber pro Kunde trennen
// ─────────────────────────────────────────────────────────────
const COMPANY_IDS = Object.freeze({
  KOPIETZ_KI: 1,
  BRAND4SOCIAL: 2,
  VIRALITYFILMS: 3,
  COMPANY4_RECRUITING: 4,
  RC360: 6,
  ISY_MARKETING: 7
});

function getCurrentCompanyId() {
  return Number(companyData?.id || 0);
}

function isKopietzCompany() {
  return getCurrentCompanyId() === COMPANY_IDS.KOPIETZ_KI;
}

function isBrand4SocialCompany() {
  return getCurrentCompanyId() === COMPANY_IDS.BRAND4SOCIAL;
}

function isViralityFilmsCompany() {
  return getCurrentCompanyId() === COMPANY_IDS.VIRALITYFILMS;
}

function isCompany4RecruitingCompany() {
  return getCurrentCompanyId() === COMPANY_IDS.COMPANY4_RECRUITING;
}

function isRC360Company() {
  return getCurrentCompanyId() === COMPANY_IDS.RC360;
}

function isISYMarketingCompany() {
  return getCurrentCompanyId() === COMPANY_IDS.ISY_MARKETING;
}

// WF02 stores the canonical audit below score_breakdown.isy_website_analysis.
// Keep a backward-compatible fallback for runs created before the migration.
function getIsyWebsiteAnalysis(lead) {
  const parse = value => {
    if (value && typeof value === "object") return value;
    if (typeof value !== "string") return null;
    try { return JSON.parse(value); } catch (_) { return null; }
  };
  const breakdown = parse(lead?.score_breakdown);
  const nested = breakdown?.isy_website_analysis ?? breakdown;
  if (nested && typeof nested === "object" && (nested.summary || nested.findings || nested.company_profile)) return nested;
  const marketing = parse(lead?.marketing_analysis);
  const marketingNested = marketing?.isy_website_analysis ?? marketing;
  return marketingNested && typeof marketingNested === "object" ? marketingNested : {};
}

function getFindingLabel(status) {
  return ({
    pass: "Gut",
    good: "Gut",
    fail: "Handlungsbedarf",
    issue: "Handlungsbedarf",
    partial: "Teilweise",
    unknown: "Nicht beurteilbar",
    manual_review: "Manuell prüfen"
  })[String(status || "").toLowerCase()] || "Nicht beurteilbar";
}

function getFindingDisplayStatus(finding) {
  const raw = String(finding?.status || "").toLowerCase();
  if (raw === "unknown" && String(finding?.evidence || finding?.explanation || "").trim()) {
    return "Beleg vorhanden";
  }
  return getFindingLabel(raw);
}

function getFindingSignal(finding) {
  const status = String(finding?.status || "").toLowerCase();
  if (["pass", "good"].includes(status)) return "green";
  if (["fail", "issue"].includes(status)) return "red";
  return "yellow";
}

function getAuditGrade(counts, total) {
  const quality = total ? (counts.green + counts.yellow * 0.5) / total : 0;
  if (quality >= 0.8 && counts.red === 0) return "A";
  if (quality >= 0.6) return "B";
  return "C";
}

function findingText(item, fallback = "") {
  return item?.explanation || item?.evidence || item?.business_impact || fallback;
}

function analysisBulletText(item, fallback = "") {
  if (typeof item === "string") return item.trim();
  if (!item || typeof item !== "object") return fallback;
  return String(item.title || item.summary || item.criterion || item.recommended_action || item.evidence || fallback).trim();
}

function usesCompany1Crm() {
  return isKopietzCompany() || isRC360Company();
}

function usesAdvancedManufacturingScan() {
  return isViralityFilmsCompany() || isRC360Company() || isISYMarketingCompany();
}

function usesSharedSalesCrm() {
  return isKopietzCompany() || isViralityFilmsCompany() || isCompany4RecruitingCompany() || isRC360Company() || isISYMarketingCompany();
}

const K1_PIPELINE_CRM_STATUSES = [
  "analyzed",
  "email_sent",
  "email_opened",
  "bounced",
  "video_opened",
  "meeting",
  "won",
  "existing_customer",
  "no_interest",
  "lost"
];

function getSelectedAnalysisPolicy() {
  if (isKopietzCompany()) {
    return {
      enabled: true,
      key: "kopietz_ki_solution",
      maxLeads: 50,
      requiresCallApproval: false,
      allowedStatuses: ["hubspot_imported", "new", "no_email", "ready", "enriched", "contact_confirmed", "ready_for_analysis", "called", "approved"]
    };
  }

  if (isBrand4SocialCompany()) {
    return {
      enabled: true,
      key: "brand4social",
      maxLeads: 20,
      requiresCallApproval: false,
      allowedStatuses: ["hubspot_imported", "new", "no_email", "ready", "contact_confirmed"]
    };
  }

  if (isViralityFilmsCompany()) {
    return {
      enabled: true,
      key: "viralityfilms",
      maxLeads: 50,
      requiresCallApproval: true,
      allowedStatuses: ["new", "no_email", "contact_confirmed", "ready_for_analysis", "called", "approved", "ready"]
    };
  }

  if (isCompany4RecruitingCompany()) {
    return {
      enabled: true,
      key: "company4_recruiting",
      maxLeads: 750,
      videoLimit: 250,
      emailOnlyLimit: 500,
      creditsMode: "video_only",
      requiresCallApproval: false,
      allowedStatuses: ["new", "no_email", "ready", "enriched", "contact_confirmed"]
    };
  }

  if (isRC360Company()) {
    return {
      enabled: true,
      key: "rc360",
      maxLeads: 50,
      requiresCallApproval: false,
      allowedStatuses: [
        "hubspot_imported",
        "new",
        "no_email",
        "ready",
        "outreach_failed",
        "contact_confirmed",
        "ready_for_analysis",
        "called",
        "approved",
        "enriched"
      ]
    };
  }

  if (isISYMarketingCompany()) {
    return {
      enabled: true,
      key: "isy_marketing",
      maxLeads: 50,
      requiresCallApproval: false,
      allowedStatuses: ["new", "no_email", "ready", "enriched", "contact_confirmed", "ready_for_analysis"]
    };
  }

  return {
    enabled: false,
    key: "unsupported",
    maxLeads: 0,
    requiresCallApproval: false,
    allowedStatuses: []
  };
}

function getLeadEmail(lead) {
  if (!lead) return "";

  // Company 3 bearbeitet Kontaktdaten manuell im Dashboard.
  // Deshalb hat die manuelle E-Mail Vorrang vor automatisch gefundenen E-Mail-Feldern.
  if (usesCompany1Crm() || isViralityFilmsCompany()) {
    return firstEmail(lead.email || lead.final_email || lead.findymail_email || lead.imprint_email);
  }

  return firstEmail(lead.final_email || lead.findymail_email || lead.email || lead.imprint_email);
}

function firstEmail(value) {
  const match = String(value || "").match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match ? match[0] : "";
}

// Actor payloads occasionally contain nested objects or comma-joined fields.
// Never leak JavaScript's "[object Object]" into the customer-facing UI.
function displayValue(value, fallback = "Nicht erkannt") {
  if (value == null || value === "") return fallback;
  if (Array.isArray(value)) {
    const values = value.map(v => displayValue(v, "")).filter(Boolean);
    return values.length ? [...new Set(values)].join(", ") : fallback;
  }
  if (typeof value === "object") {
    const candidate = value.name || value.title || value.label || value.value || value.text || value.url;
    return candidate ? displayValue(candidate, fallback) : fallback;
  }
  const text = String(value).replace(/\[object Object\]/g, "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function displayEmail(value) {
  return firstEmail(value) || "Nicht erkannt";
}

function polishIsyAuditPanels(lead, analysis) {
  if (!isISYMarketingCompany() || !analysis) return;
  const raw = analysis.raw_sources || {};
  // Website-QA is the authoritative audit source. Older runs only populated
  // `pagespeed`, so keep that as a fallback for backwards compatibility.
  const qa = Array.isArray(raw.websiteQa) ? (raw.websiteQa[0] || {}) : (raw.websiteQa || {});
  const metric = (label, value, note = "") => `<div class="premium-metric"><span>${esc(label)}</span><strong>${esc(displayValue(value))}</strong>${note ? `<small>${esc(note)}</small>` : ""}</div>`;
  const ps = raw.pagespeed || {};
  const performance = qa.performanceScore ?? ps.performance;
  const seoScore = qa.seoScore ?? ps.seo;
  const accessibility = qa.accessibilityScore ?? ps.accessibility;
  const pageCount = (Array.isArray(raw.pages) && raw.pages.length) || Number(qa.pagesChecked) || 0;
  const pct = value => value == null || value === "" ? "Nicht verfügbar" : `${Math.round(Number(value) * (Number(value) <= 1 ? 100 : 1))}%`;
  const metricsEl = document.getElementById("isyAuditMetrics");
  if (metricsEl) metricsEl.innerHTML = `<div class="section-heading"><strong>Messwerte</strong><span class="source-badge">Automatisch geprüft</span></div><div class="metric-grid premium-metric-grid">${metric("PageSpeed Mobile", pct(performance), "Website-QA / Lighthouse")}${metric("SEO", pct(seoScore), "Website-QA / Lighthouse")}${metric("Barrierefreiheit", pct(accessibility), "Website-QA / Lighthouse")}${metric("Analysierte Seiten", pageCount, "Website-Crawler")}</div>`;
  const techEl = document.getElementById("isyTechnicalData");
  if (techEl) {
    const stack = Array.isArray(raw.techStack) ? raw.techStack : [];
    const names = [...new Set(stack.flatMap(row => [row?.name, row?.technology, row?.product, ...(row?.technologies || []), ...(row?.detectedTechnologies || [])]).map(v => typeof v === "string" ? v : v?.name || v?.technology || v?.title).filter(Boolean).map(String))].slice(0, 12);
    const pages = Array.isArray(raw.seoPages) ? raw.seoPages : [];
    const audits = Array.isArray(raw.technicalAudit) ? raw.technicalAudit : [];
    const issues = audits.reduce((n, row) => n + Number(row?.issuesCount || row?.issues?.length || row?.errors?.length || 0), 0) || Number(qa.seoIssueCount || 0);
    const h1 = pages.filter(p => Number(p.h1Count) > 0).length;
    const qaMissingH1 = Number(String((qa.topIssues || []).find(x => /missing h1/i.test(String(x))) || "").match(/(\d+)\s*page/i)?.[1] || 0);
    const missingH1 = pages.length ? pages.filter(p => Number(p.h1Count) === 0).length : qaMissingH1;
    const multipleH1 = pages.filter(p => Number(p.h1Count) > 1).length;
    const missingMeta = pages.filter(p => !p.metaDescription).length;
    const rows = pages.slice(0, 12).map(p => `<div class="seo-page-row"><span class="seo-page-url">${esc(displayValue(p.url, "Unbekannte Seite"))}</span><span><b>H1</b> ${esc(p.h1Count ?? 0)}</span><span><b>Title</b> ${esc(p.titleLength ?? 0)}</span><span><b>Meta</b> ${esc(p.metaDescriptionLength ?? 0)}</span></div>`).join("");
    const totalPages = pages.length || pageCount;
    const h1Present = pages.length ? h1 : Math.max(0, totalPages - missingH1);
    techEl.innerHTML = `<div class="section-heading"><strong>Technik, HTML &amp; SEO</strong><span class="source-badge">Crawler + Tech-Stack-Actor</span></div><div class="metric-grid premium-metric-grid">${metric("System / CMS", names, "Erkannte Technologien")}${metric("SEO-Audit-Seiten", audits.length || totalPages)}${metric("Technische Hinweise", issues || "Keine")}${metric("H1 vorhanden", `${h1Present}/${totalPages}`)}${metric("H1 fehlt", missingH1)}${metric("Mehrere H1", multipleH1)}${metric("Meta Description fehlt", missingMeta)}</div>${rows ? `<div class="seo-page-list"><div class="seo-page-head"><span>Seite</span><span>H1</span><span>Title</span><span>Meta</span></div>${rows}</div>` : `<div class="data-note">Keine seitenweisen SEO-Daten verfügbar; aggregierte Website-QA-Werte werden angezeigt.</div>`}`;
  }
  const googleEl = document.getElementById("isyGoogleData");
  if (googleEl) {
    const g = (Array.isArray(raw.googleMaps) && raw.googleMaps[0]) || (Array.isArray(raw.googleReviews) && raw.googleReviews[0]);
    googleEl.innerHTML = g
      ? `<div class="section-heading"><strong>Google / Local SEO</strong><span class="source-badge">Externe Quelle</span></div><div class="metric-grid premium-metric-grid">${metric("Unternehmen", g.title || g.name || lead.lead_name)}${metric("Bewertung", g.rating, "Google")}${metric("Anzahl Bewertungen", g.reviewsCount ?? g.reviews, "Google")}${metric("Telefon", g.phone || lead.phone)}${metric("Website", g.website || lead.website)}</div>`
      : `<div class="section-heading"><strong>Google / Local SEO</strong><span class="source-badge source-muted">Nicht verifiziert</span></div><div class="data-note">Keine belastbaren Google-Daten aus der externen Quelle. Das ist kein Beweis, dass kein Profil existiert.</div>`;
  }
}

function cleanCity(value) {
  return String(value || "").replace(/\s+/g, " ")
    .replace(/(Handelsregister|Umsatzsteuer(?:-Identifikationsnummer)?|Steuernummer|Registergericht|Amtsgericht).*$/i, "")
    .trim();
}

function getLeadContactPerson(lead) {
  if (!lead) return "–";

  const isPlausiblePersonName = value => {
    const text = String(value || "").trim();
    if (!text || text.length < 3 || text.length > 100) return false;
    if (/\b(system(?:en)?|inhalte|inhalt|keine angabe|unbekannt|firma|unternehmen|geschäftsführung|geschäftsführer|n\/a)\b/i.test(text)) return false;
    const parts = text.split(/\s+/).filter(Boolean);
    return parts.length >= 2 && parts.every(part => /^[\p{L}.'-]+$/u.test(part));
  };
  const cleanPerson = value => isPlausiblePersonName(value) ? String(value).trim() : "";

  const ownerName = lead.inhaber_vorname
    ? `${lead.inhaber_vorname} ${lead.inhaber_nachname || ""}`.trim()
    : "";

  if (isViralityFilmsCompany()) {
    return cleanPerson(lead.contact_person) || cleanPerson(ownerName) || cleanPerson(lead.managing_director) || "–";
  }

  return cleanPerson(ownerName) || cleanPerson(lead.contact_person) || cleanPerson(lead.managing_director) || "–";
}

function getLeadDisplayStatus(lead) {
  if (!lead) return "new";

  const crmStatus = String(lead.crm_status || "").toLowerCase();
  if (
    usesSharedSalesCrm() &&
    (usesCompany1Crm()
      ? K1_PIPELINE_CRM_STATUSES
      : ["follow_up", "meeting", "won", "lost", "existing_customer", "no_interest"]
    ).includes(crmStatus)
  ) return crmStatus;

  const outreachStatus = String(lead.outreach_status || "").toLowerCase();
  const status = String(lead.status || "").toLowerCase();
  const outreachPriority = [
    "replied",
    "bounced",
    "unsubscribed",
    "email_clicked",
    "email_opened",
    "email_sent",
    "manual_override",
    "paused",
    "skipped",
    "completed",
    "sent",
    "active"
  ];

  if (outreachPriority.includes(outreachStatus)) return outreachStatus;
  if (status === "outreach_active" && outreachStatus) return outreachStatus;
  return status || outreachStatus || "new";
}

// Company 2 speichert die fachlichen Stati in `status` und `outreach_status`.
// Der Filter wird daraus dynamisch aufgebaut, damit Workflow- und UI-Werte
// nicht mehr auseinanderlaufen.
const B4S_OUTREACH_ALL_FILTER = "__b4s_outreach_all__";
const B4S_OUTREACH_FILTER_STATUSES = new Set([
  "outreach_active",
  "email_sent",
  "email_opened",
  "email_clicked",
  "replied",
  "bounced",
  "unsubscribed",
  "manual_override",
  "paused",
  "skipped",
  "outreach_completed"
]);
const B4S_STATUS_FILTER_ORDER = [
  "new",
  "hubspot_imported",
  "ready",
  "contact_confirmed",
  "no_email",
  "processing",
  "analyzed",
  "analysed",
  "enriched",
  "qualified",
  "video_requested",
  "video_ready",
  "outreach_active",
  "email_sent",
  "email_opened",
  "email_clicked",
  "replied",
  "bounced",
  "unsubscribed",
  "manual_override",
  "paused",
  "skipped",
  "outreach_completed",
  "archived"
];

function getB4SStatusFilterKey(lead) {
  const displayStatus = String(getLeadDisplayStatus(lead) || "new").toLowerCase();
  return ["active", "sent", "outreach_active"].includes(displayStatus)
    ? "outreach_active"
    : displayStatus;
}

function isB4SOutreachLead(lead) {
  const displayStatus = getB4SStatusFilterKey(lead);
  const status = String(lead?.status || "").toLowerCase();
  const outreachStatus = String(lead?.outreach_status || "").toLowerCase();

  return B4S_OUTREACH_FILTER_STATUSES.has(displayStatus) ||
    status === "outreach_active" ||
    status === "outreach_completed" ||
    ["active", "sent", "completed"].includes(outreachStatus);
}

function syncB4SStatusFilter() {
  if (!isBrand4SocialCompany()) return;

  const select = document.getElementById("statusFilter");
  if (!select) return;

  const selectedValue = select.value;
  const counts = new Map();
  let outreachCount = 0;

  leads.forEach(lead => {
    const key = getB4SStatusFilterKey(lead);
    counts.set(key, (counts.get(key) || 0) + 1);
    if (isB4SOutreachLead(lead)) outreachCount += 1;
  });

  const statuses = [...counts.keys()].sort((a, b) => {
    const aIndex = B4S_STATUS_FILTER_ORDER.indexOf(a);
    const bIndex = B4S_STATUS_FILTER_ORDER.indexOf(b);
    const safeA = aIndex === -1 ? Number.MAX_SAFE_INTEGER : aIndex;
    const safeB = bIndex === -1 ? Number.MAX_SAFE_INTEGER : bIndex;
    return safeA - safeB || formatStatusLabel(a).localeCompare(formatStatusLabel(b), "de");
  });

  select.replaceChildren();

  const addOption = (value, label) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    select.appendChild(option);
  };

  addOption("", `Alle Status (${leads.length})`);
  if (outreachCount > 0) {
    addOption(B4S_OUTREACH_ALL_FILTER, `Outreach gesamt (${outreachCount})`);
  }
  statuses.forEach(status => {
    addOption(status, `${formatStatusLabel(status)} (${counts.get(status)})`);
  });

  const selectedStillExists = [...select.options].some(option => option.value === selectedValue);
  select.value = selectedStillExists ? selectedValue : "";
}

function getLeadPipelineStatus(lead) {
  if (usesSharedSalesCrm()) {
    const status = String(lead?.status || "").toLowerCase();
    const crmStatus = String(lead?.crm_status || "").toLowerCase();
    const outreachStatus = String(lead?.outreach_status || "").toLowerCase();

    if (usesCompany1Crm() && K1_PIPELINE_CRM_STATUSES.includes(crmStatus)) return crmStatus;
    if (crmStatus === "analyzed") return "analyzed";
    if (crmStatus === "no_interest") return "no_interest";
    if (["lost", "disqualified"].includes(crmStatus || status)) return "lost";
    if (["existing_customer", "customer"].includes(crmStatus || status)) return "existing_customer";
    if ((crmStatus || status) === "won") return "won";
    if ((crmStatus || status) === "meeting") return "meeting";
    if (status === "bounced" || outreachStatus === "bounced") return "bounced";

    const videoWasOpened =
      status === "video_opened" ||
      lead?.pitchlane_video_opened === true ||
      Number(lead?.pitchlane_video_view_count || 0) > 0 ||
      Boolean(lead?.pitchlane_first_opened_at);
    if (videoWasOpened) return "video_opened";

    if (
      ["email_opened", "email_clicked", "replied"].includes(status) ||
      ["email_opened", "email_clicked", "replied"].includes(outreachStatus)
    ) return "email_opened";

    if (
      ["email_sent", "sent", "active", "outreach_active"].includes(status) ||
      ["email_sent", "sent", "active"].includes(outreachStatus) ||
      Boolean(lead?.outreach_sent_at)
    ) return "email_sent";

    return "analyzed";
  }

  const status = getLeadDisplayStatus(lead);
  if (isOutreachVisibleStatus(status)) return "sent";
  return status;
}

function isOutreachVisibleStatus(value) {
  return [
    "sent",
    "active",
    "outreach_active",
    "email_sent",
    "email_opened",
    "email_clicked",
    "replied",
    "bounced",
    "unsubscribed"
  ].includes(value);
}

function getLeadVideoUrl(lead) {
  if (!lead) return null;
  return lead.pitchlane_video_url || lead.video_url || null;
}

function isVideoProcessing(lead) {
  if (!lead) return false;

  return (
    lead.video_status === "pending" ||
    lead.video_status === "video_requested" ||
    lead.pitchlane_status === "pending" ||
    ["QUEUED_FOR_RECORDING", "RENDERING", "PROCESSING"].includes(lead.pitchlane_rendering_status)
  );
}

function getOutreachSyncLabel(lead) {
  const status = getLeadDisplayStatus(lead);
  const label = formatStatusLabel(status);

  if (lead?.pitchlane_hot_lead) return "Ja – Video vollständig angesehen";
  if (lead?.pitchlane_engagement_status) return `Ja – ${formatStatusLabel(lead.pitchlane_engagement_status)}`;
  if (isOutreachVisibleStatus(status)) return `Ja – ${label}`;
  return "Nein";
}

function isEditingCallApprovalForm() {
  if (!isViralityFilmsCompany() || !selectedLeadId) return false;

  const activeId = document.activeElement?.id;
  return [
    "callCompanyName",
    "callContactPerson",
    "callEmail",
    "callPhone",
    "callApproved",
    "callNotes", "callWebsite", "callAddress", "callIndustry", "crmNotes", "crmOwner", "crmStatus", "crmNextStep", "crmFollowUp"
  ].includes(activeId);
}

// ─────────────────────────────────────────────────────────────
// STATE
// ─────────────────────────────────────────────────────────────
let auth0Client = null;
let accessToken = null;
let currentUser = null;
let companyData = null;
let leads = [];
let scans = [];
let selectedLeadId = null;
let activeK1LeadListKey = "";
let activeScanId = null;
let scanPollTimer = null;
let activeQuickFilter = "all";
let activeArchiveMode = false;
let selectedAnalysisLeadIds = [];
let isStartingSelectedAnalysis = false;
let isArchivingSelectedLeads = false;
let isSavingCallApproval = false;

// ─────────────────────────────────────────────────────────────
// AUTH0 INIT
// ─────────────────────────────────────────────────────────────
async function initAuth() {
  try {
    auth0Client = await auth0.createAuth0Client({
      domain: CONFIG.AUTH0_DOMAIN,
      clientId: CONFIG.AUTH0_CLIENT_ID,
      authorizationParams: {
        redirect_uri: window.location.origin,
        audience: CONFIG.AUTH0_AUDIENCE,
        scope: "openid profile email"
      },
      cacheLocation: "localstorage",
      useRefreshTokens: true
    });

    // Nach Redirect-Callback verarbeiten
    if (window.location.search.includes("code=") || window.location.search.includes("error=")) {
      try {
        await auth0Client.handleRedirectCallback();
      } catch(cbErr) {
        console.warn("Callback Fehler:", cbErr);
      }
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    const isAuthenticated = await auth0Client.isAuthenticated();

    if (isAuthenticated) {
      currentUser = await auth0Client.getUser();
      try {
        accessToken = await auth0Client.getTokenSilently();
      } catch(tokenErr) {
        console.warn("Token silent Fehler:", tokenErr);
        accessToken = null;
      }
      await initApp();
    } else {
      await auth0Client.loginWithRedirect();
    }

  } catch (err) {
    console.error("Auth0 Fehler:", err);
    ceUnavailable("Anmeldung fehlgeschlagen. Bitte erneut anmelden.");
  }
}

// ─────────────────────────────────────────────────────────────
// APP INITIALISIERUNG (nach Login)
// ─────────────────────────────────────────────────────────────
async function initApp() {
  showLoader(true);
  try {
    // 1. Company zuerst laden – alle anderen Calls brauchen company_id
    await loadCompanyData();

    // 2. Parallel laden sobald company_id bekannt
    await Promise.all([loadStats(), loadScans(), loadLeads()]);

    setupUI();
    bindEvents();
    showLoader(false);
    showApp();
    startCrmReminderPolling();

    // 3. Nochmal laden nach App-Start um sicher alles zu haben
    setTimeout(async () => {
      await Promise.all([loadStats(), loadScans(), loadLeads()]);
    }, 500);

  } catch (err) {
    console.error("App init Fehler:",err);
    ceUnavailable("Der Kundenbereich konnte nicht geladen werden. Bitte erneut versuchen.");
  }
}

// ─────────────────────────────────────────────────────────────
// API HELPER
// ─────────────────────────────────────────────────────────────
async function apiRequest(path, options = {}) {
  const url = `${CONFIG.API_BASE}${path}`;
  const headers = {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${accessToken}`,
    ...options.headers
  };

  try {
    // Token ggf. aktualisieren
    accessToken = await auth0Client.getTokenSilently();
    headers["Authorization"] = `Bearer ${accessToken}`;

    const res = await fetch(url, { ...options, headers });

    if (res.status === 401) {
      await auth0Client.loginWithRedirect();
      return null;
    }

    if (!res.ok) {
      const responseText = await res.text();
      let err = {};
      try {
        err = responseText ? JSON.parse(responseText) : {};
      } catch {
        err = { details: responseText };
      }
      const detail = err.error || err.message || err.details || `API Fehler ${res.status}`;
      const stage = err.stage ? ` [${err.stage}]` : "";
      throw new Error(`${detail}${stage}`);
    }

    return await res.json();
  } catch (err) {
    console.error(`API ${path}:`, err);
    throw err;
  }
}

async function webhookRequest(path, body) {
  const url = `${CONFIG.N8N_WEBHOOK_BASE}${path}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`Webhook Fehler ${res.status}`);
  return await res.json().catch(() => ({}));
}

// ─────────────────────────────────────────────────────────────
// DATEN LADEN
// ─────────────────────────────────────────────────────────────
async function loadCompanyData() {
  try {
    const data = await apiRequest("/companies");
    const account = Array.isArray(data) ? (data.length === 1 ? data[0] : null) : data;
    if (!Number(account?.id) || (companyData && Number(account.id) !== getCurrentCompanyId())) {
      throw new Error("Kein eindeutiger Kundenbereich");
    }
    companyData = account;
    applyCompanyBranding();
    syncK1UploadUi();
  } catch (err) {
    console.warn("Company-Daten konnten nicht geladen werden:", err);
    throw err;
  }
}

async function loadStats() {
  try {
    const companyParam3 = companyData?.id ? `?company_id=${companyData.id}` : "";
    const data = await apiRequest(`/leads/stats${companyParam3}`);
    renderStats(data);
  } catch (err) {
    // Fallback: aus Leads berechnen
    renderStats(null);
  }
}

async function loadLeads(page = 1) {
  const request = ++ceLoadSequence;
  try {
    // company_id immer mitschicken wenn vorhanden
    const cid = companyData?.id;
    const companyParam = cid ? `&company_id=${cid}` : "";
    const archiveParam = activeArchiveMode ? "&archived=true" : "&archived=false";
    const leadLimit = Number(cid) === COMPANY_IDS.KOPIETZ_KI
      ? 8000
      : Number(cid) === COMPANY_IDS.BRAND4SOCIAL
        ? 700
        : 500;
    console.log("loadLeads company_id:", cid, "archive:", activeArchiveMode);
    const data = await apiRequest(`/leads?page=${page}&limit=${leadLimit}${archiveParam}${companyParam}`);
    if (request !== ceLoadSequence) return;
    const items = Array.isArray(data) ? data : (data?.leads || data?.data);
    if (!Array.isArray(items) || items.some(l=>l.company_id!=null && Number(l.company_id)!==getCurrentCompanyId())) {
      throw new Error("Unerwartete Lead-Daten");
    }
    leads = items;
    ceById("ceWarning").hidden = true;
    setText("statusText","API verbunden");
    ceById("statusDot").classList.remove("ce-error");
    selectedAnalysisLeadIds = selectedAnalysisLeadIds.filter(id => {
      const lead = leads.find(l => Number(l.id) === Number(id));
      return lead && isLeadSelectableForBulkActions(lead);
    });
    console.log("Leads geladen:", leads.length);
    renderAll();
    // Drawer nur neu rendern, wenn gerade kein VF-Kontaktformular bearbeitet/gespeichert wird.
    if (selectedLeadId && !isSavingCallApproval && !isEditingCallApprovalForm()) {
      renderDrawer(selectedLeadId);
    }
  } catch (err) {
    if(request!==ceLoadSequence)return;
    console.error("Leads laden:",err);
    ceById("ceWarning").hidden=false;
    setText("ceWarning","Die Lead-Liste konnte nicht geladen werden. Bitte die Seite neu laden.");
    setText("statusText","Ladefehler");
    ceById("statusDot").classList.add("ce-error");
    leads = [];
    renderAll();
  }
}

async function loadScans() {
  try {
    const companyParam2 = companyData?.id ? `&company_id=${companyData.id}` : "";
    const data = await apiRequest(`/scans?limit=10${companyParam2}`);
    scans = Array.isArray(data) ? data : (data.scans || data.data || []);
    renderScans();
    renderRecentScans();
  } catch (err) {
    console.error("Scans laden:", err);
    scans = [];
  }
}

// ─────────────────────────────────────────────────────────────
// SCAN STARTEN
// ─────────────────────────────────────────────────────────────
async function startScan() {
  const industry = document.getElementById("industryInput").value.trim();
  const region = document.getElementById("regionInput").value.trim();
  const leadLimit = parseInt(document.getElementById("leadLimitInput").value, 10) || 25;

  if (!industry || !region) {
    showToast(
      usesAdvancedManufacturingScan()
        ? "Bitte Branche und Bundesland auswählen."
        : "Bitte Branche und Region eingeben.",
      "error"
    );
    return;
  }

  if (!companyData?.id) {
    showToast("Keine Company-ID gefunden.", "error");
    return;
  }

  const btn = document.getElementById("startScanBtn");
  const statusEl = document.getElementById("scanStatus");
  const statusText = document.getElementById("scanStatusText");

  btn.disabled = true;
  statusEl.classList.remove("hidden");
  statusText.textContent = "Scan wird erstellt…";

  // Basis-Payload
  const scanBody = {
    company_id: companyData.id,
    industry,
    region,
    lead_limit: leadLimit
  };

  // Company 3, 6 und 7 nutzen die erweiterten Scan-Parameter.
  if (usesAdvancedManufacturingScan()) {
    const county = (document.getElementById("company7CountyInput")?.value || "").trim();
    const city = (document.getElementById("vfCityInput")?.value || "").trim();
    const minEmp = parseInt(document.getElementById("vfMinEmpInput")?.value, 10) || (isViralityFilmsCompany() ? 51 : 1);
    const maxEmp = parseInt(document.getElementById("vfMaxEmpInput")?.value, 10) || (isViralityFilmsCompany() ? 200 : 100000);

    if (minEmp > maxEmp) {
      showToast("Mitarbeiter (von) darf nicht größer als Mitarbeiter (bis) sein.", "error");
      btn.disabled = false;
      statusEl.classList.add("hidden");
      return;
    }

    if (city) scanBody.city = city;
    if (isISYMarketingCompany()) {
      if (!county) {
        showToast("Bitte einen Landkreis auswählen.", "error");
        btn.disabled = false;
        statusEl.classList.add("hidden");
        return;
      }
      scanBody.county = county;
    }
    scanBody.min_employees = minEmp;
    scanBody.max_employees = maxEmp;
    scanBody.source = isViralityFilmsCompany() ? "apollo_outscraper" : "implisense_serper";
  }

  try {
    // 1. Scan in DB anlegen via API
    const scanData = await apiRequest("/scans", {
      method: "POST",
      body: JSON.stringify(scanBody)
    });

    const scanId = scanData?.scan?.id || scanData?.id || scanData?.scan_id;
    activeScanId = scanId;
    statusText.textContent = `Scan #${scanId} gestartet – analysiere Leads…`;

    // n8n wird bereits von der API getriggert
    addActivity("Scan gestartet", `Scan #${scanId} für "${industry}" in ${region} gestartet.`);
    showToast(`Scan #${scanId} läuft!`);

    // 3. Polling starten
    startScanPolling(scanId);

  } catch (err) {
    console.error("Scan starten:", err);
    showToast(`Fehler: ${err.message}`, "error");
    btn.disabled = false;
    statusEl.classList.add("hidden");
  }
}

function startScanPolling(scanId) {
  if (scanPollTimer) clearInterval(scanPollTimer);

  const statusText = document.getElementById("scanStatusText");

  scanPollTimer = setInterval(async () => {
    try {
      const scan = await apiRequest(`/scans/${scanId}`);
      const status = scan.status;

      if (status === "finished") {
        clearInterval(scanPollTimer);
        scanPollTimer = null;
        activeScanId = null;

        document.getElementById("startScanBtn").disabled = false;
        document.getElementById("scanStatus").classList.add("hidden");

        addActivity("Scan abgeschlossen", `Scan #${scanId}: ${scan.total_inserted || 0} Leads gespeichert.`);
        showToast(`Scan abgeschlossen! ${scan.total_inserted || 0} neue Leads.`, "success");

        await loadLeads();
        await loadScans();

      } else if (status === "processing") {
        const processed = scan.total_processed || 0;
        const found = scan.total_found || 0;
        statusText.textContent = `Scan läuft… ${processed}/${found} Leads verarbeitet`;

      } else if (status === "failed") {
        clearInterval(scanPollTimer);
        scanPollTimer = null;
        document.getElementById("startScanBtn").disabled = false;
        document.getElementById("scanStatus").classList.add("hidden");
        showToast("Scan fehlgeschlagen.", "error");
      }
    } catch (err) {
      console.warn("Scan-Status Fehler:", err);
    }
  }, CONFIG.POLL_INTERVAL);
}

// ─────────────────────────────────────────────────────────────
// VIDEO GENERIEREN
// ─────────────────────────────────────────────────────────────
async function generateVideo(leadId) {
  const lead = leads.find(l => l.id === leadId);
  if (!lead) return;

  document.getElementById("actionOutputText").textContent = "Video wird generiert…";
  document.getElementById("actionOutput").classList.remove("hidden");

  try {
    const res = await webhookRequest("/generate-video", {
      lead_id: leadId,
      company_id: companyData.id
    });

    if (res.success || res.status === "pending") {
      addActivity("Video generiert", `Pitchlane Video für ${lead.lead_name} wird gerendert.`);
      showToast("Video wird gerendert. Du wirst benachrichtigt wenn es fertig ist.");
      document.getElementById("actionOutputText").textContent = "Video-Rendering gestartet. Bitte warte einige Minuten – das Video erscheint automatisch hier.";
      startVideoPolling(leadId);
    } else {
      showToast(res.message || "Fehler beim Video-Start.", "error");
    }
  } catch (err) {
    showToast(`Video-Fehler: ${err.message}`, "error");
  }
}

function startVideoPolling(leadId) {
  let attempts = 0;
  const maxAttempts = 24; // 2 Minuten

  const timer = setInterval(async () => {
    attempts++;
    if (attempts > maxAttempts) {
      clearInterval(timer);
      return;
    }
    try {
      const data = await apiRequest(`/leads/${leadId}`);
      const readyVideoUrl = isBrand4SocialCompany()
        ? (data.pitchlane_video_url || data.video_url)
        : (data.video_status === "completed" ? data.video_url : null);

      if (readyVideoUrl) {
        clearInterval(timer);
        // Lead in Array aktualisieren
        const idx = leads.findIndex(l => l.id === leadId);
        if (idx >= 0) leads[idx] = data;
        if (selectedLeadId === leadId) renderDrawer(leadId);
        showToast("Video ist fertig!", "success");
      }
    } catch (err) {
      console.warn("Video-Poll:", err);
    }
  }, 5000);
}

// ─────────────────────────────────────────────────────────────
// OUTREACH ÜBERGEBEN
// ─────────────────────────────────────────────────────────────
async function sendToOutreach(leadId) {
  const lead = leads.find(l => l.id === leadId);
  if (!lead) return;

  document.getElementById("actionOutputText").textContent = "Wird übergeben…";
  document.getElementById("actionOutput").classList.remove("hidden");

  try {
    const res = await webhookRequest("/send-to-outreach", {
      lead_id: leadId,
      company_id: companyData.id
    });

    if (res.success) {
      addActivity("Outreach übergeben", `${lead.lead_name} wurde an Instantly übergeben.`);
      showToast(`${lead.lead_name} erfolgreich übergeben!`, "success");
      document.getElementById("actionOutputText").textContent = `Lead erfolgreich an Outreach übergeben.`;

      // Status im Array aktualisieren
      const idx = leads.findIndex(l => l.id === leadId);
      if (idx >= 0) leads[idx].outreach_status = "sent";
      renderLeadTable();
    } else {
      showToast(res.message || "Fehler bei Outreach-Übergabe.", "error");
      document.getElementById("actionOutputText").textContent = res.message || "Fehler.";
    }
  } catch (err) {
    showToast(`Outreach-Fehler: ${err.message}`, "error");
  }
}

// ─────────────────────────────────────────────────────────────
// E-MAIL ERNEUT ÜBER INSTANTLY SENDEN
// ─────────────────────────────────────────────────────────────
function canResendCompany3Email(lead) {
  if (!(usesCompany1Crm() || isViralityFilmsCompany()) || !lead) return false;
  if (isViralityFilmsCompany() && lead.call_approved !== true) return false;
  if (!getLeadEmail(lead)) return false;

  const resendableStatuses = new Set([
    "sent",
    "active",
    "email_sent",
    "email_opened",
    "email_clicked",
    "replied",
    "outreach_active",
    "outreach_completed"
  ]);

  return Boolean(
    lead.instantly_lead_id ||
    lead.outreach_sent_at ||
    resendableStatuses.has(String(lead.outreach_status || "").toLowerCase()) ||
    resendableStatuses.has(String(lead.status || "").toLowerCase())
  );
}

function syncCompany3ResendButton(lead) {
  let button = document.getElementById("resendInstantlyEmailBtn");

  if (!(usesCompany1Crm() || isViralityFilmsCompany())) {
    button?.remove();
    return;
  }

  const actionContainer = document.getElementById("saveCallApprovalBtn")?.parentElement;
  if (!actionContainer) return;

  if (!button) {
    button = document.createElement("button");
    button.id = "resendInstantlyEmailBtn";
    button.type = "button";
    button.className = "btn btn-ghost";
    button.style.cssText = "padding:9px 14px;font-size:13px;border:1px solid var(--border);";
    button.textContent = "E-Mail erneut senden";
    button.title = "Sendet die E-Mail mit den aktuell gespeicherten Kontaktdaten erneut über Instantly";
    button.addEventListener("click", () => {
      if (selectedLeadId) resendCompany3Email(selectedLeadId);
    });
    actionContainer.appendChild(button);
  }

  button.classList.toggle("hidden", !canResendCompany3Email(lead));
  button.disabled = false;
  button.textContent = "E-Mail erneut senden";
}

async function resendCompany3Email(leadId) {
  if (!(usesCompany1Crm() || isViralityFilmsCompany())) return;

  const lead = leads.find(item => Number(item.id) === Number(leadId));
  if (!lead || !canResendCompany3Email(lead)) {
    showToast("Der Lead ist noch nicht für einen Wiederholungsversand bereit.", "error");
    return;
  }

  const formLeadName = document.getElementById("callCompanyName")?.value.trim() || "";
  const formContactPerson = document.getElementById("callContactPerson")?.value.trim() || "";
  const formEmail = document.getElementById("callEmail")?.value.trim() || "";
  const formPhone = document.getElementById("callPhone")?.value.trim() || "";
  const email = formEmail || getLeadEmail(lead);
  const contactPerson = formContactPerson || lead.contact_person || lead.managing_director || "";
  const leadName = formLeadName || lead.lead_name || lead.company_name || "";
  const phone = formPhone || lead.phone || "";

  if (!email) {
    showToast("Bitte zuerst eine E-Mail-Adresse speichern oder eintragen.", "error");
    return;
  }

  if (!confirm(`Die E-Mail an ${email} wirklich erneut über Instantly senden?`)) return;

  const button = document.getElementById("resendInstantlyEmailBtn");
  if (button) {
    button.disabled = true;
    button.textContent = "Versand wird angefordert...";
  }

  try {
    const result = await apiRequest("/instantly/resend", {
      method: "POST",
      body: JSON.stringify({
        lead_id: Number(leadId),
        lead_name: leadName,
        contact_person: contactPerson,
        email,
        phone
      })
    });

    const requestedAt = result?.requested_at || new Date().toISOString();
    Object.assign(lead, {
      updated_at: requestedAt,
      instantly_lead_id: result?.instantly_lead_id || lead.instantly_lead_id,
      instantly_campaign_id: result?.instantly_campaign_id || lead.instantly_campaign_id,
      email: result?.email || email,
      final_email: result?.email || lead.final_email || email,
      final_email_type: result?.email ? "manual" : lead.final_email_type,
      contact_person: result?.contact_person || contactPerson,
      managing_director: result?.contact_person || contactPerson || lead.managing_director,
      phone: result?.phone || phone
    });

    addTimelineEntry(
      Number(leadId),
      "E-Mail erneut angefordert",
      `Wiederholungsversand an ${lead.contact_person ? `${lead.contact_person} <${lead.email}>` : lead.email} wurde bei Instantly angefordert.`
    );

    const actionOutput = document.getElementById("actionOutput");
    const actionOutputText = document.getElementById("actionOutputText");
    if (actionOutput && actionOutputText) {
      actionOutputText.textContent = result?.message || "Erneuter Versand wurde angefordert.";
      actionOutput.classList.remove("hidden");
    }

    renderDrawer(leadId);
    renderLeadTable();
    showToast("Erneuter E-Mail-Versand wurde mit aktuellen Kontaktdaten angefordert.", "success");
  } catch (error) {
    showToast(`Wiederholungsversand fehlgeschlagen: ${error.message}`, "error");
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "E-Mail erneut senden";
    }
  }
}

// ─────────────────────────────────────────────────────────────
// RC360 / COMPANY 6 – DIALFIRE CALL VORBEREITEN
// ─────────────────────────────────────────────────────────────
function syncDialfireCallButton(lead) {
  let button = document.getElementById("dialfireCallBtn");
  let recordingLink = document.getElementById("dialfireRecordingLink");

  if (!isRC360Company()) {
    button?.remove();
    recordingLink?.remove();
    return;
  }

  const actionContainer = document.getElementById("saveCallApprovalBtn")?.parentElement;
  if (!actionContainer) return;

  if (!button) {
    button = document.createElement("button");
    button.id = "dialfireCallBtn";
    button.type = "button";
    button.className = "btn btn-primary";
    button.style.cssText = "padding:9px 14px;font-size:13px;";
    button.addEventListener("click", () => {
      if (selectedLeadId) startDialfireCall(selectedLeadId);
    });
    actionContainer.prepend(button);
  }

  const phoneInput = document.getElementById("callPhone");
  if (phoneInput && phoneInput.dataset.dialfireInputBound !== "true") {
    phoneInput.dataset.dialfireInputBound = "true";
    phoneInput.addEventListener("input", () => {
      const activeLead = leads.find(item => Number(item.id) === Number(selectedLeadId));
      syncDialfireCallButton(activeLead || lead);
    });
  }

  const currentPhone = phoneInput?.value.trim() || lead?.phone || "";
  button.disabled = !currentPhone;
  button.textContent = currentPhone ? "Mit Dialfire anrufen" : "Keine Telefonnummer";
  button.title = currentPhone
    ? "Kontakt an Dialfire übergeben und Dialfire öffnen"
    : "Bitte zuerst eine Telefonnummer eintragen";

  const recordingUrl = String(lead?.dialfire_recording_url || "").trim();
  if (recordingUrl) {
    if (!recordingLink) {
      recordingLink = document.createElement("a");
      recordingLink.id = "dialfireRecordingLink";
      recordingLink.className = "btn btn-ghost";
      recordingLink.style.cssText = "padding:9px 14px;font-size:13px;border:1px solid var(--border);";
      recordingLink.target = "_blank";
      recordingLink.rel = "noopener noreferrer";
      recordingLink.textContent = "Aufzeichnung öffnen";
      actionContainer.appendChild(recordingLink);
    }
    recordingLink.href = recordingUrl;
    recordingLink.classList.remove("hidden");
  } else {
    recordingLink?.remove();
  }
}

async function startDialfireCall(leadId) {
  if (!isRC360Company()) return;

  const lead = leads.find(item => Number(item.id) === Number(leadId));
  if (!lead) return;

  const leadName = document.getElementById("callCompanyName")?.value.trim() || lead.lead_name || "";
  const contactPerson = document.getElementById("callContactPerson")?.value.trim() || lead.contact_person || "";
  const email = document.getElementById("callEmail")?.value.trim() || getLeadEmail(lead);
  const phone = document.getElementById("callPhone")?.value.trim() || lead.phone || "";
  const callNotes = document.getElementById("callNotes")?.value.trim() || lead.call_notes || "";

  if (!phone) {
    showToast("Bitte zuerst eine Telefonnummer eintragen.", "error");
    return;
  }

  // Das Fenster wird synchron zum Klick geöffnet, damit Browser-Popup-Blocker
  // die spätere Weiterleitung nach dem API-Aufruf nicht verhindern.
  const dialfireWindow = window.open("about:blank", "_blank");
  if (dialfireWindow) {
    dialfireWindow.opener = null;
    dialfireWindow.document.title = "Dialfire wird vorbereitet";
    dialfireWindow.document.body.innerHTML = "<p style='font-family:sans-serif;padding:24px'>Dialfire wird vorbereitet …</p>";
  }

  const button = document.getElementById("dialfireCallBtn");
  if (button) {
    button.disabled = true;
    button.textContent = "Dialfire wird vorbereitet …";
  }

  try {
    // Aktuelle Formularwerte zuerst speichern, damit der n8n-Workflow stets
    // den gerade sichtbaren und bestätigten Datenstand aus der API erhält.
    const savedLead = await apiRequest(`/leads/${leadId}`, {
      method: "PATCH",
      body: JSON.stringify({
        lead_name: leadName,
        contact_person: contactPerson,
        email,
        phone,
        call_notes: callNotes
      })
    });
    Object.assign(lead, savedLead || {}, { lead_name: leadName, contact_person: contactPerson, email, phone, call_notes: callNotes });

    const result = await apiRequest(`/leads/${leadId}/dialfire/prepare`, {
      method: "POST",
      body: JSON.stringify({})
    });

    Object.assign(lead, {
      dialfire_contact_id: result?.dialfire_contact_id || lead.dialfire_contact_id,
      dialfire_campaign_id: result?.campaign_id || lead.dialfire_campaign_id,
      dialfire_task_name: result?.task_name || lead.dialfire_task_name,
      dialfire_external_ref: result?.external_ref || lead.dialfire_external_ref,
      dialfire_last_status: "prepared",
      dialfire_call_requested_at: result?.requested_at || new Date().toISOString(),
      dialfire_call_requested_by: currentUser?.email || "dashboard",
      dialfire_last_error: null
    });

    addTimelineEntry(
      Number(leadId),
      "Dialfire vorbereitet",
      `Kontakt ${contactPerson || leadName} wurde für den Anruf an Dialfire übergeben.`
    );

    const openUrl = String(result?.open_url || "").trim();
    if (openUrl && dialfireWindow) {
      dialfireWindow.location.replace(openUrl);
    } else if (openUrl) {
      window.open(openUrl, "_blank", "noopener,noreferrer");
    } else {
      dialfireWindow?.close();
      showToast("Kontakt wurde übergeben, aber die Dialfire-URL fehlt.", "error");
    }

    renderDrawer(leadId);
    renderLeadTable();
    showToast("Kontakt wurde an Dialfire übergeben.", "success");
  } catch (error) {
    dialfireWindow?.close();
    showToast(`Dialfire konnte nicht geöffnet werden: ${error.message}`, "error");
  } finally {
    const currentLead = leads.find(item => Number(item.id) === Number(leadId));
    syncDialfireCallButton(currentLead || lead);
  }
}


// ─────────────────────────────────────────────────────────────
// TELEFONISCHE KONTAKTFREIGABE SPEICHERN
// ─────────────────────────────────────────────────────────────
async function disqualifyLead(leadId) {
  if (!(usesCompany1Crm() || isViralityFilmsCompany())) return;
  if (!confirm("Lead als 'Kein Interesse' markieren? Diese Aktion kann nicht rückgängig gemacht werden.")) return;
  try {
    const updatedLead = await apiRequest(`/leads/${leadId}`, {
      method: "PATCH",
      body: JSON.stringify({
        crm_status: "no_interest",
        status: "no_interest",
        call_notes: (document.getElementById("callNotes")?.value || "") + " [Kein Interesse – manuell markiert]"
      })
    });
    const idx = leads.findIndex(l => Number(l.id) === Number(leadId));
    if (idx >= 0) leads[idx] = { ...leads[idx], crm_status: "no_interest", ...updatedLead };
    addTimelineEntry(leadId, "Kein Interesse", "Lead wurde als 'Kein Interesse' markiert.");
    renderDrawer(leadId);
    renderLeadTable();
    showToast("Lead als 'Kein Interesse' markiert.", "success");
  } catch (err) {
    showToast("Fehler beim Speichern: " + err.message, "error");
  }
}

async function saveCallApproval(leadId) {
  const lead = leads.find(l => Number(l.id) === Number(leadId));
  if (!lead) return;

  const leadName = document.getElementById("callCompanyName")?.value.trim() || "";
  const contactPerson = document.getElementById("callContactPerson")?.value.trim() || "";
  const email = document.getElementById("callEmail")?.value.trim() || "";
  const phone = document.getElementById("callPhone")?.value.trim() || "";
  const address = document.getElementById("callAddress")?.value.trim() || "";
  const addressMatch = address.match(/^(.*?)(?:,\s*|\s+)(\d{5})\s+(.+)$/);
  const street = addressMatch ? addressMatch[1].trim() : address;
  const postalCode = addressMatch ? addressMatch[2] : "";
  const city = addressMatch ? addressMatch[3].trim() : "";
  const industry = document.getElementById("callIndustry")?.value.trim() || "";
  const website = document.getElementById("callWebsite")?.value.trim() || "";
  const callApproved = document.getElementById("callApproved")?.checked === true;
  const callNotes = document.getElementById("callNotes")?.value.trim() || "";

  if (!leadName) {
    showToast("Bitte den Firmennamen eintragen.", "error");
    return;
  }

  if (callApproved && !contactPerson) {
    showToast("Für die Freigabe bitte den zuständigen Ansprechpartner eintragen.", "error");
    return;
  }

  if (callApproved && !email) {
    showToast("Für die Freigabe muss eine E-Mail-Adresse hinterlegt sein.", "error");
    return;
  }

  const updates = {
    lead_name: leadName,
    contact_person: contactPerson,
    managing_director: contactPerson,
    email,
    phone,
    street,
    postal_code: postalCode,
    city,
    industry,
    website,
    call_approved: callApproved,
    call_notes: callNotes
  };

  const button = document.getElementById("saveCallApprovalBtn");
  const originalText = button?.textContent || "Kontakt & Freigabe speichern";

  try {
    isSavingCallApproval = true;

    if (button) {
      button.disabled = true;
      button.textContent = "Wird gespeichert…";
    }

    const updatedLead = await apiRequest(`/leads/${leadId}`, {
      method: "PATCH",
      body: JSON.stringify(updates)
    });

    // WICHTIG: leads-Array ZUERST aktualisieren, dann renderDrawer aufrufen
    // Sonst überschreibt renderDrawer die Felder mit alten Werten
    const index = leads.findIndex(l => Number(l.id) === Number(leadId));
    if (index >= 0) {
      const manualEmailUpdate = (usesCompany1Crm() || isViralityFilmsCompany())
        ? {
            final_email: email || updatedLead?.final_email || "",
            final_email_type: email ? "manual" : (updatedLead?.final_email_type || null)
          }
        : {};

      leads[index] = {
        ...leads[index],
        ...updates,
        ...(updatedLead || {}),
        ...manualEmailUpdate,
        // call_approved explizit sichern – PATCH gibt es im RETURNING zurück
        call_approved: updatedLead?.call_approved ?? callApproved
      };
    }

    const newVideoStarted = updatedLead?.wf02b_triggered === true;
    addTimelineEntry(
      leadId,
      newVideoStarted
        ? "Neues Video angefordert"
        : (callApproved ? "E-Mail-Freigabe erteilt" : "Kontaktdaten aktualisiert"),
      newVideoStarted
        ? `Empfänger auf ${contactPerson} <${email}> aktualisiert. WF02b für neues Video und Versand gestartet.`
        : (callApproved
            ? `Telefonische Freigabe für ${email} dokumentiert.`
            : "Kontaktdaten gespeichert; noch keine Versandfreigabe.")
    );

    renderDrawer(leadId);
    renderLeadTable();
    await loadStats();
    // Frische DB-Daten nach kurzem Delay laden (DB braucht Zeit zum Schreiben)
    setTimeout(() => loadLeads().catch(() => {}), 800);

    showToast(
      newVideoStarted
        ? "Kontakt gespeichert. Neues Video und Versand wurden gestartet."
        : (callApproved ? "Kontakt und Freigabe gespeichert." : "Kontaktdaten gespeichert."),
      "success"
    );
  } catch (err) {
    showToast(`Speichern fehlgeschlagen: ${err.message}`, "error");
  } finally {
    isSavingCallApproval = false;

    if (button) {
      button.disabled = false;
      button.textContent = originalText;
    }
  }
}

// ─────────────────────────────────────────────────────────────
// CRM SPEICHERN
// ─────────────────────────────────────────────────────────────
const VF_CRM_STATUS_OPTIONS = [
  ["analyzed", "Analysiert"],
  ["follow_up", "Follow-up offen"],
  ["meeting", "Termin gebucht"],
  ["won", "Gewonnen"],
  ["lost", "Verloren"],
  ["existing_customer", "Bereits Kunde"],
  ["no_interest", "Kein Interesse"]
];

const K1_CRM_STATUS_OPTIONS = [
  ["analyzed", "Analysiert"],
  ["email_sent", "Mail gesendet"],
  ["email_opened", "Mail geöffnet"],
  ["bounced", "Bounce"],
  ["video_opened", "Video geöffnet"],
  ["meeting", "Termin gebucht"],
  ["won", "Gewonnen"],
  ["existing_customer", "Bereits Kunde"],
  ["no_interest", "Kein Interesse"],
  ["lost", "Verloren"]
];

const DEFAULT_CRM_STATUS_OPTIONS = [
  ["new", "Neu"],
  ["qualified", "Qualifiziert"],
  ["cold_call", "Cold Call bereit"],
  ["in_progress", "In Bearbeitung"],
  ["video_ready", "Video bereit"],
  ["sent", "An Outreach übergeben"],
  ["follow_up", "Follow-up offen"],
  ["meeting", "Termin gebucht"],
  ["won", "Gewonnen"],
  ["lost", "Verloren"]
];

function normalizeViralityCrmStatus(status) {
  const value = String(status || "").toLowerCase();
  if (["follow_up", "meeting", "won", "lost", "existing_customer", "no_interest"].includes(value)) return value;
  if (["disqualified"].includes(value)) return "lost";
  if (["customer"].includes(value)) return "existing_customer";
  return "analyzed";
}

function normalizeK1CrmStatus(status) {
  const value = String(status || "").toLowerCase();
  if (K1_PIPELINE_CRM_STATUSES.includes(value)) return value;
  if (["follow_up", "ready", "enriched", "contact_confirmed", "ready_for_analysis"].includes(value)) return "analyzed";
  if (["sent", "active", "outreach_active"].includes(value)) return "email_sent";
  if (["email_clicked", "replied"].includes(value)) return "email_opened";
  if (["disqualified"].includes(value)) return "lost";
  if (["customer"].includes(value)) return "existing_customer";
  return "analyzed";
}

function toDatetimeLocalValue(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function configureCrmStatusOptions(lead) {
  const select = document.getElementById("crmStatus");
  if (!select) return;
  const options = usesCompany1Crm()
    ? K1_CRM_STATUS_OPTIONS
    : usesSharedSalesCrm()
      ? VF_CRM_STATUS_OPTIONS
      : DEFAULT_CRM_STATUS_OPTIONS;
  select.innerHTML = options
    .map(([value, label]) => `<option value="${value}">${esc(label)}</option>`)
    .join("");
  select.value = usesCompany1Crm()
    ? normalizeK1CrmStatus(getLeadPipelineStatus(lead))
    : usesSharedSalesCrm()
      ? normalizeViralityCrmStatus(lead?.crm_status || lead?.status)
    : (lead?.status || "new");
}

function renderAfterLeadMutation(leadId) {
  renderStatsFromLeads();
  renderTopLeads();
  renderLeadTable();
  renderPipeline();
  renderReports();
  renderK1DataQuality();
  renderK1CampaignCockpit();
  renderK1IcpLearning();
  if (selectedLeadId && Number(selectedLeadId) === Number(leadId)) renderDrawer(leadId);
}

async function saveCrmData(leadId) {
  const lead = leads.find(l => l.id === leadId);
  if (!lead) return;

  const updates = {
    notes: document.getElementById("crmNotes").value,
    owner: document.getElementById("crmOwner").value,
    next_step: document.getElementById("crmNextStep").value,
    follow_up: document.getElementById("crmFollowUp").value
      ? new Date(document.getElementById("crmFollowUp").value).toISOString()
      : ""
  };
  if (usesSharedSalesCrm()) {
    updates.crm_status = document.getElementById("crmStatus").value;
  } else {
    updates.status = document.getElementById("crmStatus").value;
  }

  try {
    const savedLead = await apiRequest(`/leads/${leadId}`, {
      method: "PATCH",
      body: JSON.stringify(updates)
    });

    // Nur den vom Server bestätigten Stand lokal übernehmen.
    const idx = leads.findIndex(l => Number(l.id) === Number(leadId));
    if (!savedLead || Number(savedLead.id) !== Number(leadId)) throw new Error("Keine Speicherbestätigung vom Server.");
    if (idx >= 0) leads[idx] = {
      ...leads[idx], ...updates, ...savedLead,
      crm_follow_up: savedLead.follow_up ?? null, crm_next_step:savedLead.next_step ?? "",
      crm_owner:savedLead.owner ?? "", crm_reminded_at:null, crm_snoozed_until:null
    };

    // Timeline-Eintrag
    addTimelineEntry(leadId, "CRM gespeichert", `Status: ${updates.crm_status || updates.status}`);
    showToast("Gespeichert!");
    renderAfterLeadMutation(leadId);
  } catch (err) {
    showToast(`Speichern fehlgeschlagen: ${err.message}`, "error");
  }
}

// Quick Actions
async function generateCallHook(leadId) {
  const lead = leads.find(l => l.id === leadId);
  if (!lead) return;

  const weaknesses = lead.weakness_tags || [];
  const hook = `"Mir ist aufgefallen, dass bei ${lead.lead_name} ${weaknesses.slice(0,2).join(" und ").toLowerCase()} sichtbar ist – das kostet täglich potenzielle Anfragen."`;

  document.getElementById("actionOutputText").textContent = hook;
  document.getElementById("actionOutput").classList.remove("hidden");
  addTimelineEntry(leadId, "Cold Call Hook", "Cold Call Hook wurde generiert.");
  showToast("Cold Call Hook generiert!");
}

async function generateMailDraft(leadId) {
  const lead = leads.find(l => l.id === leadId);
  if (!lead) return;

  const firstName = lead.inhaber_vorname || lead.contact_person?.split(" ")[0] || "dort";
  const compliment = lead.compliment || lead.sales_hook || "";
  const hook = lead.final_sales_hook || lead.sales_hook || "";

  const draft = `Betreff: Kurze Frage zu ${lead.lead_name}\n\nHallo ${firstName},\n\n${compliment}\n\n${hook}\n\nWäre ein kurzes Gespräch diese Woche möglich?\n\nBeste Grüße`;

  document.getElementById("actionOutputText").textContent = draft;
  document.getElementById("actionOutput").classList.remove("hidden");
  addTimelineEntry(leadId, "Erstmail erstellt", "Erstmail-Ansatz wurde generiert.");
  showToast("Erstmail generiert!");
}

// ─────────────────────────────────────────────────────────────
// BRANDING / MULTI-TENANT
// ─────────────────────────────────────────────────────────────
function applyCompanyBranding() {
  if (!companyData) return;

  // Tenant-spezifische Darstellungen bleiben strikt getrennt.
  document.documentElement.classList.toggle("tenant-company-1", isKopietzCompany());
  document.documentElement.classList.toggle("tenant-company-2", isBrand4SocialCompany());
  document.documentElement.classList.toggle("tenant-company-3", isViralityFilmsCompany());
  document.documentElement.classList.toggle("tenant-company-4", isCompany4RecruitingCompany());
  document.documentElement.classList.toggle("tenant-company-6", isRC360Company());
  document.documentElement.classList.toggle("tenant-company-7", isISYMarketingCompany());
  document.getElementById("isyAnalysisOnlyLabel")?.classList.toggle("hidden", !isISYMarketingCompany());
  document.documentElement.classList.toggle("company-k1-premium", isKopietzCompany());
  document.body?.classList.toggle("company-k1-premium", isKopietzCompany());

  // Firmenname
  if (companyData.company_name) {
    document.getElementById("sidebarCompanyName").textContent = companyData.company_name;
    document.title = `${companyData.company_name} – Client Acquisition OS`;
  }

  // Plan
  if (companyData.plan) {
    document.getElementById("sidebarPlan").textContent = companyData.plan;
  }

  // Credits
  const used = companyData.credits_used || 0;
  const total = companyData.credits_total || 0;
  const remaining = total - used;
  const pct = total > 0 ? Math.round((remaining / total) * 100) : 0;

  document.getElementById("sidebarCredits").textContent = remaining;
  document.getElementById("creditsBar").style.width = `${pct}%`;
  document.getElementById("creditsSub").textContent = `${remaining} / ${total} Credits verfügbar`;

  // Company 7 hat einen sicheren ISY-Fallback. Gespeicherte Farben dürfen
  // weiterhin aus der Company-Konfiguration kommen, leere/stale Werte führen
  // dadurch nicht mehr zum generischen Orange-Theme.
  const primaryColor = isISYMarketingCompany()
    ? (companyData.primary_color || "#0757b8")
    : companyData.primary_color;
  const secondaryColor = companyData.secondary_color || (isISYMarketingCompany() ? "#0757b8" : "");
  if (primaryColor) document.documentElement.style.setProperty("--accent", primaryColor);
  if (secondaryColor) document.documentElement.style.setProperty("--accent-2", secondaryColor);

  // Logo
  if (companyData.logo_url) {
    document.getElementById("sidebarLogo").src = companyData.logo_url;
    document.getElementById("loaderLogo").src = companyData.logo_url;
  }

  applyTenantCopy();
  ceBrand();
}

function setClosestLabelText(valueId, text) {
  const valueEl = document.getElementById(valueId);
  const labelEl = valueEl?.parentElement?.querySelector("p, .ts-label");
  if (labelEl) labelEl.textContent = text;
}

function setButtonText(selector, text) {
  const el = document.querySelector(selector);
  if (el) el.textContent = text;
}

function applyTenantCopy() {
  if (isISYMarketingCompany()) {
    const headers = document.querySelectorAll(".leads-table thead th");
    if (headers.length >= 10) {
      headers[2].textContent = "Ansprechpartner";
      headers[3].textContent = "Website-Scan";
      headers[4].textContent = "Befunde";
      headers[5].textContent = "Analyse";
      headers[6].textContent = "Sales Potential";
      headers[7].textContent = "Status";
      headers[8].textContent = "Prio";
    }
    setButtonText('[data-filter="no-ads"]', "Website-Befunde");
  }

  if (isRC360Company()) {
    document.querySelectorAll(".leads-table thead th").forEach(header => {
      const label = String(header.textContent || "").trim().toLowerCase();
      if (["website", "instagram", "meta ads"].includes(label)) header.style.display = "none";
    });
  }

  if (!isCompany4RecruitingCompany()) return;

  setText("topbarEyebrow", "RECRUITING OUTREACH OS");
  setClosestLabelText("topbarALeads", "Outreach");
  setClosestLabelText("statALeads", "Job-Signale");
  setClosestLabelText("statAvgScore", "Outreach aktiv");
  setClosestLabelText("statVideos", "Videos");

  const scanSub = document.querySelector(".scan-card .card-sub");
  if (scanSub) scanSub.textContent = "Stellenportale liefern neue Unternehmen mit Personalbedarf direkt ins Dashboard.";

  const opportunitiesSub = document.querySelector("#opportunitiesView .card-sub");
  if (opportunitiesSub) opportunitiesSub.textContent = "Unternehmen aus Stellenportalen auswählen und in Video- oder E-Mail-Kampagnen starten.";

  const toolbarKicker = document.querySelector(".selected-analysis-kicker");
  if (toolbarKicker) toolbarKicker.textContent = "Ausgewählte Kampagne";

  setButtonText('[data-filter="a-only"]', "Neu");
  setButtonText('[data-filter="no-ads"]', "Mit Job-Signal");
  setButtonText("#startSelectedAnalysisBtn", "Kampagne starten");

  const leadTableHeaders = document.querySelectorAll(".leads-table thead th");
  if (leadTableHeaders.length >= 10) {
    leadTableHeaders[1].textContent = "Unternehmen";
    leadTableHeaders[2].textContent = "Stelle";
    leadTableHeaders[3].textContent = "Kontakt";
    leadTableHeaders[4].textContent = "E-Mail";
    leadTableHeaders[5].textContent = "Website";
    leadTableHeaders[6].textContent = "Kampagne";
    leadTableHeaders[7].textContent = "Status";
    leadTableHeaders[8].textContent = "Ort";
  }
}

// ─────────────────────────────────────────────────────────────
// RENDER FUNCTIONS
// ─────────────────────────────────────────────────────────────
function renderAll() {
  ensureArchiveControls();
  renderK1LeadListFilter();
  syncB4SStatusFilter();
  renderStatsFromLeads();
  renderTopLeads();
  renderLeadTable();
  renderPipeline();
  renderReports();
  renderK1DataQuality();
  renderK1CampaignCockpit();
  renderK1IcpLearning();
}

function renderStats(data) {
  if (data) {
    setText("statLeads", data.total || 0);
    setText("statASP", data.asp_found || 0);
    setText("statEmail", data.email_found || 0);
    setText("statALeads", data.a_leads || 0);
    setText("statAvgScore", `${data.avg_score || 0}%`);
    setText("statVideos", data.videos || 0);
    setText("topbarLeads", data.total || 0);
    setText("topbarALeads", data.a_leads || 0);
    setText("archiveCount", data.archived || 0);
  }
}

function renderStatsFromLeads() {
  const scopedLeads = getK1ScopedLeads();
  const total = scopedLeads.length;
  setText("archiveModeLabel", activeArchiveMode ? "Archiv" : "Aktive Chancen");
  const aspFound = scopedLeads.filter(l => l.contact_person || l.managing_director).length;
  const emailFound = scopedLeads.filter(l => l.final_email || l.findymail_email || l.email).length;
  const aLeads = scopedLeads.filter(l => l.priority === "A").length;
  const avgScore = total > 0 ? Math.round(scopedLeads.reduce((s, l) => s + (l.opportunity_score || 0), 0) / total) : 0;
  const videos = scopedLeads.filter(l => l.video_status === "completed" || l.video_status === "ready" || l.video_url).length;

  setText("statLeads", total);
  setText("statASP", aspFound);
  setText("statEmail", emailFound);

  if (isCompany4RecruitingCompany()) {
    const jobSignals = scopedLeads.filter(l => l.jobs_found === true || getJobsCount(l) > 0).length;
    const outreachActive = scopedLeads.filter(l => isOutreachVisibleStatus(getLeadDisplayStatus(l))).length;
    setText("statALeads", jobSignals);
    setText("statAvgScore", outreachActive);
    setText("statVideos", videos);
    setText("topbarLeads", total);
    setText("topbarALeads", outreachActive);
    return;
  }

  setText("statALeads", aLeads);
  setText("statAvgScore", `${avgScore}%`);
  setText("statVideos", videos);
  setText("topbarLeads", total);
  setText("topbarALeads", aLeads);
}

function isArchivedLead(lead) {
  const archivedStatuses = ["archived", "completed", "done", "closed", "outreach_completed"];
  return archivedStatuses.includes(String(lead?.status || "").toLowerCase()) ||
    archivedStatuses.includes(String(lead?.crm_status || "").toLowerCase());
}

function getArchivePatchForLead(lead, archived = true) {
  return archived ? { status: "archived" } : { status: "new" };
}

async function setLeadArchived(leadId, archived = true) {
  const lead = leads.find(l => Number(l.id) === Number(leadId));
  if (!lead) return;

  const verb = archived ? "archivieren" : "reaktivieren";
  if (!window.confirm(`${lead.lead_name || "Lead"} wirklich ${verb}?`)) return;

  try {
    const update = getArchivePatchForLead(lead, archived);
    const savedLead = await apiRequest(`/leads/${leadId}`, {
      method: "PATCH",
      body: JSON.stringify(update)
    });

    leads = leads.filter(l => Number(l.id) !== Number(leadId));
    selectedAnalysisLeadIds = selectedAnalysisLeadIds.filter(id => Number(id) !== Number(leadId));
    closeDrawer();
    await Promise.all([loadStats(), loadLeads()]);
    addTimelineEntry(leadId, archived ? "Archiviert" : "Reaktiviert", `Lead wurde ${archived ? "ins Archiv verschoben" : "aus dem Archiv zurückgeholt"}.`);
    showToast(archived ? "Lead archiviert." : "Lead reaktiviert.", "success");
  } catch (err) {
    showToast(`Archiv-Aktion fehlgeschlagen: ${err.message}`, "error");
  }
}

function ensureArchiveControls() {
  const opportunitiesView = document.getElementById("opportunitiesView");
  if (!opportunitiesView || document.getElementById("archiveToggleBtn")) return;

  const target = opportunitiesView.querySelector(".card-sub") || opportunitiesView.querySelector(".card") || opportunitiesView.firstElementChild;
  if (!target) return;

  const wrapper = document.createElement("div");
  wrapper.id = "archiveControls";
  wrapper.style.cssText = "display:flex;gap:8px;align-items:center;justify-content:flex-end;margin:8px 0 12px;";
  wrapper.innerHTML = `
    <span id="archiveModeLabel" class="badge badge-new">Aktive Chancen</span>
    <button id="archiveToggleBtn" class="btn btn-ghost btn-sm" type="button">
      Archiv anzeigen <span id="archiveCount"></span>
    </button>
  `;

  target.insertAdjacentElement("afterend", wrapper);
  document.getElementById("archiveToggleBtn")?.addEventListener("click", async () => {
    activeArchiveMode = !activeArchiveMode;
    selectedAnalysisLeadIds = [];
    const btn = document.getElementById("archiveToggleBtn");
    if (btn) btn.textContent = activeArchiveMode ? "Aktive Chancen anzeigen" : "Archiv anzeigen";
    await loadLeads();
    await loadStats();
  });
}

function renderScans() {
  const container = document.getElementById("allScansTable");
  if (!scans.length) {
    container.innerHTML = '<div class="empty-state">Noch keine Scans.</div>';
    return;
  }
  container.innerHTML = scans.map(s => scanItemHTML(s)).join("");
}

function renderRecentScans() {
  const container = document.getElementById("recentScans");
  const recent = scans.slice(0, 5);
  if (!recent.length) {
    container.innerHTML = '<div class="empty-state">Noch keine Scans vorhanden.</div>';
    return;
  }
  container.innerHTML = recent.map(s => scanItemHTML(s)).join("");
}

function scanItemHTML(s) {
  return `
    <div class="scan-item">
      <div class="scan-item-info">
        <div class="scan-item-name">Scan #${s.id} – ${esc(s.industry || "")}</div>
        <div class="scan-item-meta">${esc(s.region || "")} · ${s.total_inserted || 0} Leads · ${formatDate(s.created_at)}</div>
      </div>
      <span class="scan-badge ${s.status}">${s.status}</span>
    </div>
  `;
}


// ─────────────────────────────────────────────────────────────
// SELECTED ANALYSIS – Lead-Auswahl für WF02
// ─────────────────────────────────────────────────────────────
function canUseSelectedAnalysis() {
  return getSelectedAnalysisPolicy().enabled === true;
}

function getCreditsRemaining() {
  if (!companyData) return 0;
  if (companyData.credits_remaining !== undefined && companyData.credits_remaining !== null) {
    return Number(companyData.credits_remaining) || 0;
  }
  return (Number(companyData.credits_total) || 0) - (Number(companyData.credits_used) || 0);
}

function getSelectedAnalysisSplit(count, policy = getSelectedAnalysisPolicy()) {
  if (policy.key !== "company4_recruiting") {
    return { videoCount: count, emailOnlyCount: 0, creditsRequired: count };
  }

  const videoCount = Math.min(count, policy.videoLimit || 250);
  const emailOnlyCount = Math.min(Math.max(0, count - videoCount), policy.emailOnlyLimit || 500);
  return { videoCount, emailOnlyCount, creditsRequired: videoCount };
}

function isLeadSelectable(lead) {
  if (!lead) return false;

  const policy = getSelectedAnalysisPolicy();
  if (!policy.enabled) return false;

  if (policy.requiresCallApproval) {
    return (
      lead.call_approved === true &&
      !!(lead.email || lead.final_email || lead.findymail_email) &&
      policy.allowedStatuses.includes(lead.status || "new")
    );
  }

  // Brand4Social: kein Call-Approval-Gate; nur noch nicht analysierte Leads auswählbar.
  return policy.allowedStatuses.includes(lead.status || "new");
}

function isLeadSelectableForBulkActions(lead) {
  if (!lead) return false;

  // Company 2 darf auch bereits analysierte bzw. im Outreach befindliche
  // aktive Leads markieren, um sie gesammelt zu archivieren.
  if (isBrand4SocialCompany()) {
    return !activeArchiveMode && !isArchivedLead(lead);
  }

  return isLeadSelectable(lead);
}

function getSelectionLimit() {
  return isBrand4SocialCompany() ? 700 : getSelectedAnalysisPolicy().maxLeads;
}

function getSelectedLeadRows() {
  const selectedIds = new Set(selectedAnalysisLeadIds.map(Number));
  return leads.filter(lead => selectedIds.has(Number(lead.id)));
}

function toggleAnalysisLead(leadId) {
  const id = Number(leadId);
  const lead = leads.find(l => Number(l.id) === id);
  if (!isLeadSelectableForBulkActions(lead)) return;

  if (selectedAnalysisLeadIds.includes(id)) {
    selectedAnalysisLeadIds = selectedAnalysisLeadIds.filter(x => x !== id);
  } else {
    const maxLeads = getSelectionLimit();
    if (selectedAnalysisLeadIds.length >= maxLeads) {
      showToast(
        isBrand4SocialCompany()
          ? `Für Company 2 können maximal ${maxLeads} Leads gleichzeitig ausgewählt werden.`
          : `Bitte maximal ${maxLeads} Leads pro Analyse-Run auswählen.`,
        "error"
      );
      return;
    }
    selectedAnalysisLeadIds = [...new Set([...selectedAnalysisLeadIds, id])];
  }

  renderLeadTable();
  renderK1CampaignCockpit();
}

function toggleAllVisibleAnalysisLeads() {
  const visible = filterLeads().filter(isLeadSelectableForBulkActions);
  const ids = visible.map(l => Number(l.id));
  if (!ids.length) return;

  const allSelected = ids.every(id => selectedAnalysisLeadIds.includes(id));
  if (allSelected) {
    selectedAnalysisLeadIds = selectedAnalysisLeadIds.filter(id => !ids.includes(id));
  } else {
    const maxLeads = getSelectionLimit();
    const remainingSlots = Math.max(0, maxLeads - selectedAnalysisLeadIds.length);
    const unselectedIds = ids.filter(id => !selectedAnalysisLeadIds.includes(id));
    const newIds = unselectedIds.slice(0, remainingSlots);

    selectedAnalysisLeadIds = [...new Set([...selectedAnalysisLeadIds, ...newIds])];

    if (newIds.length < unselectedIds.length) {
      showToast(
        isBrand4SocialCompany()
          ? `Es können maximal ${maxLeads} Company-2-Leads gleichzeitig ausgewählt werden.`
          : `Es können maximal ${maxLeads} Leads pro Lauf ausgewählt werden.`,
        "error"
      );
    }
  }

  renderLeadTable();
  renderK1CampaignCockpit();
}

function ensureBrand4SocialBulkArchiveButton() {
  const actions = document.querySelector("#selectedAnalysisToolbar .selected-analysis-actions");
  const existingButton = document.getElementById("archiveSelectedB4SBtn");
  const show = isBrand4SocialCompany() && !activeArchiveMode;

  if (existingButton) {
    existingButton.classList.toggle("hidden", !show);
    return existingButton;
  }
  if (!actions || !show) return null;

  const button = document.createElement("button");
  button.type = "button";
  button.id = "archiveSelectedB4SBtn";
  button.className = "btn btn-ghost";
  button.textContent = "Ausgewählte archivieren";
  button.addEventListener("click", archiveSelectedBrand4SocialLeads);

  const analysisButton = document.getElementById("startSelectedAnalysisBtn");
  actions.insertBefore(button, analysisButton || null);
  return button;
}

async function archiveSelectedBrand4SocialLeads() {
  if (!isBrand4SocialCompany() || activeArchiveMode || isArchivingSelectedLeads) return;

  const leadIds = getSelectedLeadRows()
    .filter(lead => !isArchivedLead(lead))
    .map(lead => Number(lead.id))
    .filter(Number.isInteger);

  if (!leadIds.length) {
    showToast("Bitte zuerst mindestens ein Unternehmen auswählen.", "error");
    return;
  }
  if (leadIds.length > 700) {
    showToast("Für Company 2 können maximal 700 Leads gleichzeitig archiviert werden.", "error");
    return;
  }
  if (!window.confirm(`${leadIds.length} ausgewählte Unternehmen wirklich ins Archiv verschieben?`)) return;

  isArchivingSelectedLeads = true;
  renderSelectedAnalysisToolbar();

  try {
    const result = await apiRequest("/leads/archive-selected", {
      method: "POST",
      body: JSON.stringify({ lead_ids: leadIds })
    });
    const archivedCount = Number(result?.archived_count || 0);
    selectedAnalysisLeadIds = [];
    closeDrawer();
    await Promise.all([loadStats(), loadLeads()]);
    addActivity("Leads archiviert", `${archivedCount} Company-2-Leads wurden gesammelt ins Archiv verschoben.`);
    showToast(`${archivedCount} Unternehmen wurden ins Archiv verschoben.`, "success");
  } catch (err) {
    showToast(`Sammelarchivierung fehlgeschlagen: ${err.message}`, "error");
  } finally {
    isArchivingSelectedLeads = false;
    renderSelectedAnalysisToolbar();
  }
}

function renderSelectedAnalysisToolbar() {
  const toolbar = document.getElementById("selectedAnalysisToolbar");
  const countEl = document.getElementById("selectedAnalysisCount");
  const creditEl = document.getElementById("selectedAnalysisCredits");
  const warningEl = document.getElementById("selectedAnalysisWarning");
  const btn = document.getElementById("startSelectedAnalysisBtn");
  const selectAllBox = document.getElementById("selectAllLeadsCheckbox");
  const selectHeader = document.getElementById("selectedAnalysisHeaderCell");
  const archiveButton = ensureBrand4SocialBulkArchiveButton();

  const enabled = canUseSelectedAnalysis();
  const policy = getSelectedAnalysisPolicy();
  const remaining = getCreditsRemaining();
  const selectedCount = selectedAnalysisLeadIds.length;
  const selectedRows = getSelectedLeadRows();
  const analysableCount = selectedRows.filter(isLeadSelectable).length;
  const nonAnalysableCount = selectedCount - analysableCount;
  const visibleSelectable = filterLeads().filter(isLeadSelectableForBulkActions).map(l => Number(l.id));
  const allVisibleSelected = visibleSelectable.length > 0 && visibleSelectable.every(id => selectedAnalysisLeadIds.includes(id));
  const someVisibleSelected = visibleSelectable.some(id => selectedAnalysisLeadIds.includes(id));

  if (toolbar) toolbar.classList.toggle("hidden", !enabled);
  if (selectHeader) selectHeader.classList.toggle("hidden", !enabled || activeArchiveMode);
  if (countEl) countEl.textContent = selectedCount;
  const split = getSelectedAnalysisSplit(analysableCount, policy);
  const creditsRequired = split.creditsRequired;
  const hasEnoughCampaignCredits = creditsRequired <= remaining;
  const withinAnalysisLimit = analysableCount <= policy.maxLeads;
  const analysisSelectionValid = selectedCount > 0 && analysableCount === selectedCount && withinAnalysisLimit;

  if (creditEl) {
    creditEl.textContent = isBrand4SocialCompany()
      ? `${selectedCount} markiert · ${analysableCount} analysierbar`
      : policy.key === "company4_recruiting"
      ? `${split.videoCount} Video-Credits · ${split.emailOnlyCount} E-Mail-only`
      : `${selectedCount} Credit${selectedCount === 1 ? "" : "s"}`;
  }
  if (warningEl) {
    let warning = "";
    if (isBrand4SocialCompany() && nonAnalysableCount > 0) {
      warning = `${nonAnalysableCount} bereits verarbeitete Leads können archiviert, aber nicht erneut analysiert werden.`;
    } else if (isBrand4SocialCompany() && !withinAnalysisLimit) {
      warning = `Analyse weiterhin maximal ${policy.maxLeads} Leads pro Lauf; die gesamte Auswahl kann archiviert werden.`;
    } else if (!hasEnoughCampaignCredits) {
      warning = `Nicht genug Credits verfügbar (${remaining} übrig, benötigt: ${creditsRequired}).`;
    }
    warningEl.textContent = warning;
    warningEl.classList.toggle("hidden", !warning);
  }
  if (btn) {
    btn.disabled = !enabled || !analysisSelectionValid || !hasEnoughCampaignCredits || isStartingSelectedAnalysis || isArchivingSelectedLeads;
    btn.textContent = isStartingSelectedAnalysis
      ? (policy.key === "company4_recruiting" ? "Kampagne startet…" : "Analyse startet…")
      : selectedCount > 0 && analysisSelectionValid
        ? (policy.key === "company4_recruiting" ? `${selectedCount} Leads in Kampagne starten` : `${analysableCount} Leads analysieren`)
        : (policy.key === "company4_recruiting" ? "Kampagne starten" : "Ausgewählte Leads analysieren");
  }
  if (archiveButton) {
    archiveButton.disabled = selectedCount === 0 || isArchivingSelectedLeads || isStartingSelectedAnalysis;
    archiveButton.textContent = isArchivingSelectedLeads
      ? "Wird archiviert…"
      : selectedCount > 0
        ? `${selectedCount} Leads archivieren`
        : "Ausgewählte archivieren";
  }
  if (selectAllBox) {
    selectAllBox.checked = allVisibleSelected;
    selectAllBox.indeterminate = !allVisibleSelected && someVisibleSelected;
    selectAllBox.disabled = !enabled || visibleSelectable.length === 0;
  }
}

function isGenericMailbox(email) {
  const local = String(email || "").toLowerCase().split("@")[0] || "";
  return [
    "info", "kontakt", "office", "mail", "hello", "hallo", "support", "service",
    "team", "admin", "sales", "marketing", "bewerbung", "jobs", "karriere",
    "buchhaltung", "rechnung", "anfrage", "projekte", "datenschutz"
  ].includes(local);
}

function getK1LeadQuality(lead) {
  const email = getLeadEmail(lead);
  const hasWebsite = !!(lead.website || lead.website_url || lead._website_url);
  const hasContact = getLeadContactPerson(lead) !== "–" && getLeadContactPerson(lead) !== "â€“";
  const hasPhone = !!String(lead.phone || "").trim();
  const hasIndustry = !!String(lead.industry || "").trim();
  const hasCity = !!String(lead.city || "").trim();
  const hasPersonalEmail = !!email && !isGenericMailbox(email);
  const hasImpressum = !!(lead.imprint_url || lead.impressum_source_url || lead.imp_url);
  const hasPersonalization = !!(lead.sales_hook || lead.final_sales_hook || lead.personalization_summary || lead.marketing_analysis);

  const checks = [
    hasWebsite,
    !!email,
    hasPersonalEmail,
    hasContact,
    hasPhone,
    hasIndustry,
    hasCity,
    hasImpressum,
    hasPersonalization
  ];

  const issues = [];
  if (!hasWebsite) issues.push("Website fehlt");
  if (!email) issues.push("E-Mail fehlt");
  if (email && !hasPersonalEmail) issues.push("Nur generische E-Mail");
  if (!hasContact) issues.push("Ansprechpartner fehlt");
  if (!hasIndustry) issues.push("Branche fehlt");
  if (!hasImpressum) issues.push("Impressum nicht bestätigt");
  if (!hasPersonalization) issues.push("Personalisierung fehlt");
  if (String(lead.status || "").toLowerCase() === "no_interest" || String(lead.crm_status || "").toLowerCase() === "no_interest") issues.push("Kein Interesse");

  return {
    score: Math.round((checks.filter(Boolean).length / checks.length) * 100),
    issues,
    hasPersonalEmail,
    email,
    sourceCount: [hasWebsite, hasImpressum, hasIndustry, hasCity, hasPhone].filter(Boolean).length
  };
}

function k1InsightCard(label, value, sub = "") {
  return `
    <div class="k1-insight-card">
      <span class="k1-insight-label">${esc(label)}</span>
      <span class="k1-insight-value">${esc(value)}</span>
      ${sub ? `<div class="k1-insight-sub">${esc(sub)}</div>` : ""}
    </div>
  `;
}

function getK1LeadListKey(lead) {
  return String(lead?.source_pipeline || "kopietz_hubspot_csv_import").trim() || "kopietz_hubspot_csv_import";
}

function formatK1LeadListLabel(key) {
  const raw = String(key || "kopietz_hubspot_csv_import").trim();
  if (raw === "kopietz_hubspot_csv_import") return "Import 1 - HubSpot CSV";
  return raw
    .replace(/^k1_import_/, "")
    .replace(/^kopietz_/, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, char => char.toUpperCase()) || raw;
}

function getK1SelectedLeadListKey() {
  return activeK1LeadListKey || document.getElementById("k1LeadListFilter")?.value || "";
}

function getK1ScopedLeads() {
  if (!isKopietzCompany() || !activeK1LeadListKey) return leads;
  return leads.filter(lead => getK1LeadListKey(lead) === activeK1LeadListKey);
}

function renderK1LeadListFilter() {
  const select = document.getElementById("k1LeadListFilter");
  if (!select) return;
  if (!isKopietzCompany()) {
    select.classList.add("hidden");
    return;
  }

  const previous = select.value;
  const groups = new Map();
  leads.forEach(lead => {
    const key = getK1LeadListKey(lead);
    groups.set(key, (groups.get(key) || 0) + 1);
  });

  const options = [...groups.entries()]
    .sort((a, b) => {
      if (a[0] === "kopietz_hubspot_csv_import") return -1;
      if (b[0] === "kopietz_hubspot_csv_import") return 1;
      return formatK1LeadListLabel(a[0]).localeCompare(formatK1LeadListLabel(b[0]), "de");
    })
    .map(([key, count]) => `<option value="${esc(key)}">${esc(formatK1LeadListLabel(key))} (${count})</option>`)
    .join("");

  select.innerHTML = `<option value="">Alle Lead-Listen (${leads.length})</option>${options}`;
  select.value = groups.has(previous) ? previous : "";
  activeK1LeadListKey = select.value;
  select.classList.remove("hidden");
}

function renderK1DataQuality() {
  if (!isKopietzCompany()) return;
  const summary = document.getElementById("k1QualitySummary");
  const issuesEl = document.getElementById("k1QualityIssues");
  const leadList = document.getElementById("k1QualityLeadList");
  if (!summary || !issuesEl || !leadList) return;

  const scopedLeads = getK1ScopedLeads();
  const quality = scopedLeads.map(lead => ({ lead, quality: getK1LeadQuality(lead) }));
  const total = quality.length;
  const avg = total ? Math.round(quality.reduce((sum, item) => sum + item.quality.score, 0) / total) : 0;
  const personal = quality.filter(item => item.quality.hasPersonalEmail).length;
  const generic = quality.filter(item => item.quality.email && !item.quality.hasPersonalEmail).length;
  const ready = quality.filter(item => item.quality.score >= 70 && item.quality.email).length;

  summary.innerHTML = [
    k1InsightCard("Datenqualität", `${avg}%`, "Durchschnitt über aktive Leads"),
    k1InsightCard("Versandbereit", ready, "Score ab 70% und E-Mail vorhanden"),
    k1InsightCard("Persönliche E-Mails", personal, `${generic} generische Postfächer`),
    k1InsightCard("Handlungsbedarf", quality.filter(item => item.quality.issues.length).length, "Mindestens ein Datenproblem")
  ].join("");

  const issueCounts = new Map();
  quality.forEach(item => item.quality.issues.forEach(issue => issueCounts.set(issue, (issueCounts.get(issue) || 0) + 1)));
  const issueRows = [...issueCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  issuesEl.innerHTML = issueRows.length
    ? issueRows.map(([issue, count]) => `
      <div class="k1-insight-row">
        <div><strong>${esc(issue)}</strong><p>${Math.round((count / Math.max(total, 1)) * 100)}% der Leads betroffen</p></div>
        <div class="metric">${count}</div>
      </div>
    `).join("")
    : '<div class="empty-state">Keine Datenprobleme erkannt.</div>';

  leadList.innerHTML = quality
    .filter(item => item.quality.issues.length)
    .sort((a, b) => a.quality.score - b.quality.score)
    .slice(0, 12)
    .map(({ lead, quality }) => `
      <div class="k1-insight-row" onclick="openDrawer(${lead.id})">
        <div><strong>${esc(lead.lead_name || "Unbenannter Lead")}</strong><p>${esc(quality.issues.slice(0, 3).join(" · "))}</p></div>
        <div class="metric">${quality.score}%</div>
      </div>
    `).join("") || '<div class="empty-state">Alle sichtbaren Leads sind solide gepflegt.</div>';
}

function getK1CampaignKey(lead) {
  return lead.analysis_batch_id || lead.campaign_name || lead.instantly_campaign_id || lead.source_pipeline || "Noch keiner Kampagne zugeordnet";
}

function renderK1CampaignCockpit() {
  if (!isKopietzCompany()) return;
  const summary = document.getElementById("k1CampaignSummary");
  const list = document.getElementById("k1CampaignList");
  if (!summary || !list) return;

  const selectedCount = selectedAnalysisLeadIds.length;
  const scopedLeads = getK1ScopedLeads();
  const sent = scopedLeads.filter(l => l.outreach_sent_at || isOutreachVisibleStatus(getLeadDisplayStatus(l))).length;
  const opened = scopedLeads.filter(l => ["email_opened", "email_clicked", "replied"].includes(getLeadDisplayStatus(l)) || Number(l.pitchlane_video_view_count || 0) > 0).length;
  const replies = scopedLeads.filter(l => getLeadDisplayStatus(l) === "replied").length;
  const startBtn = document.getElementById("k1StartCampaignBtn");
  if (startBtn) {
    startBtn.disabled = selectedCount === 0 || isStartingSelectedAnalysis;
    startBtn.textContent = selectedCount ? `${selectedCount} Leads analysieren` : "Leads auswählen";
  }
  summary.innerHTML = [
    k1InsightCard("Ausgewählt", selectedCount, "Leads für den nächsten WF02 Lauf"),
    k1InsightCard("Gesendet", sent, "Instantly/Outreach dokumentiert"),
    k1InsightCard("Engagement", opened, "Mail oder Video geöffnet"),
    k1InsightCard("Antworten", replies, "Antwortstatus im Monitoring")
  ].join("");

  const groups = new Map();
  scopedLeads.forEach(lead => {
    const key = getK1CampaignKey(lead);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(lead);
  });

  list.innerHTML = [...groups.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 12)
    .map(([key, group]) => {
      const groupSent = group.filter(l => l.outreach_sent_at || isOutreachVisibleStatus(getLeadDisplayStatus(l))).length;
      const groupHot = group.filter(l => Number(l.pitchlane_video_finish_count || 0) > 0 || l.pitchlane_hot_lead === true || getLeadDisplayStatus(l) === "replied").length;
      return `
        <div class="k1-insight-row">
          <div><strong>${esc(key)}</strong><p>${groupSent} gesendet · ${groupHot} Hot/Antwort · Ø ${avgScore(group)}% Potential</p></div>
          <div class="metric">${group.length}</div>
        </div>
      `;
    }).join("") || '<div class="empty-state">Noch keine Kampagnenläufe sichtbar.</div>';
}

function avgScore(items) {
  return items.length ? Math.round(items.reduce((sum, lead) => sum + Number(lead.opportunity_score || 0), 0) / items.length) : 0;
}

function renderK1IcpLearning() {
  if (!isKopietzCompany()) return;
  const summary = document.getElementById("k1IcpSummary");
  const segments = document.getElementById("k1IcpSegments");
  const signals = document.getElementById("k1IcpSignals");
  if (!summary || !segments || !signals) return;

  const groups = new Map();
  const scopedLeads = getK1ScopedLeads();
  scopedLeads.forEach(lead => {
    const key = [lead.industry || "Unbekannte Branche", lead.region || lead.city || "Unbekannte Region"].join(" · ");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(lead);
  });

  const ranked = [...groups.entries()]
    .map(([key, group]) => {
      const engagement = group.filter(l => ["email_opened", "email_clicked", "replied"].includes(getLeadDisplayStatus(l)) || Number(l.pitchlane_video_view_count || 0) > 0).length;
      const personalEmailRate = Math.round((group.filter(l => !isGenericMailbox(getLeadEmail(l)) && getLeadEmail(l)).length / Math.max(group.length, 1)) * 100);
      return { key, group, engagement, personalEmailRate, score: avgScore(group) + engagement * 8 + personalEmailRate / 5 };
    })
    .sort((a, b) => b.score - a.score);

  const highPotential = scopedLeads.filter(l => Number(l.opportunity_score || 0) >= 70).length;
  const hot = scopedLeads.filter(l => getLeadDisplayStatus(l) === "replied" || Number(l.pitchlane_video_finish_count || 0) > 0 || l.pitchlane_hot_lead === true).length;
  summary.innerHTML = [
    k1InsightCard("Segmente", groups.size, "Branche + Region"),
    k1InsightCard("Hohe Chancen", highPotential, "Score ab 70%"),
    k1InsightCard("Hot Signals", hot, "Antwort oder starkes Video-Signal"),
    k1InsightCard("Top ICP Score", ranked[0] ? Math.round(ranked[0].score) : 0, ranked[0]?.key || "Noch kein Segment")
  ].join("");

  segments.innerHTML = ranked.slice(0, 10).map(item => `
    <div class="k1-insight-row">
      <div><strong>${esc(item.key)}</strong><p>${item.engagement} Engagement · ${item.personalEmailRate}% persönliche E-Mails · Ø ${avgScore(item.group)}%</p></div>
      <div class="metric">${item.group.length}</div>
    </div>
  `).join("") || '<div class="empty-state">Noch nicht genug Daten für ICP-Lernen.</div>';

  const signalRows = [
    ["Persönliche Entscheider-Mail", scopedLeads.filter(l => getLeadEmail(l) && !isGenericMailbox(getLeadEmail(l))).length],
    ["Generische Mailbox, trotzdem nutzbar", scopedLeads.filter(l => getLeadEmail(l) && isGenericMailbox(getLeadEmail(l))).length],
    ["Video geöffnet", scopedLeads.filter(l => Number(l.pitchlane_video_view_count || 0) > 0).length],
    ["Video vollständig gesehen", scopedLeads.filter(l => Number(l.pitchlane_video_finish_count || 0) > 0).length],
    ["Antwort erhalten", scopedLeads.filter(l => getLeadDisplayStatus(l) === "replied").length],
    ["Kein Interesse", scopedLeads.filter(l => String(l.crm_status || l.status || "").toLowerCase() === "no_interest").length]
  ];
  signals.innerHTML = signalRows.map(([label, count]) => `
    <div class="k1-insight-row">
      <div><strong>${esc(label)}</strong><p>${Math.round((count / Math.max(scopedLeads.length, 1)) * 100)}% der Leads</p></div>
      <div class="metric">${count}</div>
    </div>
  `).join("");
}

function renderK1PersonalizationPanel(lead) {
  const panel = document.getElementById("k1PersonalizationPanel");
  const target = document.getElementById("k1PersonalizationQuality");
  if (!panel || !target) return;
  const show = isKopietzCompany();
  panel.classList.toggle("hidden", !show);
  if (!show || !lead) return;

  const quality = getK1LeadQuality(lead);
  const confidence = String(lead.personalization_confidence || lead.ai_analysis_status || "").toLowerCase();
  const sources = [];
  if (lead.website || lead.website_url) sources.push("Website");
  if (lead.imprint_url || lead.impressum_source_url) sources.push("Impressum");
  if (lead.industry) sources.push("Branche");
  if (lead.city || lead.region) sources.push("Region");
  if (lead.imprint_meta_title || lead.imprint_meta_description) sources.push("Meta-Daten");
  if (lead.audit_summary || lead.notes) sources.push("HubSpot-Kontext");

  const emailLabel = !quality.email
    ? "Keine E-Mail"
    : quality.hasPersonalEmail
      ? "Persönliche E-Mail"
      : "Generische E-Mail";
  const confidenceLabel = confidence === "high" ? "hoch" : confidence === "medium" ? "mittel" : confidence === "low" ? "niedrig" : "nicht bewertet";

  target.innerHTML = `
    <div class="k1-quality-score">
      <div>
        <span class="k1-insight-label">Personalisierungsqualität</span>
        <strong>${quality.score}% · ${esc(confidenceLabel)}</strong>
        <p class="k1-insight-sub">${esc(emailLabel)} · ${sources.length} belegbare Quellen</p>
      </div>
      <div class="metric">${quality.hasPersonalEmail ? "Entscheider-Mail möglich" : "Automatischer Versand ok"}</div>
    </div>
    <div class="k1-quality-tags">
      ${sources.map(source => `<span class="k1-quality-tag">${esc(source)}</span>`).join("") || '<span class="k1-quality-tag">Keine Quellen</span>'}
      ${quality.issues.slice(0, 5).map(issue => `<span class="k1-quality-tag">${esc(issue)}</span>`).join("")}
    </div>
  `;
}

let k1SelectedCsvFile = null;

async function importK1CsvContacts() {
  if (!isKopietzCompany() && !isISYMarketingCompany()) return;
  const file = k1SelectedCsvFile || document.getElementById("k1CsvFileInput")?.files?.[0];
  const statusEl = document.getElementById("k1UploadStatus");
  const button = document.getElementById("k1ImportCsvBtn");
  if (!file) {
    showToast("Bitte zuerst eine CSV-Datei auswählen.", "error");
    return;
  }
  if (button) button.disabled = true;
  if (statusEl) statusEl.textContent = "Datei wird gelesen und importiert...";
  try {
    const csv = await file.text();
    const listName = (document.getElementById("k1ImportListNameInput")?.value || file.name || "HubSpot CSV Import").trim();
    const result = await apiRequest("/contacts/import", {
      method: "POST",
      body: JSON.stringify({
        filename: file.name,
        list_name: listName,
        csv
      })
    });
    const inserted = Number(result.inserted || 0);
    const updated = Number(result.updated || 0);
    const valid = Number(result.valid_contacts || result.valid_count || 0);
    if (statusEl) statusEl.textContent = `Import abgeschlossen: ${inserted} neu, ${updated} aktualisiert, ${valid} gültig.`;
    showToast(isISYMarketingCompany() ? "Leads wurden importiert und zur manuellen Analyse bereitgestellt." : "CSV-Kontakte wurden importiert.", "success");
    addActivity("CSV importiert", `${inserted} neue und ${updated} aktualisierte Kontakte für ${listName}.`);
    await Promise.all([loadStats(), loadLeads()]);
  } catch (error) {
    if (statusEl) statusEl.textContent = `Import fehlgeschlagen: ${error.message}`;
    showToast(`CSV-Import fehlgeschlagen: ${error.message}`, "error");
  } finally {
    if (button) button.disabled = !k1SelectedCsvFile;
  }
}

function syncK1UploadUi() {
  const show = isKopietzCompany() || isISYMarketingCompany();
  document.querySelectorAll(".k1-only").forEach(el => el.classList.toggle("hidden", !show));
  const card = document.getElementById("k1UploadCard");
  if (card) card.classList.toggle("hidden", !show);
}

async function startSelectedAnalysis() {
  if (!selectedAnalysisLeadIds.length) return;

  const policy = getSelectedAnalysisPolicy();
  if (!policy.enabled) {
    showToast("Die Analyse-Auswahl ist für diesen Mandanten nicht aktiviert.", "error");
    return;
  }

  const nonAnalysableIds = getSelectedLeadRows()
    .filter(lead => !isLeadSelectable(lead))
    .map(lead => Number(lead.id));
  if (nonAnalysableIds.length > 0) {
    showToast(
      `${nonAnalysableIds.length} ausgewählte Leads wurden bereits verarbeitet. Bitte für eine Analyse nur neue Leads auswählen oder die Auswahl archivieren.`,
      "error"
    );
    return;
  }

  if (selectedAnalysisLeadIds.length > policy.maxLeads) {
    showToast(`Bitte maximal ${policy.maxLeads} Leads pro Analyse-Run auswählen.`, "error");
    return;
  }

  const remaining = getCreditsRemaining();
  const split = getSelectedAnalysisSplit(selectedAnalysisLeadIds.length, policy);
  if (split.creditsRequired > remaining) {
    showToast(`Nicht genug Credits verfügbar. Übrig: ${remaining}, benötigt: ${split.creditsRequired}`, "error");
    return;
  }

  const analysisOnly = isISYMarketingCompany() && document.getElementById("isyAnalysisOnlyInput")?.checked === true;
  const confirmText = analysisOnly
    ? "Die Analyse wird gespeichert. Pitchlane und Instantly werden für diesen Testlauf nicht gestartet."
    : isCompany4RecruitingCompany()
    ? `Die ersten ${split.videoCount} Leads gehen mit Video in die Kampagne, weitere ${split.emailOnlyCount} ohne Video. Es werden nur Video-Credits verbraucht.`
    : usesAdvancedManufacturingScan()
      ? "Die Leads werden vollständig analysiert und an Pitchlane + Instantly übergeben."
      : "Die Leads werden angereichert, analysiert, mit Pitchlane vorbereitet und an Instantly übergeben.";
  const confirmed = window.confirm(
    isCompany4RecruitingCompany()
      ? `${selectedAnalysisLeadIds.length} Leads in Kampagne starten?\n\nCredits: ${split.creditsRequired}\n${confirmText}`
      : `${selectedAnalysisLeadIds.length} Leads analysieren?\n\nEs werden ${selectedAnalysisLeadIds.length} Credits verbraucht.\n${confirmText}`
  );

  if (!confirmed) return;

  isStartingSelectedAnalysis = true;
  renderSelectedAnalysisToolbar();

  try {
    const result = await apiRequest("/analysis/start-selected", {
      method: "POST",
      body: JSON.stringify({
        lead_ids: selectedAnalysisLeadIds,
        analysis_only: analysisOnly,
        requested_by: currentUser?.email || null,
        campaign_name: isKopietzCompany() ? (document.getElementById("k1CampaignNameInput")?.value || "").trim() : null,
        campaign_segment: isKopietzCompany() ? (document.getElementById("k1CampaignSegmentInput")?.value || "").trim() : null,
        campaign_offer: isKopietzCompany() ? (document.getElementById("k1CampaignOfferInput")?.value || "").trim() : null
      })
    });

    if (isCompany4RecruitingCompany()) {
      showToast(`${result.queued_count || selectedAnalysisLeadIds.length} Leads wurden in die Kampagne gestartet.`, "success");
      addActivity("Kampagne gestartet", `${result.video_count || 0} Video-Leads und ${result.email_only_count || 0} E-Mail-only-Leads wurden an WF02 übergeben.`);
    } else {
      showToast(`${result.queued_count || selectedAnalysisLeadIds.length} Leads wurden zur Analyse gestartet.`, "success");
      addActivity("Analyse gestartet", `${result.queued_count || selectedAnalysisLeadIds.length} ausgewählte Leads wurden an WF02 übergeben.`);
    }
    selectedAnalysisLeadIds = [];
    await loadCompanyData();
    await Promise.all([loadStats(), loadLeads()]);
  } catch (err) {
    console.error("Selected Analysis Fehler:", err);
    showToast(err.message || "Analyse konnte nicht gestartet werden.", "error");
  } finally {
    isStartingSelectedAnalysis = false;
    renderSelectedAnalysisToolbar();
    renderK1CampaignCockpit();
  }
}

function renderLeadTable() {
  const tbody = document.getElementById("leadTableBody");
  let filtered = filterLeads();
  const selectionEnabled = canUseSelectedAnalysis() && !activeArchiveMode;

  renderSelectedAnalysisToolbar();

  if (!filtered.length) {
    const visibleColumns = isRC360Company() ? (selectionEnabled ? 7 : 6) : (selectionEnabled ? 10 : 9);
    tbody.innerHTML = `<tr><td colspan="${visibleColumns}" class="empty-row">Keine Leads gefunden.</td></tr>`;
    return;
  }

  if (isCompany4RecruitingCompany()) {
    tbody.innerHTML = filtered.map(l => renderCompany4LeadRow(l, selectionEnabled)).join("");
    renderSelectedAnalysisToolbar();
    return;
  }

  tbody.innerHTML = filtered.map(l => {
    const email = getLeadEmail(l);
    const contact = getLeadContactPerson(l);
    const score = l.opportunity_score || 0;
    const scoreColor = score >= 70 ? "green" : score >= 45 ? "" : "amber";
    const selectable = selectionEnabled && isLeadSelectableForBulkActions(l);
    const checked = selectedAnalysisLeadIds.includes(Number(l.id));
    const selectionCell = selectionEnabled ? `
        <td class="select-cell" onclick="event.stopPropagation()">
          <input
            type="checkbox"
            class="lead-select-checkbox"
            ${selectable ? "" : "disabled"}
            ${checked ? "checked" : ""}
            onchange="toggleAnalysisLead(${l.id})"
            aria-label="Lead ${esc(l.lead_name)} auswählen"
          />
        </td>` : "";

    const isy = isISYMarketingCompany();
    const isyAudit = getIsyWebsiteAnalysis(l);
    const isyPages = Array.isArray(isyAudit.raw_sources?.pages) ? isyAudit.raw_sources.pages.length : 0;
    const isyIssues = Array.isArray(isyAudit.verified_issues) ? isyAudit.verified_issues.length : 0;
    const isyState = isyAudit.analysis_error ? "Prüfung offen" : (isyAudit.findings?.length ? "Ausgewertet" : "Noch offen");

    return `
      <tr onclick="openDrawer(${l.id})" class="${selectable ? "selectable-lead-row" : ""}">
        ${selectionCell}
        <td>
          <div class="td-name">${esc(l.lead_name)}</div>
          <div class="td-city">${esc(l.city || "")}${l.industry ? ` · ${esc(l.industry)}` : ""}</div>
          ${renderB4SJobsInlineSignal(l)}
        </td>
        <td>
          <div class="td-contact">${esc(contact)}</div>
          <div class="td-email">${email ? `<a href="mailto:${esc(email)}" onclick="event.stopPropagation()">${esc(email)}</a>` : "–"}</div>
        </td>
        ${isRC360Company() ? "" : isy ? `
        <td><div class="td-contact">${isyPages ? `${isyPages} Seiten` : "–"}</div><div class="td-email">${l.website ? "Website-Scan" : "–"}</div></td>
        <td><span class="badge ${isyIssues ? "badge-B" : "badge-A"}">${isyIssues ? `${isyIssues} Befund${isyIssues === 1 ? "" : "e"}` : "Keine belegt"}</span></td>
        <td><span class="badge badge-C">${esc(isyState)}</span></td>` : `
        <td>${scoreCell(l.website_score || l.pagespeed_score || 0, "")}</td>
        <td>${l.instagram_found ? `${l.instagram_followers || 0} Follower` : '<span style="color:var(--muted)">–</span>'}</td>
        <td><span class="ads-badge ${l.ads_found ? "has-ads" : "no-ads"}">${l.ads_found ? "Aktiv" : "Keine Ads"}</span></td>`}
        <td>${scoreCell(score, scoreColor)}</td>
        <td>${statusBadge(getLeadDisplayStatus(l))}</td>
        <td>${priorityBadge(l.priority)}</td>
        <td>
          <button class="btn btn-ghost btn-sm" onclick="event.stopPropagation(); openDrawer(${l.id})">Öffnen</button>
          <button class="btn btn-ghost btn-sm" onclick="event.stopPropagation(); setLeadArchived(${l.id}, ${activeArchiveMode ? "false" : "true"})">${activeArchiveMode ? "Zurück" : "Archiv"}</button>
        </td>
      </tr>
    `;
  }).join("");

  renderSelectedAnalysisToolbar();
}

function formatCampaignChannelLabel(value) {
  const map = {
    video: "Video",
    email_only: "E-Mail-only",
    email: "E-Mail"
  };
  return map[value] || value || "Noch nicht gestartet";
}

function extractFirstUrlFromText(value) {
  const match = String(value || "").match(/https?:\/\/[^\s|]+/i);
  return match ? match[0] : null;
}

function getCompany4JobUrl(lead) {
  return lead?.job_url || extractFirstUrlFromText(`${lead?.jobs_notes || ""}\n${lead?.notes || ""}`);
}

function getCompany4Website(lead) {
  return lead?.website || lead?.website_url || (lead?.domain ? `https://${lead.domain}` : "");
}

function cleanCompany4ContactName(value) {
  const raw = String(value || "").replace(/\s+/g, " ").trim();
  if (!raw || raw === "–") return "–";

  const afterColon = raw.includes(":") ? raw.split(":").pop().trim() : raw;
  const cleaned = afterColon
    .replace(/\b(geschäftsführer|geschaeftsfuehrer|geschäftsführender|geschaeftsfuehrender|gesellschafter|inhaber|vertreten durch|ender)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const nameMatch = cleaned.match(/([A-ZÄÖÜ][A-Za-zÄÖÜäöüß-]+(?:\s+[A-ZÄÖÜ][A-Za-zÄÖÜäöüß-]+){1,3})$/);
  return nameMatch ? nameMatch[1].trim() : cleaned || raw;
}

function getCompany4ContactPerson(lead) {
  return cleanCompany4ContactName(
    lead?.contact_person ||
    lead?.managing_director ||
    [lead?.inhaber_vorname, lead?.inhaber_nachname].filter(Boolean).join(" ")
  );
}

function renderCompany4LeadRow(l, selectionEnabled) {
  const email = getLeadEmail(l);
  const contact = getCompany4ContactPerson(l);
  const selectable = selectionEnabled && isLeadSelectableForBulkActions(l);
  const checked = selectedAnalysisLeadIds.includes(Number(l.id));
  const jobTitles = toCleanArray(l.jobs_titles);
  const shownJob = jobTitles[0] || "Stelle aus Jobportal";
  const jobsCount = getJobsCount(l);
  const website = getCompany4Website(l);
  const jobUrl = getCompany4JobUrl(l);
  const location = [l.city, l.region].filter(Boolean).join(" · ") || l.region || "–";
  const selectionCell = selectionEnabled ? `
      <td class="select-cell" onclick="event.stopPropagation()">
        <input
          type="checkbox"
          class="lead-select-checkbox"
          ${selectable ? "" : "disabled"}
          ${checked ? "checked" : ""}
          onchange="toggleAnalysisLead(${l.id})"
          aria-label="Lead ${esc(l.lead_name)} auswählen"
        />
      </td>` : "";

  return `
    <tr onclick="openDrawer(${l.id})" class="${selectable ? "selectable-lead-row" : ""}">
      ${selectionCell}
      <td>
        <div class="td-name">${esc(l.lead_name)}</div>
        <div class="td-city">${esc(l.country_code || l.land || "DE")}</div>
      </td>
      <td>
        <div class="td-contact">${jobsCount ? `${jobsCount} aktive Stelle${jobsCount === 1 ? "" : "n"}` : "Job-Signal"}</div>
        <div class="td-email">${jobUrl ? `<a href="${esc(jobUrl)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">${esc(shownJob)}</a>` : esc(shownJob)}</div>
      </td>
      <td>
        <div class="td-contact">${esc(contact)}</div>
        <div class="td-email">${l.phone ? esc(l.phone) : ""}</div>
      </td>
      <td>${email ? `<a href="mailto:${esc(email)}" onclick="event.stopPropagation()">${esc(email)}</a>` : "–"}</td>
      <td>${website ? `<a href="${esc(website)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Website</a>` : '<span style="color:var(--muted)">–</span>'}</td>
      <td><span class="badge badge-new">${esc(formatCampaignChannelLabel(l.channel))}</span></td>
      <td>${statusBadge(getLeadDisplayStatus(l))}</td>
      <td><span class="badge badge-C">${esc(location)}</span></td>
      <td>
        <button class="btn btn-ghost btn-sm" onclick="event.stopPropagation(); openDrawer(${l.id})">Öffnen</button>
        <button class="btn btn-ghost btn-sm" onclick="event.stopPropagation(); setLeadArchived(${l.id}, ${activeArchiveMode ? "false" : "true"})">${activeArchiveMode ? "Zurück" : "Archiv"}</button>
      </td>
    </tr>
  `;
}

function filterLeads() {
  const search = document.getElementById("searchInput")?.value?.toLowerCase() || "";
  const priorityVal = document.getElementById("priorityFilter")?.value || "";
  const statusVal = document.getElementById("statusFilter")?.value || "";
  const k1ListVal = isKopietzCompany() ? getK1SelectedLeadListKey() : "";

  return leads.filter(l => {
    const matchSearch = !search ||
      (l.lead_name || "").toLowerCase().includes(search) ||
      (l.contact_person || "").toLowerCase().includes(search) ||
      (l.city || "").toLowerCase().includes(search) ||
      (l.managing_director || "").toLowerCase().includes(search);

    const matchPriority = !priorityVal || l.priority === priorityVal;
    const matchK1List = !k1ListVal || getK1LeadListKey(l) === k1ListVal;
    const displayStatus = String(getLeadDisplayStatus(l) || "").toLowerCase();
    const rawStatus = String(l.status || "").toLowerCase();
    const rawOutreachStatus = String(l.outreach_status || "").toLowerCase();
    const matchStatus = isBrand4SocialCompany()
      ? (
          !statusVal ||
          (statusVal === B4S_OUTREACH_ALL_FILTER
            ? isB4SOutreachLead(l)
            : getB4SStatusFilterKey(l) === statusVal)
        )
      : (!statusVal || displayStatus === statusVal || rawStatus === statusVal || rawOutreachStatus === statusVal);

    let matchFilter = true;
    if (isCompany4RecruitingCompany()) {
      if (activeQuickFilter === "a-only") matchFilter = ["new", "ready", "enriched", "no_email"].includes(l.status || "new");
      else if (activeQuickFilter === "no-ads") matchFilter = l.jobs_found === true || getJobsCount(l) > 0;
      else if (activeQuickFilter === "email-ready") matchFilter = !!(l.final_email || l.findymail_email || l.email);
      else if (activeQuickFilter === "video-ready") matchFilter = l.video_status === "completed" || l.video_status === "ready" || !!l.video_url;
    } else if (activeQuickFilter === "a-only") matchFilter = l.priority === "A";
    else if (activeQuickFilter === "no-ads") matchFilter = isISYMarketingCompany()
      ? (getIsyWebsiteAnalysis(l).verified_issues || []).length > 0
      : !l.ads_found;
    else if (activeQuickFilter === "email-ready") matchFilter = !!(l.final_email || l.findymail_email || l.email);
    else if (activeQuickFilter === "video-ready") matchFilter = l.video_status === "completed" || l.video_status === "ready" || !!l.video_url;

    return matchSearch && matchPriority && matchStatus && matchK1List && matchFilter;
  });
}

let crmReminderTimer = null;
let activeCrmReminder = null;

function startCrmReminderPolling() {
  if (!usesSharedSalesCrm() || crmReminderTimer) return;
  checkDueCrmReminders();
  crmReminderTimer = window.setInterval(checkDueCrmReminders, 60000);
}

async function checkDueCrmReminders() {
  if (!usesSharedSalesCrm() || activeCrmReminder) return;
  try {
    const reminders = await apiRequest("/leads/reminders/due");
    if (!Array.isArray(reminders) || !reminders.length) return;
    showCrmReminder(reminders[0]);
  } catch (err) {
    console.warn("CRM-Erinnerungen konnten nicht geladen werden:", err);
  }
}

function ensureK1ReminderToastStyles() {
  if (document.getElementById("k1ReminderToastStyles")) return;
  const style = document.createElement("style");
  style.id = "k1ReminderToastStyles";
  style.textContent = `
    .k1-crm-reminder-toast {
      position: fixed;
      right: 24px;
      bottom: 24px;
      z-index: 10020;
      width: min(420px, calc(100vw - 32px));
      padding: 18px;
      border: 1px solid rgba(255, 74, 23, 0.22);
      border-radius: 18px;
      background: rgba(255, 252, 249, 0.96);
      box-shadow: 0 24px 70px rgba(24, 16, 12, 0.22);
      backdrop-filter: blur(14px);
      color: var(--text, #181818);
    }
    .k1-crm-reminder-toast.hidden { display: none; }
    .k1-crm-reminder-toast .eyebrow {
      margin: 0 0 8px;
      color: var(--primary, #ff4a17);
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.14em;
      text-transform: uppercase;
    }
    .k1-crm-reminder-toast h3 {
      margin: 0 0 8px;
      font-size: 22px;
      line-height: 1.15;
    }
    .k1-crm-reminder-toast p {
      margin: 0 0 8px;
      color: var(--muted, #625f5b);
      font-size: 14px;
      line-height: 1.4;
    }
    .k1-crm-reminder-toast .time {
      color: var(--primary, #ff4a17);
      font-weight: 800;
    }
    .k1-crm-reminder-toast .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 14px;
      flex-wrap: wrap;
    }
    .k1-crm-reminder-toast button {
      min-height: 38px;
      border-radius: 10px;
      border: 1px solid rgba(32, 24, 20, 0.12);
      background: #fff;
      padding: 0 14px;
      font-weight: 800;
      cursor: pointer;
    }
    .k1-crm-reminder-toast button.primary {
      border-color: var(--primary, #ff4a17);
      background: var(--primary, #ff4a17);
      color: #fff;
    }
  `;
  document.head.appendChild(style);
}

function ensureK1ReminderToast() {
  ensureK1ReminderToastStyles();
  let toast = document.getElementById("k1CrmReminderToast");
  if (toast) return toast;
  toast = document.createElement("div");
  toast.id = "k1CrmReminderToast";
  toast.className = "k1-crm-reminder-toast hidden";
  toast.innerHTML = `
    <div class="eyebrow">CRM Erinnerung</div>
    <h3>Follow-up ist fällig</h3>
    <p class="company"></p>
    <p class="step"></p>
    <p class="time"></p>
    <div class="actions">
      <button type="button" data-action="snooze">In 15 Min.</button>
      <button type="button" data-action="done">Erledigt</button>
      <button type="button" class="primary" data-action="open">Lead öffnen</button>
    </div>
  `;
  toast.querySelectorAll("button[data-action]").forEach(button => {
    button.addEventListener("click", () => handleCrmReminder(button.dataset.action));
  });
  document.body.appendChild(toast);
  return toast;
}

function showK1CrmReminderToast(reminder) {
  const toast = ensureK1ReminderToast();
  toast.querySelector(".company").textContent = reminder.lead_name || "Unbekannter Lead";
  toast.querySelector(".step").textContent = reminder.next_step || "Follow-up durchführen";
  toast.querySelector(".time").textContent = new Date(reminder.follow_up).toLocaleString("de-DE");
  toast.classList.remove("hidden");
}

function hideK1CrmReminderToast() {
  document.getElementById("k1CrmReminderToast")?.classList.add("hidden");
}

function showCrmReminder(reminder) {
  activeCrmReminder = reminder;
  if (isKopietzCompany()) {
    document.getElementById("crmReminderModal")?.classList.add("hidden");
    showK1CrmReminderToast(reminder);
    return;
  }
  document.getElementById("crmReminderCompany").textContent = reminder.lead_name || "Unbekannter Lead";
  document.getElementById("crmReminderStep").textContent =
    reminder.next_step || "Follow-up durchführen";
  document.getElementById("crmReminderTime").textContent =
    new Date(reminder.follow_up).toLocaleString("de-DE");
  document.getElementById("crmReminderModal").classList.remove("hidden");
}

async function handleCrmReminder(action) {
  if (!activeCrmReminder) return;
  const reminder = activeCrmReminder;
  try {
    const ack = await apiRequest(`/leads/${reminder.id}/reminder-ack`, {
      method: "POST",
      body: JSON.stringify({ action })
    });
    document.getElementById("crmReminderModal")?.classList.add("hidden");
    hideK1CrmReminderToast();
    activeCrmReminder = null;
    const matched=leads.find(l=>Number(l.id)===Number(reminder.id));
    if (matched && ack) { Object.assign(matched,ack);renderTopLeads(); }
    if (action === "open") openDrawer(reminder.id);
    window.setTimeout(checkDueCrmReminders, 500);
  } catch (err) {
    showToast(`Erinnerung konnte nicht aktualisiert werden: ${err.message}`, "error");
  }
}

let draggedPipelineLeadId = null;

function startPipelineDrag(event, leadId) {
  if (!usesSharedSalesCrm()) return;
  draggedPipelineLeadId = Number(leadId);
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", String(leadId));
}

function allowPipelineDrop(event) {
  if (!usesSharedSalesCrm()) return;
  event.preventDefault();
  event.currentTarget.classList.add("drag-over");
}

function leavePipelineDrop(event) {
  event.currentTarget.classList.remove("drag-over");
}

async function dropLeadToPipeline(event, status) {
  if (!usesSharedSalesCrm()) return;
  event.preventDefault();
  event.currentTarget.classList.remove("drag-over");

  const leadId = Number(event.dataTransfer.getData("text/plain") || draggedPipelineLeadId);
  const lead = leads.find(item => Number(item.id) === leadId);
  if (!lead || getLeadPipelineStatus(lead) === status) return;

  try {
    const manualStatuses = ["analyzed", "meeting", "won", "lost", "existing_customer", "no_interest"];
    const crmPipelineStatuses = usesCompany1Crm()
      ? K1_PIPELINE_CRM_STATUSES
      : manualStatuses;
    const update = status === "no_interest"
      ? { crm_status: "no_interest", status: "no_interest" }
      : crmPipelineStatuses.includes(status)
        ? { crm_status: status }
        : { status };
    const savedLead = await apiRequest(`/leads/${leadId}`, {
      method: "PATCH",
      body: JSON.stringify(update)
    });
    Object.assign(lead, update, savedLead);
    renderAfterLeadMutation(leadId);
    addTimelineEntry(leadId, "Pipeline aktualisiert", `Status: ${formatStatusLabel(status)}`);
    showToast(`Verschoben nach „${formatStatusLabel(status)}“.`, "success");
  } catch (err) {
    showToast(`Pipeline-Status konnte nicht gespeichert werden: ${err.message}`, "error");
  } finally {
    draggedPipelineLeadId = null;
  }
}

function renderPipeline() {
  const board = document.getElementById("pipelineBoard");
  const usesSalesCrm = usesSharedSalesCrm();
  const columns = usesSalesCrm
    ? ["analyzed", "email_sent", "email_opened", "bounced", "video_opened", "meeting", "won", "existing_customer", "no_interest", "lost"]
    : ["new", "qualified", "cold_call", "video_ready", "sent", "meeting", "won"];
  const colLabels = usesSalesCrm
    ? {
        analyzed: "Analysiert",
        email_sent: "Mail gesendet",
        email_opened: "Mail geöffnet",
        bounced: "Bounce",
        video_opened: "Video geöffnet",
        meeting: "Termin",
        won: "Gewonnen",
        existing_customer: "Bereits Kunde",
        no_interest: "Kein Interesse",
        lost: "Verloren"
      }
    : {
        new: "Neu",
        qualified: "Qualifiziert",
        cold_call: "Cold Call",
        video_ready: "Video bereit",
        sent: "Outreach",
        meeting: "Termin",
        won: "Gewonnen"
      };

  const scopedLeads = getK1ScopedLeads();
  const sub = document.querySelector("#pipelineView .card-sub");
  if (sub) sub.textContent = usesSalesCrm ? "Verschiebe Leads zwischen den Phasen oder öffne die Liste." : "Öffne einen Lead, um den nächsten Schritt zu planen.";
  board.innerHTML = columns.map(col => {
    const colLeads = scopedLeads.filter(l => getLeadPipelineStatus(l) === col);
    const dropAttributes = usesSalesCrm
      ? `data-pipeline-status="${col}" ondragover="allowPipelineDrop(event)" ondragleave="leavePipelineDrop(event)" ondrop="dropLeadToPipeline(event, '${col}')"`
      : "";
    return `
      <div class="pipeline-col" ${dropAttributes}>
        <div class="pipeline-col-header">
          <span>${colLabels[col]}</span>
          <span class="pipeline-col-count">${colLeads.length}</span>
        </div>
        ${colLeads.map(l => `
          <div class="pipeline-card"
               ${usesSalesCrm ? `draggable="true" ondragstart="startPipelineDrag(event, ${l.id})"` : ""}
               onclick="openDrawer(${l.id})">
            <div class="pipeline-card-name">${esc(l.lead_name)}</div>
            <div class="pipeline-card-meta">${l.opportunity_score || 0}% · ${esc(l.city || "")}</div>
            <div class="ce-next">${esc(ceNext(l)||"Kein nächster Schritt")}${ceDue(l)&&!l.crm_reminded_at?" · "+esc(ceWhen(ceDue(l))):""}</div>
          </div>
        `).join("")}
      </div>
    `;
  }).join("");
}

function renderReports() {
  const scopedLeads = getK1ScopedLeads();
  const total = scopedLeads.length;
  if (!total) return;

  const emailFound = scopedLeads.filter(l => l.final_email || l.findymail_email || l.email).length;
  const aLeads = scopedLeads.filter(l => l.priority === "A").length;
  const noAds = scopedLeads.filter(l => !l.ads_found).length;
  const videos = scopedLeads.filter(l => l.video_status === "completed" || l.video_status === "ready" || l.video_url).length;
  const sent = scopedLeads.filter(l => isOutreachVisibleStatus(getLeadDisplayStatus(l))).length;
  const avgScore = Math.round(scopedLeads.reduce((s, l) => s + (l.opportunity_score || 0), 0) / total);

  document.getElementById("reportSummary").innerHTML = `
    ${reportRow("Analysierte Unternehmen", total)}
    ${reportRow("E-Mail gefunden", emailFound)}
    ${reportRow("A-Chancen", aLeads)}
    ${reportRow("Ø Sales Potential", `${avgScore}%`)}
    ${reportRow("Ohne Meta Ads", noAds)}
    ${reportRow("Videos generiert", videos)}
    ${reportRow("An Outreach übergeben", sent)}
  `;
}

function reportRow(label, value) {
  return `<div class="report-row"><span>${label}</span><strong>${value}</strong></div>`;
}

function renderEngagementSummary(lead) {
  const tags = [];
  const viewCount = Number(lead.pitchlane_video_view_count || 0);
  const startCount = Number(lead.pitchlane_video_start_count || 0);
  const finishCount = Number(lead.pitchlane_video_finish_count || 0);
  const status = getLeadDisplayStatus(lead);

  if (lead.outreach_sent_at || isOutreachVisibleStatus(status)) {
    tags.push(`Mail: ${formatStatusLabel(status)}`);
  }
  if (viewCount > 0) tags.push(`Video geöffnet: ${viewCount}x`);
  if (startCount > 0) tags.push(`Video gestartet: ${startCount}x`);
  if (finishCount > 0) tags.push(`Video vollständig: ${finishCount}x`);
  if (lead.pitchlane_hot_lead) tags.push("Hot Lead");

  if (!tags.length) return "";

  return `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
      ${tags.map(tag => `<span class="tag service">${esc(tag)}</span>`).join("")}
    </div>
  `;
}

function addTimelineEvent(events, title, description, timestamp) {
  if (!timestamp) return;
  events.push({ title, description, created_at: timestamp });
}

function buildLeadTimelineEvents(lead) {
  const events = Array.isArray(lead.timeline) ? [...lead.timeline] : [];
  const status = getLeadDisplayStatus(lead);
  const statusTime = lead.updated_at || lead.outreach_sent_at || lead.created_at;

  addTimelineEvent(
    events,
    "Outreach gestartet",
    "Lead wurde an Instantly übergeben.",
    lead.outreach_sent_at
  );

  if (status === "email_sent" && !lead.outreach_sent_at) {
    addTimelineEvent(events, "Mail gesendet", "Instantly hat die E-Mail gesendet.", statusTime);
  }
  if (status === "email_opened") {
    addTimelineEvent(events, "Mail geöffnet", "Der Kontakt hat die E-Mail geöffnet.", statusTime);
  }
  if (status === "email_clicked") {
    addTimelineEvent(events, "Mail-Link geklickt", "Der Kontakt hat einen Link in der E-Mail geklickt.", statusTime);
  }
  if (status === "replied") {
    addTimelineEvent(events, "Antwort erhalten", "Der Kontakt hat auf die E-Mail geantwortet.", lead.outreach_completed_at || statusTime);
  }
  if (status === "bounced") {
    addTimelineEvent(events, "E-Mail Bounce", "Instantly hat einen Bounce für diese E-Mail gemeldet.", statusTime);
  }
  if (status === "unsubscribed") {
    addTimelineEvent(events, "Abmeldung", "Der Kontakt hat sich abgemeldet oder Opt-out ausgelöst.", statusTime);
  }

  addTimelineEvent(
    events,
    "Video geöffnet",
    `Pitchlane-Video wurde geöffnet${lead.pitchlane_video_view_count ? ` (${lead.pitchlane_video_view_count}x)` : ""}.`,
    lead.pitchlane_first_opened_at || lead.pitchlane_last_opened_at
  );
  addTimelineEvent(
    events,
    "Video gestartet",
    `Pitchlane-Video wurde gestartet${lead.pitchlane_video_start_count ? ` (${lead.pitchlane_video_start_count}x)` : ""}.`,
    lead.pitchlane_first_started_at || lead.pitchlane_last_started_at
  );
  addTimelineEvent(
    events,
    "Video vollständig angesehen",
    `Pitchlane-Video wurde vollständig angesehen${lead.pitchlane_video_finish_count ? ` (${lead.pitchlane_video_finish_count}x)` : ""}.`,
    lead.pitchlane_first_finished_at || lead.pitchlane_last_finished_at
  );

  addTimelineEvent(
    events,
    "Dialfire vorbereitet",
    "Kontakt wurde für einen Dialfire-Anruf bereitgestellt.",
    lead.dialfire_call_requested_at
  );

  if (lead.dialfire_last_called_at) {
    const duration = Number(lead.dialfire_call_duration_seconds || 0);
    const resultLabel = [lead.dialfire_last_status, lead.dialfire_status_detail].filter(Boolean).join(" / ") || "Anruf abgeschlossen";
    addTimelineEvent(
      events,
      "Dialfire-Anruf",
      `${resultLabel}${duration ? ` · ${duration} Sekunden` : ""}${lead.dialfire_agent ? ` · Agent: ${lead.dialfire_agent}` : ""}`,
      lead.dialfire_last_called_at
    );
  }

  return events
    .filter(event => event && (event.created_at || event.timestamp))
    .sort((a, b) => new Date(a.created_at || a.timestamp) - new Date(b.created_at || b.timestamp));
}

// ─────────────────────────────────────────────────────────────
// DRAWER
// ─────────────────────────────────────────────────────────────
function openDrawer(leadId) {
  const found=leads.find(l=>Number(l.id)===Number(leadId));
  if(!found){showToast("Lead in dieser Ansicht nicht verfügbar. Bitte Liste oder Archiv prüfen.","error");return;}
  selectedLeadId = found.id;
  renderDrawer(selectedLeadId);
  document.getElementById("detailDrawer").classList.remove("hidden");
  document.getElementById("drawerOverlay").classList.remove("hidden");
  setDrawerTab("overview");
}

function closeDrawer() {
  document.getElementById("detailDrawer").classList.add("hidden");
  document.getElementById("drawerOverlay").classList.add("hidden");
  selectedLeadId = null;
}

function toCleanArray(value) {
  if (Array.isArray(value)) return value.filter(Boolean).map(String);
  if (value === null || value === undefined || value === "") return [];

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];

    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.filter(Boolean).map(String);
    } catch (_) {}

    return trimmed
      .replace(/^\{|\}$/g, "")
      .split(/[,;|]/)
      .map(x => x.trim().replace(/^"|"$/g, ""))
      .filter(Boolean);
  }

  return [String(value)].filter(Boolean);
}

function formatTagLabel(value) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^./, c => c.toUpperCase());
}

function formatChannelLabel(value) {
  const map = { email: "E-Mail", phone: "Telefon", linkedin: "LinkedIn" };
  return map[value] || value || "–";
}

function formatPriorityLabel(value) {
  const map = { A: "A-Lead", B: "B-Lead", C: "C-Lead", high: "High", medium: "Medium", low: "Low" };
  return map[value] || value || "–";
}

function formatStatusLabel(value) {
  const map = {
    new: "Neu",
    hubspot_imported: "Bereit",
    ready: "Bereit",
    contact_confirmed: "Kontakt bestätigt",
    no_email: "Ohne E-Mail",
    processing: isCompany4RecruitingCompany() ? "In Kampagne" : "In Analyse",
    analyzed: "Analysiert",
    analysed: "Analysiert",
    enriched: "Angereichert",
    qualified: "Qualifiziert",
    video_requested: "Video läuft",
    video_ready: "Video bereit",
    outreach_active: "Outreach",
    sent: "Outreach",
    active: "Outreach",
    email_sent: "Mail gesendet",
    email_opened: "Mail geöffnet",
    email_clicked: "Mail geklickt",
    replied: "Antwort erhalten",
    bounced: "Bounce",
    unsubscribed: "Abgemeldet",
    manual_override: "Manuell gestoppt",
    paused: "Outreach pausiert",
    skipped: "Outreach übersprungen",
    completed: "Abgeschlossen",
    video_opened: "Video geöffnet",
    video_started: "Video gestartet",
    video_finished: "Video vollständig angesehen",
    outreach_completed: "Abgeschlossen",
    no_interest: "Kein Interesse",
    disqualified: "Nicht qualifiziert",
    follow_up: "Follow-up offen",
    meeting: "Termin",
    won: "Gewonnen",
    lost: "Verloren",
    existing_customer: "Bereits Kunde"
  };
  return map[value] || value || "Neu";
}

function escClass(value) {
  return String(value || "default").toLowerCase().replace(/[^a-z0-9_-]/g, "-");
}


// ─────────────────────────────────────────────────────────────
// COMPANY 2 / BRAND4SOCIAL – Recruiting-Signal im Dashboard
// ─────────────────────────────────────────────────────────────
function getJobsCount(lead) {
  const storedCount = Number(lead?.jobs_count || 0);
  const titlesCount = toCleanArray(lead?.jobs_titles).length;
  return Math.max(storedCount, titlesCount);
}

function getJobsSignalMeta(lead) {
  const count = getJobsCount(lead);
  const score = Number(lead?.jobs_score || 0);
  const found = lead?.jobs_found === true || count > 0;

  if (!found) {
    return {
      label: "Kein aktives Signal",
      levelClass: "none",
      description: "Keine aktiven Stellenanzeigen erkannt."
    };
  }

  if (score >= 80 || count >= 5) {
    return {
      label: "Sehr hoch",
      levelClass: "very-high",
      description: "Aktive Personalgewinnung signalisiert Wachstum und starkes Potenzial für Social Recruiting und Employer Branding."
    };
  }

  return {
    label: "Hoch",
    levelClass: "high",
    description: "Offene Stellen sind ein konkreter Ansatzpunkt für Social-Recruiting-Kampagnen."
  };
}

function renderB4SJobsInlineSignal(lead) {
  if (!isBrand4SocialCompany() && !isCompany4RecruitingCompany()) return "";

  const count = getJobsCount(lead);
  if (!(lead?.jobs_found === true || count > 0)) return "";

  return `
    <div class="b4s-table-job-signal" title="${esc(lead.jobs_notes || "Aktive Stellenanzeigen erkannt")}">
      <span class="b4s-table-job-dot"></span>
      ${count} aktive Stelle${count === 1 ? "" : "n"}
    </div>
  `;
}

function removeB4SRecruitingPanels() {
  document.getElementById("b4sRecruitingOverviewCard")?.remove();
  document.getElementById("b4sRecruitingAnalysisCard")?.remove();
}

function insertB4SPanelBeforeAnchor(panel, anchorId) {
  const anchor = document.getElementById(anchorId);
  if (!anchor) return false;

  const reference = anchor.closest(
    ".insight-card, .detail-section, .overview-card, .analysis-section, .content-card, .analysis-box"
  ) || anchor.parentElement;

  if (!reference || !reference.parentNode) return false;
  reference.parentNode.insertBefore(panel, reference);
  return true;
}

function renderB4SRecruitingPanels(lead) {
  removeB4SRecruitingPanels();
  if (!isBrand4SocialCompany()) return;

  const count = getJobsCount(lead);
  const jobTitles = toCleanArray(lead.jobs_titles);
  const hasRecruitingData = lead.jobs_found === true || count > 0 || !!lead.jobs_status;
  if (!hasRecruitingData) return;

  const signal = getJobsSignalMeta(lead);
  const shownTitles = jobTitles.slice(0, 4);
  const remainingCount = Math.max(0, jobTitles.length - shownTitles.length);
  const notes = lead.jobs_notes || signal.description;

  const overviewCard = document.createElement("section");
  overviewCard.id = "b4sRecruitingOverviewCard";
  overviewCard.className = "b4s-recruiting-card b4s-recruiting-overview";
  overviewCard.innerHTML = `
    <div class="b4s-recruiting-head">
      <div>
        <div class="b4s-recruiting-kicker"><span></span>Recruiting-Signal</div>
        <div class="b4s-recruiting-value">${count} aktive Stellenanzeige${count === 1 ? "" : "n"} gefunden</div>
      </div>
      <span class="b4s-recruiting-level ${signal.levelClass}">${esc(signal.label)}</span>
    </div>
    <p class="b4s-recruiting-copy">${esc(signal.description)}</p>
    ${shownTitles.length ? `
      <div class="b4s-job-chips">
        ${shownTitles.map(title => `<span class="b4s-job-chip">${esc(title)}</span>`).join("")}
        ${remainingCount ? `<span class="b4s-job-chip more">+ ${remainingCount} weitere</span>` : ""}
      </div>
    ` : ""}
  `;
  insertB4SPanelBeforeAnchor(overviewCard, "dWeaknessTags");

  const analysisCard = document.createElement("section");
  analysisCard.id = "b4sRecruitingAnalysisCard";
  analysisCard.className = "b4s-recruiting-card b4s-recruiting-analysis";
  analysisCard.innerHTML = `
    <div class="b4s-recruiting-head">
      <div>
        <div class="b4s-recruiting-kicker"><span></span>Stellenanzeigen-Analyse</div>
        <div class="b4s-recruiting-value">${count} Treffer · Score ${Number(lead.jobs_score || 0)} / 100</div>
      </div>
      <span class="b4s-recruiting-level ${signal.levelClass}">${esc(signal.label)}</span>
    </div>
    <p class="b4s-recruiting-copy">${esc(notes)}</p>
    ${jobTitles.length ? `
      <ol class="b4s-job-list">
        ${jobTitles.map(title => `<li>${esc(title)}</li>`).join("")}
      </ol>
    ` : '<div class="b4s-job-empty">Keine konkreten Jobtitel verfügbar.</div>'}
  `;
  insertB4SPanelBeforeAnchor(analysisCard, "dMarketingAnalysis");
}

function renderCompany4JobAnalysisPanel(lead) {
  document.getElementById("c4JobAnalysisPanel")?.remove();
  if (!isCompany4RecruitingCompany()) return;

  const tab = document.getElementById("tab-analyse");
  if (!tab) return;

  const jobTitles = toCleanArray(lead.jobs_titles);
  const jobUrl = getCompany4JobUrl(lead);
  const website = getCompany4Website(lead);
  const contact = getCompany4ContactPerson(lead);
  const email = getLeadEmail(lead);
  const location = [lead.street, lead.postal_code, lead.city].filter(Boolean).join(", ") || lead.region || "–";
  const notes = lead.jobs_notes || lead.notes || "";

  const panel = document.createElement("div");
  panel.id = "c4JobAnalysisPanel";
  panel.className = "detail-section";
  panel.innerHTML = `
    <h4>Stelle aus Jobportal</h4>
    <div class="detail-grid">
      <div class="detail-row"><span class="detail-label">Stellentitel</span><span>${esc(jobTitles[0] || "–")}</span></div>
      <div class="detail-row"><span class="detail-label">Job-Link</span><span>${jobUrl ? `<a href="${esc(jobUrl)}" target="_blank" rel="noopener noreferrer">Anzeige öffnen</a>` : "–"}</span></div>
      <div class="detail-row"><span class="detail-label">Website</span><span>${website ? `<a href="${esc(website)}" target="_blank" rel="noopener noreferrer">${esc(website.replace(/^https?:\/\//, ""))}</a>` : "–"}</span></div>
      <div class="detail-row"><span class="detail-label">Kontakt</span><span>${esc(contact)}</span></div>
      <div class="detail-row"><span class="detail-label">E-Mail</span><span>${email ? `<a href="mailto:${esc(email)}">${esc(email)}</a>` : "–"}</span></div>
      <div class="detail-row"><span class="detail-label">Telefon</span><span>${esc(lead.phone || "–")}</span></div>
      <div class="detail-row"><span class="detail-label">Standort</span><span>${esc(location)}</span></div>
      <div class="detail-row"><span class="detail-label">Job-Signal</span><span>${getJobsCount(lead)} aktive Stelle${getJobsCount(lead) === 1 ? "" : "n"}</span></div>
      <div class="detail-row"><span class="detail-label">Kampagne</span><span>${esc(formatCampaignChannelLabel(lead.channel))}</span></div>
    </div>
    ${notes ? `<div class="analysis-box" style="margin-top:12px;">${esc(notes)}</div>` : ""}
  `;

  tab.prepend(panel);
}

function renderDrawer(leadId) {
  const lead = leads.find(l => Number(l.id) === Number(leadId));
  if (!lead) return;

  const priority = lead.priority || "medium";
  const status = getLeadDisplayStatus(lead);

  // Header – keine verschachtelten Badges, damit das Styling sauber greift
  setText("drawerTitle", lead.lead_name || "–");
  const priorityEl = document.getElementById("drawerPriority");
  if (priorityEl) {
    priorityEl.className = `badge badge-priority badge-${escClass(priority)}`;
    priorityEl.textContent = formatPriorityLabel(priority);
  }
  const statusEl = document.getElementById("drawerStatus");
  if (statusEl) {
    statusEl.className = `badge badge-status badge-status-${escClass(status)}`;
    statusEl.textContent = formatStatusLabel(status);
  }
  const scoreEl = document.getElementById("drawerScore");
  if (scoreEl) {
    scoreEl.className = "badge badge-score";
    scoreEl.textContent = `${Number(lead.opportunity_score || 0)}%`;
  }

  // Overview Tab: telefonisch bestätigbarer Kontakt, vorbefüllt aus dem Impressum
  const callCompanyName = document.getElementById("callCompanyName");
  const callContactPerson = document.getElementById("callContactPerson");
  const callEmail = document.getElementById("callEmail");
  const callPhone = document.getElementById("callPhone");
  const callAddress = document.getElementById("callAddress");
  const callIndustry = document.getElementById("callIndustry");
  const callWebsite = document.getElementById("callWebsite");
  const callApproved = document.getElementById("callApproved");
  const callNotes = document.getElementById("callNotes");
  const callApprovalState = document.getElementById("callApprovalState");
  const originalManagingDirector = document.getElementById("originalManagingDirector");
  const company4ContactPerson = isCompany4RecruitingCompany() ? getCompany4ContactPerson(lead) : null;

  if (callCompanyName) callCompanyName.value = lead.lead_name || lead.company_name || "";
  if (callContactPerson) {
    callContactPerson.value = isCompany4RecruitingCompany()
      ? (company4ContactPerson === "–" ? "" : company4ContactPerson)
      : (lead.contact_person || lead.managing_director || "");
  }
  if (callEmail) callEmail.value = getLeadEmail(lead);
  if (callPhone) callPhone.value = lead.phone || "";
  if (callAddress) callAddress.value = [lead.street, lead.postal_code, cleanCity(lead.city)].filter(Boolean).join(", ");
  if (callIndustry) callIndustry.value = lead.industry || "";
  if (callWebsite) callWebsite.value = lead.website || "";
  if (callApproved) callApproved.checked = lead.call_approved === true;
  if (callNotes) callNotes.value = lead.call_notes || "";

  const disqualifyState = document.getElementById("disqualifyState");
  if (disqualifyState && (usesCompany1Crm() || isViralityFilmsCompany())) {
    if (lead.status === "no_interest") {
      disqualifyState.classList.remove("hidden");
    } else {
      disqualifyState.classList.add("hidden");
    }
  }

  if (callApprovalState) {
    const approved = lead.call_approved === true;
    callApprovalState.textContent = approved ? "Freigabe erteilt" : "Nicht freigegeben";
    callApprovalState.className = approved ? "call-approval-state approved" : "call-approval-state";
  }

  // VF-spezifische UI-Elemente ein/ausblenden
  const isVFCompany = usesCompany1Crm() || isViralityFilmsCompany();
  const canEditContactData = isVFCompany || isISYMarketingCompany();

  // Telefonische Freigabe Box
  const vfSection = document.getElementById("vfCallApprovalSection");
  if (vfSection) vfSection.classList.toggle("hidden", !isVFCompany && !isISYMarketingCompany());
  syncCompany3ResendButton(lead);
  syncDialfireCallButton(lead);

  const callApprovedLabel = document.getElementById("callApprovedLabel");
  const k1CallApprovalHint = document.getElementById("k1CallApprovalHint");
  if (callApprovedLabel) callApprovedLabel.classList.toggle("hidden", usesCompany1Crm());
  if (k1CallApprovalHint) k1CallApprovalHint.classList.toggle("hidden", !usesCompany1Crm());
  if (callApprovalState && usesCompany1Crm()) {
    callApprovalState.textContent = lead.call_notes ? "Dokumentiert" : "Optional";
  }

  // Company 7 needs editable contact data, but not the VF telephone-consent workflow.
  if (isISYMarketingCompany()) {
    ["callApprovedLabel", "callApprovalState", "callNotes", "disqualifyBtn", "disqualifyState"].forEach(id => {
      document.getElementById(id)?.classList.add("hidden");
    });
    const saveButton = document.getElementById("saveCallApprovalBtn");
    if (saveButton) saveButton.textContent = "Kontaktdaten speichern";
  }

  // Editierbare Felder (VF/K1) vs. readonly Spans (andere)
  document.querySelectorAll(".vf-show").forEach(el => el.classList.toggle("hidden", !canEditContactData));
  document.querySelectorAll(".vf-hide").forEach(el => el.classList.toggle("hidden", canEditContactData));

  // Readonly Spans immer befüllen (B4S sichtbar, VF versteckt via CSS)
  setText("dAnsp", isCompany4RecruitingCompany() ? company4ContactPerson : getLeadContactPerson(lead));
  setText("dEmail", displayEmail(getLeadEmail(lead) || lead.imprint_email));
  setText("dPhone", lead.phone || "–");

  if (originalManagingDirector) {
    const manuallyAdjusted = !isCompany4RecruitingCompany()
      && lead.managing_director
      && lead.contact_person
      && lead.managing_director !== lead.contact_person;
    if (manuallyAdjusted) {
      originalManagingDirector.textContent = `Im Impressum gefunden: ${lead.managing_director}`;
      originalManagingDirector.classList.remove("hidden");
    } else {
      originalManagingDirector.textContent = "";
      originalManagingDirector.classList.add("hidden");
    }
  }

  setText("dCity", cleanCity(lead.city) || "Nicht erkannt");
  setText("dIndustry", lead.industry || "–");
  setHTML("dWebsite", lead.website ? `<a href="${esc(lead.website)}" target="_blank" rel="noopener noreferrer">${esc(lead.website)}</a>` : "–");

  const isyAnalysisForLead = getIsyWebsiteAnalysis(lead);
  const weaknesses = toCleanArray(lead.weakness_tags).length
    ? toCleanArray(lead.weakness_tags)
    : (isISYMarketingCompany() ? (isyAnalysisForLead.verified_issues || []).map(x => x.title || x.criterion || x.evidence).filter(Boolean) : []);
  const weaknessesEl = document.getElementById("dWeaknessTags");
  if (weaknessesEl) {
    weaknessesEl.innerHTML = weaknesses.length
      ? weaknesses.map(t => `<span class="tag tag-weakness">${esc(formatTagLabel(t))}</span>`).join("")
      : '<span class="tag tag-muted">Keine Tags</span>';
  }

  const services = toCleanArray(lead.recommended_services).length
    ? toCleanArray(lead.recommended_services)
    : (isISYMarketingCompany() ? (isyAnalysisForLead.review_opportunities || []).map(x => x.recommended_action || x.recommendation || x.title || x.criterion).filter(Boolean) : []);
  const servicesEl = document.getElementById("dServiceTags");
  if (servicesEl) {
    servicesEl.innerHTML = services.length
      ? services.map(s => `<span class="tag service">${esc(formatTagLabel(s))}</span>`).join("")
      : '<span class="tag tag-muted">Keine Empfehlungen</span>';
  }

  setText("dPitch", lead.final_sales_hook || lead.sales_hook || (isISYMarketingCompany() ? isyAnalysisForLead.sales_angle : "–") || "–");
  setText("dChannel", formatChannelLabel(lead.recommended_channel || (isISYMarketingCompany() ? "Website-Audit" : "–")));

  const isyScreens = document.getElementById("isyScreenshotGallery");
  const isyRawScreens = isyAnalysisForLead.raw_sources?.screenshots || isyAnalysisForLead.screenshots;
  if (isyScreens) {
    const screens = Array.isArray(isyRawScreens) ? isyRawScreens.filter(s => s?.fileUrl || s?.screenshotUrl || s?.imageUrl) : [];
    isyScreens.innerHTML = screens.length
      ? screens.map((s, index) => {
          const url = s.fileUrl || s.screenshotUrl || s.imageUrl;
          const label = s.device || s.type || `Ansicht ${index + 1}`;
          return `<figure class="isy-screenshot"><a href="${esc(url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(url)}" loading="lazy" alt="Website-Screenshot ${esc(label)}" /></a><figcaption>${esc(label)} · Bildquelle aus dem Screenshot-Actor</figcaption></figure>`;
        }).join("")
      : '<div class="analysis-box">Noch keine Screenshot-URL im Analyseergebnis vorhanden.</div>';
  }

  // Nur Brand4Social / Company 2: Recruiting-Signal aus Jobs-Daten darstellen.
  renderB4SRecruitingPanels(lead);
  renderCompany4JobAnalysisPanel(lead);

  // Analyse Tab
  // Website-QA/Lighthouse is the single source of truth for the score card.
  // Older analyses only contain the legacy PageSpeed actor, so retain it as a
  // backwards-compatible fallback.
  const rawForScore = isyAnalysisForLead.raw_sources || {};
  const qaForScore = Array.isArray(rawForScore.websiteQa) ? (rawForScore.websiteQa[0] || {}) : (rawForScore.websiteQa || {});
  const measuredPageSpeed = qaForScore.performanceScore != null
    ? Math.round(Number(qaForScore.performanceScore))
    : Number.isFinite(Number(rawForScore.pagespeed?.performance))
      ? Math.round(Number(rawForScore.pagespeed.performance) * 100)
      : Number(lead.pagespeed_score ?? lead.mobile_score ?? 0);
  const ws = Math.max(0, Math.min(100, measuredPageSpeed));
  const igs = Number(lead.instagram_score || 0);
  const ads = Number(lead.ads_score || 0);
  const total = Number(lead.opportunity_score || 0);

  document.getElementById("scoreWebsite").style.width = `${ws}%`;
  document.getElementById("scoreWebsiteNum").textContent = `${ws}%`;
  document.getElementById("scoreIG").style.width = `${igs}%`;
  document.getElementById("scoreIGNum").textContent = `${igs}%`;
  document.getElementById("scoreAds").style.width = `${ads}%`;
  document.getElementById("scoreAdsNum").textContent = `${ads}%`;
  document.getElementById("scoreTotal").style.width = `${total}%`;
  document.getElementById("scoreTotalNum").textContent = `${total}%`;

  for (const id of ["scoreIG", "scoreAds", "scoreTotal"]) {
    document.getElementById(id)?.closest(".score-item")?.classList.toggle("hidden", isISYMarketingCompany());
  }
  for (const id of ["dAdsStatus", "dAuditPotential", "dPriorityVal"]) {
    document.getElementById(id)?.closest(".detail-row")?.classList.toggle("hidden", isISYMarketingCompany());
  }

  setText("dAdsStatus", lead.ads_found ? `Aktiv (${lead.ads_active_count || 0} Ads)` : "Keine aktiven Ads");
  setText("dAuditPotential", total >= 70 ? "Hoch" : total >= 45 ? "Mittel" : "Niedrig");
  setText("dPriorityVal", lead.priority || "C");

  const displayVideoUrl = getLeadVideoUrl(lead);
  const videoIsProcessing = isVideoProcessing(lead);
  const engagementHtml = renderEngagementSummary(lead);

  if (displayVideoUrl) {
    document.getElementById("videoContent").innerHTML = `
      <div class="video-embed">
        <iframe
          src="${esc(displayVideoUrl)}"
          title="Personalisiertes Audit Video"
          allow="autoplay; fullscreen; picture-in-picture"
          allowfullscreen
        ></iframe>
      </div>
      ${engagementHtml}
    `;
  } else {
    document.getElementById("videoContent").innerHTML = `
      <div class="video-placeholder">
        <span class="video-badge">Audit Video</span>
        <p class="video-placeholder-title">${videoIsProcessing ? "Video wird gerendert…" : "Video noch nicht verfügbar"}</p>
        <p class="video-placeholder-sub">${videoIsProcessing ? "Bitte warte einige Minuten – die Vorschau erscheint nach Fertigstellung automatisch." : "Für diesen Lead ist aktuell keine abrufbare Video-URL gespeichert."}</p>
      </div>
      ${engagementHtml}
    `;
  }

  const rawMarketing = typeof lead.marketing_analysis === "string" && lead.marketing_analysis.trim().startsWith("{") ? "" : lead.marketing_analysis;
  const readableMarketingAnalysis = isyAnalysisForLead.summary || lead.audit_summary || rawMarketing || "Noch keine Analyse vorhanden.";
  setText("dMarketingAnalysis", readableMarketingAnalysis);
  const isyPanel = document.getElementById("isyWebsiteFindingsPanel");
  const isyFindings = document.getElementById("isyWebsiteFindings");
  const isyAnalysis = getIsyWebsiteAnalysis(lead);
  isyPanel?.classList.toggle("hidden", !isISYMarketingCompany());
  const metricsEl = document.getElementById("isyAuditMetrics");
  const technicalEl = document.getElementById("isyTechnicalData");
  const googleEl = document.getElementById("isyGoogleData");
  if (metricsEl && isISYMarketingCompany()) {
    const ps = isyAnalysis.raw_sources?.pagespeed || {};
    const pct = value => value == null || value === "" ? "–" : `${Math.round(Number(value) * (Number(value) <= 1 ? 100 : 1))}%`;
    metricsEl.innerHTML = `<strong>Messwerte</strong><div class="metric-grid"><span>PageSpeed Mobile: <b>${esc(pct(ps.performance))}</b></span><span>SEO: <b>${esc(pct(ps.seo))}</b></span><span>Barrierefreiheit: <b>${esc(pct(ps.accessibility))}</b></span><span>Analysierte Seiten: <b>${esc(String((isyAnalysis.raw_sources?.pages || []).length))}</b></span></div>`;
  }
  if (technicalEl && isISYMarketingCompany()) {
    const raw = isyAnalysis.raw_sources || {};
    const stackRows = Array.isArray(raw.techStack) ? raw.techStack : [];
    const names = [...new Set(stackRows.flatMap(row => {
      const values = [row?.name, row?.technology, row?.product, ...(Array.isArray(row?.technologies) ? row.technologies : []), ...(Array.isArray(row?.detectedTechnologies) ? row.detectedTechnologies : [])];
      return values.map(value => typeof value === "string" ? value : value?.name || value?.technology || value?.title).filter(Boolean);
    }).map(String))].slice(0, 12);
    const auditRows = Array.isArray(raw.technicalAudit) ? raw.technicalAudit : [];
    const issueCount = auditRows.reduce((n, row) => n + Number(row?.issuesCount || row?.issues?.length || row?.errors?.length || 0), 0);
    const seoPages = Array.isArray(raw.seoPages) ? raw.seoPages : [];
    const h1Pages = seoPages.filter(p => p.h1Count > 0).length;
    const missingH1 = seoPages.filter(p => p.h1Count === 0).length;
    const multipleH1 = seoPages.filter(p => p.h1Count > 1).length;
    const missingMeta = seoPages.filter(p => !p.metaDescription).length;
    const pageRows = seoPages.slice(0, 12).map(p => `<div class="seo-page-row"><span>${esc(p.url || "")}</span><b>H1 ${esc(String(p.h1Count))}</b><b>Title ${esc(String(p.titleLength))}</b><b>Meta ${esc(String(p.metaDescriptionLength))}</b></div>`).join("");
    technicalEl.innerHTML = `<strong>Technik, HTML &amp; SEO</strong><div class="metric-grid"><span>System/CMS: <b>${esc(names.length ? names.join(", ") : "Nicht erkannt")}</b></span><span>SEO-Audit-Seiten: <b>${esc(String(auditRows.length))}</b></span><span>Technische Hinweise: <b>${esc(String(issueCount || "Keine Angabe"))}</b></span><span>H1 vorhanden: <b>${esc(`${h1Pages}/${seoPages.length}`)}</b></span><span>H1 fehlt: <b>${esc(String(missingH1))}</b></span><span>Mehrere H1: <b>${esc(String(multipleH1))}</b></span><span>Meta Description fehlt: <b>${esc(String(missingMeta))}</b></span></div>${pageRows ? `<div class="seo-page-list">${pageRows}</div>` : ""}`;
  }
  if (googleEl && isISYMarketingCompany()) {
    const maps = Array.isArray(isyAnalysis.raw_sources?.googleMaps) ? isyAnalysis.raw_sources.googleMaps[0] : null;
    const reviews = Array.isArray(isyAnalysis.raw_sources?.googleReviews) ? isyAnalysis.raw_sources.googleReviews[0] : null;
    const g = maps || reviews;
    googleEl.innerHTML = g
      ? `<strong>Google / Local SEO</strong><div class="metric-grid"><span>Unternehmen: <b>${esc(g.title || g.name || lead.lead_name || "–")}</b></span><span>Bewertung: <b>${esc(String(g.rating ?? "–"))}</b></span><span>Bewertungen: <b>${esc(String(g.reviewsCount ?? g.reviews ?? "–"))}</b></span><span>Telefon: <b>${esc(g.phone || lead.phone || "–")}</b></span><span>Website: <b>${esc(g.website || lead.website || "–")}</b></span></div>`
      : "<strong>Google / Local SEO</strong><p>Keine verifizierbaren Google-Daten vorhanden.</p>";
  }
  if (isyFindings && isISYMarketingCompany()) {
    const findings = Array.isArray(isyAnalysis?.findings) ? isyAnalysis.findings : [];
    const strengths = Array.isArray(isyAnalysis?.confirmed_strengths) ? isyAnalysis.confirmed_strengths : [];
    const issues = Array.isArray(isyAnalysis?.verified_issues) ? isyAnalysis.verified_issues : [];
    const opportunities = Array.isArray(isyAnalysis?.review_opportunities) ? isyAnalysis.review_opportunities : [];
    const counts = findings.reduce((acc, f) => { acc[getFindingSignal(f)] += 1; return acc; }, {green: 0, yellow: 0, red: 0});
    const grade = getAuditGrade(counts, findings.length);
    const gradeLabel = grade === "A" ? "A-Lead" : grade === "B" ? "B-Lead" : "C-Lead";
    const drawerPriority = document.getElementById("drawerPriority");
    if (drawerPriority) { drawerPriority.className = `badge badge-priority badge-${grade.toLowerCase()}`; drawerPriority.textContent = gradeLabel; }
    const summaryHtml = isyAnalysis ? `<div class="isy-audit-summary">
      <div class="isy-traffic-summary"><strong>Gesamtübersicht</strong><span class="traffic green">● ${counts.green} Gut</span><span class="traffic yellow">● ${counts.yellow} Handlungsbedarf</span><span class="traffic red">● ${counts.red} Schlecht</span><span class="traffic grade">${gradeLabel}</span><small class="traffic-note">Einstufung aus der Ampelverteilung; Score und Lead-Priorität werden separat ausgewiesen.</small></div>
      ${isyAnalysis.summary ? `<p><strong>Kurzfazit:</strong> ${esc(String(isyAnalysis.summary).slice(0, 650))}</p>` : ""}
      <p><strong>Verkaufsansatz:</strong> ${esc(isyAnalysis.sales_angle || "Noch keine belastbare Aussage.")}</p>
      <p><strong>Stärken:</strong> ${strengths.length ? strengths.slice(0, 5).map(x => esc(analysisBulletText(x))).join(" · ") : "Keine belegt"}</p>
      <p><strong>Probleme:</strong> ${issues.length ? issues.slice(0, 5).map(x => esc(analysisBulletText(x, "Belegtes Problem"))).join(" · ") : "Keine belegt"}</p>
      <p><strong>Offen:</strong> ${opportunities.length ? opportunities.slice(0, 4).map(x => esc(analysisBulletText(x, "Manuelle Prüfung"))).join(" · ") : "Keine weiteren Angaben"}</p>
      <p><strong>Gesamtscore:</strong> ${isyAnalysis.score == null ? "Nicht belastbar ermittelbar" : `${esc(isyAnalysis.score)} / 100`}</p>
    </div>` : "";
    const visibleFindings = findings;
    const openHtml = "";
    isyFindings.innerHTML = visibleFindings.length
      ? summaryHtml + visibleFindings.map(f => {
          const status = getFindingDisplayStatus(f);
          const evidence = /^https?:\/\//i.test(String(f.evidence_url || ""))
            ? `<a href="${esc(f.evidence_url)}" target="_blank" rel="noopener noreferrer">Quelle öffnen</a>`
            : "";
          const recommendation = f.recommended_action || f.recommendation || "";
          const signal = getFindingSignal(f);
          return `<div class="isy-finding signal-${signal}"><strong>${esc(f.criterion || f.title || "Kriterium")}</strong><span class="finding-status ${signal}">${esc(status)}</span><p>${esc(findingText(f))}</p>${f.evidence ? `<small>${esc(f.evidence)}</small>` : ""}${evidence}${recommendation ? `<p><b>Empfehlung:</b> ${esc(recommendation)}</p>` : ""}</div>`;
        }).join("") + openHtml
      : '<div class="analysis-box">Noch keine Website-Auswertung vorhanden.</div>';
  }
  // Final presentation pass: normalize actor payloads and keep the premium audit panels readable.
  polishIsyAuditPanels(lead, isyAnalysis);
  renderK1PersonalizationPanel(lead);

  ceOpenCall(lead);
  // CRM Tab
  configureCrmStatusOptions(lead);
  document.getElementById("crmNotes").value = lead.notes || "";
  document.getElementById("crmOwner").value = lead.owner || lead.crm_owner || "";
  document.getElementById("crmNextStep").value = lead.next_step || lead.crm_next_step || "";
  document.getElementById("crmFollowUp").value = toDatetimeLocalValue(lead.follow_up || lead.crm_follow_up);

  // Timeline
  renderTimeline(lead);

  // Action Output zurücksetzen
  document.getElementById("actionOutput").classList.add("hidden");
}

function renderTimeline(lead) {
  const list = document.getElementById("timelineList");
  const events = buildLeadTimelineEvents(lead);

  if (!events.length) {
    list.innerHTML = '<div class="empty-state">Noch keine Aktivitäten.</div>';
    return;
  }

  list.innerHTML = [...events].reverse().map(e => `
    <div class="timeline-item">
      <div class="timeline-dot"></div>
      <div class="timeline-content">
        <div class="timeline-title">${esc(e.title || "")}</div>
        <div class="timeline-desc">${esc(e.description || "")}</div>
        <div class="timeline-time">${formatDate(e.created_at || e.timestamp)}</div>
      </div>
    </div>
  `).join("");
}

function addTimelineEntry(leadId, title, desc) {
  const lead = leads.find(l => l.id === leadId);
  if (!lead) return;
  if (!lead.timeline) lead.timeline = [];
  lead.timeline.push({ title, description: desc, created_at: new Date().toISOString() });
  if (selectedLeadId === leadId) renderTimeline(lead);
}

function setDrawerTab(tab) {
  const body=document.querySelector("#detailDrawer .drawer-body");
  if(body) body.scrollTop=0;
  document.querySelectorAll(".drawer-tab").forEach(t => t.classList.toggle("active", t.dataset.tab === tab));
  document.querySelectorAll(".tab-panel").forEach(p => {
    const panelId = `tab-${tab}`;
    p.classList.toggle("active", p.id === panelId);
    p.classList.toggle("hidden", p.id !== panelId);
  });
}

// ─────────────────────────────────────────────────────────────
// ACTIVITY FEED
// ─────────────────────────────────────────────────────────────
const activityLog = [];

function addActivity(title, text) {
  activityLog.unshift({ title, text, time: new Date() });
  if (activityLog.length > 20) activityLog.pop();
  renderActivityFeed();
}

function renderActivityFeed() {
  const container = document.getElementById("activityFeed");
  if (!activityLog.length) {
    container.innerHTML = '<div class="empty-state">Noch keine Aktivitäten.</div>';
    return;
  }
  container.innerHTML = activityLog.slice(0, 8).map(a => `
    <div class="activity-item">
      <div class="activity-dot"></div>
      <div>
        <div class="activity-text"><strong>${esc(a.title)}</strong> – ${esc(a.text)}</div>
        <div class="activity-time">${formatTime(a.time)}</div>
      </div>
    </div>
  `).join("");
}

// ─────────────────────────────────────────────────────────────
// UI SETUP
// ─────────────────────────────────────────────────────────────
function setupUI() {
  // User Info
  if (currentUser) {
    const initial = (currentUser.name || currentUser.email || "U")[0].toUpperCase();
    setText("userAvatar", initial);
    setText("userEmail", currentUser.email || "");
  }

  // VF-Scan-Formular: erweiterte Felder nur für Company 3 einblenden
  if (usesAdvancedManufacturingScan()) {
    injectVFScanFields();
  }
}

function injectVFScanFields() {
  const industryOptions = isISYMarketingCompany() ? [
    "Handwerk / Handwerksbetrieb",
    "Dachdecker",
    "Elektrofachbetrieb",
    "SHK / Sanitär-Heizung-Klima",
    "Maler und Lackierer",
    "Tischler / Schreiner",
    "Zimmerer / Holzbau",
    "Fensterbau",
    "Metallbau",
    "Garten- und Landschaftsbau",
    "Bauunternehmen"
  ] : [
    "Maschinenbau",
    "Automotive / Zulieferer",
    "Metallverarbeitung",
    "Elektrotechnik",
    "Kunststofftechnik",
    "Logistik / Transport",
    "Bauunternehmen",
    "Handwerk / Handwerksbetrieb",
    "Lebensmittelproduktion",
    "Pharmaindustrie",
    "Medizintechnik",
    "IT-Dienstleister",
    "Unternehmensberatung",
    "Immobilien",
    "Einzelhandel"
  ];
  const regionOptions = isISYMarketingCompany()
    ? ["Bayern", "Baden-Württemberg"]
    : [
      "Baden-Württemberg", "Bayern", "Berlin", "Brandenburg", "Bremen", "Hamburg",
      "Hessen", "Mecklenburg-Vorpommern", "Niedersachsen", "Nordrhein-Westfalen",
      "Rheinland-Pfalz", "Saarland", "Sachsen", "Sachsen-Anhalt", "Schleswig-Holstein", "Thüringen"
    ];
  const countyOptions = [
    ["Landkreis Aichach-Friedberg", "Landkreis Aichach-Friedberg", "Bayern"],
    ["Landkreis Augsburg", "Landkreis Augsburg", "Bayern"],
    ["Landkreis Dillingen an der Donau", "Landkreis Dillingen a.d. Donau", "Bayern"],
    ["Landkreis Donau-Ries", "Landkreis Donau-Ries", "Bayern"],
    ["Landkreis Günzburg", "Landkreis Günzburg", "Bayern"],
    ["Landkreis Lindau (Bodensee)", "Landkreis Lindau (Bodensee)", "Bayern"],
    ["Landkreis Neu-Ulm", "Landkreis Neu-Ulm", "Bayern"],
    ["Landkreis Oberallgäu", "Landkreis Oberallgäu", "Bayern"],
    ["Landkreis Ostallgäu", "Landkreis Ostallgäu", "Bayern"],
    ["Landkreis Unterallgäu", "Landkreis Unterallgäu", "Bayern"],
    ["Stadt Augsburg", "Stadt Augsburg", "Bayern"],
    ["Stadt Kaufbeuren", "Stadt Kaufbeuren", "Bayern"],
    ["Stadt Kempten (Allgäu)", "Stadt Kempten (Allgäu)", "Bayern"],
    ["Stadt Memmingen", "Stadt Memmingen", "Bayern"],
    ["Landkreis Landsberg am Lech", "Landkreis Landsberg am Lech", "Bayern"],
    ["Landkreis Garmisch-Partenkirchen", "Landkreis Garmisch-Partenkirchen", "Bayern"],
    ["Landkreis Weilheim-Schongau", "Landkreis Weilheim-Schongau", "Bayern"],
    ["Stadt Ulm", "Stadt Ulm", "Baden-Württemberg"],
    ["Landkreis Biberach", "Landkreis Biberach", "Baden-Württemberg"]
  ];
  const minEmployeeOptions = [
    [1, "ab 1"],
    [10, "ab 10"],
    [25, "ab 25"],
    [51, "51+"],
    [101, "101+"],
    [201, "201+"],
    [501, "501+"]
  ];
  const maxEmployeeOptions = [
    [50, "bis 50"],
    [100, "bis 100"],
    [200, "bis 200"],
    [500, "bis 500"],
    [1000, "bis 1.000"],
    [5000, "bis 5.000"],
    [100000, "ohne Obergrenze"]
  ];

  const replaceWithSelect = (id, options, selectedValue) => {
    const current = document.getElementById(id);
    if (!current || current.tagName === "SELECT") return;
    const select = document.createElement("select");
    select.id = id;
    select.className = current.className;
    select.innerHTML = options.map(option => {
      const value = Array.isArray(option) ? option[0] : option;
      const label = Array.isArray(option) ? option[1] : option;
      return `<option value="${esc(value)}">${esc(label)}</option>`;
    }).join("");
    select.value = String(selectedValue);
    current.replaceWith(select);
  };

  replaceWithSelect("industryInput", industryOptions, isISYMarketingCompany() ? "Handwerk / Handwerksbetrieb" : "Maschinenbau");
  replaceWithSelect("regionInput", regionOptions, "Bayern");
  replaceWithSelect("vfMinEmpInput", minEmployeeOptions, isViralityFilmsCompany() ? 51 : 1);
  replaceWithSelect("vfMaxEmpInput", maxEmployeeOptions, isViralityFilmsCompany() ? 200 : 100000);

  const extRow = document.getElementById("vfScanExtended");
  if (extRow) extRow.classList.remove("hidden");

  const countyGroup = document.getElementById("company7CountyGroup");
  const countySelect = document.getElementById("company7CountyInput");
  if (countyGroup && countySelect && isISYMarketingCompany()) {
    countyGroup.classList.remove("hidden");
    const updateCountyOptions = () => {
      const selectedRegion = document.getElementById("regionInput")?.value || "Bayern";
      const filtered = countyOptions.filter(([, , state]) => state === selectedRegion);
      countySelect.innerHTML = filtered.map(([value, label]) =>
        `<option value="${esc(value)}">${esc(label)}</option>`
      ).join("");
    };
    updateCountyOptions();
    document.getElementById("regionInput")?.addEventListener("change", updateCountyOptions);
  }

  const leadLimit = document.getElementById("leadLimitInput");
  if (leadLimit) {
    leadLimit.value = "25";
    leadLimit.min = "1";
    leadLimit.max = "250";
  }

  const industryLabel = document.querySelector("#industryInput")?.closest(".form-group")?.querySelector("label");
  const regionLabel = document.querySelector("#regionInput")?.closest(".form-group")?.querySelector("label");
  const leadLimitLabel = document.querySelector("#leadLimitInput")?.closest(".form-group")?.querySelector("label");
  const minLabel = document.querySelector("#vfMinEmpInput")?.closest(".form-group")?.querySelector("label");
  const maxLabel = document.querySelector("#vfMaxEmpInput")?.closest(".form-group")?.querySelector("label");

  if (industryLabel) industryLabel.textContent = "Branche";
  if (regionLabel) regionLabel.textContent = "Bundesland";
  if (leadLimitLabel) leadLimitLabel.textContent = "Anzahl Leads";
  if (minLabel) minLabel.textContent = "Mitarbeiter (von)";
  if (maxLabel) maxLabel.textContent = "Mitarbeiter (bis)";

  const scanSub = document.querySelector(".scan-card .card-sub");
  if (scanSub) scanSub.textContent = "Branche und Bundesland auswählen, optional eine Stadt eingeben und passende Unternehmen finden.";
}

function bindEvents() {
  ceBind();
  setText("topbarTitle",ceTitle("dashboard"));
  // Scan
  document.getElementById("startScanBtn")?.addEventListener("click", startScan);
  document.getElementById("refreshScansBtn")?.addEventListener("click", async () => { await loadScans(); showToast("Scans aktualisiert."); });
  document.getElementById("refreshAllScansBtn")?.addEventListener("click", async () => { await loadScans(); });

  // Navigation
  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  // Mobile menu
  document.getElementById("menuToggle")?.addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("open");
  });

  // Drawer
  document.getElementById("closeDrawerBtn")?.addEventListener("click", closeDrawer);
  document.getElementById("drawerOverlay")?.addEventListener("click", closeDrawer);

  // Drawer tabs
  document.querySelectorAll(".drawer-tab").forEach(tab => {
    tab.addEventListener("click", () => setDrawerTab(tab.dataset.tab));
  });

  // Filters
  document.getElementById("searchInput")?.addEventListener("input", renderLeadTable);
  document.getElementById("priorityFilter")?.addEventListener("change", renderLeadTable);
  document.getElementById("statusFilter")?.addEventListener("change", renderLeadTable);
  document.getElementById("k1LeadListFilter")?.addEventListener("change", () => {
    activeK1LeadListKey = document.getElementById("k1LeadListFilter")?.value || "";
    selectedAnalysisLeadIds = [];
    renderStatsFromLeads();
    renderTopLeads();
    renderLeadTable();
    renderPipeline();
    renderReports();
    renderK1DataQuality();
    renderK1CampaignCockpit();
    renderK1IcpLearning();
  });

  // Selected analysis
  document.getElementById("selectAllLeadsCheckbox")?.addEventListener("change", toggleAllVisibleAnalysisLeads);
  document.getElementById("startSelectedAnalysisBtn")?.addEventListener("click", startSelectedAnalysis);
  document.getElementById("k1StartCampaignBtn")?.addEventListener("click", startSelectedAnalysis);
  document.getElementById("clearSelectedAnalysisBtn")?.addEventListener("click", () => { selectedAnalysisLeadIds = []; renderLeadTable(); renderK1CampaignCockpit(); });
  document.getElementById("k1ChooseCsvBtn")?.addEventListener("click", () => document.getElementById("k1CsvFileInput")?.click());
  document.getElementById("k1CsvFileInput")?.addEventListener("change", event => {
    k1SelectedCsvFile = event.target.files?.[0] || null;
    const nameEl = document.getElementById("k1UploadFileName");
    const metaEl = document.getElementById("k1UploadMeta");
    const statusEl = document.getElementById("k1UploadStatus");
    const importBtn = document.getElementById("k1ImportCsvBtn");
    if (nameEl) nameEl.textContent = k1SelectedCsvFile ? k1SelectedCsvFile.name : "CSV-Datei auswählen";
    if (metaEl) metaEl.textContent = k1SelectedCsvFile ? `${Math.round(k1SelectedCsvFile.size / 1024)} KB bereit zum Import.` : "Unterstützt HubSpot-Export mit Kontakten, Firmen, Website, Branche und Status.";
    if (statusEl) statusEl.textContent = k1SelectedCsvFile ? "Bereit zum Import." : "Noch keine Datei ausgewählt.";
    if (importBtn) importBtn.disabled = !k1SelectedCsvFile;
  });
  document.getElementById("k1ImportCsvBtn")?.addEventListener("click", importK1CsvContacts);

  // Quick filters
  document.querySelectorAll(".qf-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".qf-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      activeQuickFilter = btn.dataset.filter;
      renderLeadTable();
    });
  });

  // Telefonische Kontaktfreigabe
  document.getElementById("saveCallApprovalBtn")?.addEventListener("click", () => {
    const id = selectedLeadId;
    if (!id) { console.warn("saveCallApproval: kein selectedLeadId"); return; }
    saveCallApproval(id);
  });

  document.getElementById("disqualifyBtn")?.addEventListener("click", () => {
    const id = selectedLeadId;
    if (!id) return;
    disqualifyLead(id);
  });

  // CRM
  document.getElementById("saveCrmBtn")?.addEventListener("click", () => {
    const id = selectedLeadId;
    if (!id) return;
    saveCrmData(id);
  });

  // Quick Actions
  document.getElementById("genCallHookBtn")?.addEventListener("click", () => {
    const id = selectedLeadId;
    if (!id) return;
    generateCallHook(id);
  });
  document.getElementById("genMailBtn")?.addEventListener("click", () => {
    const id = selectedLeadId;
    if (!id) return;
    generateMailDraft(id);
  });
  document.getElementById("genVideoBtn")?.addEventListener("click", () => {
    const id = selectedLeadId;
    if (!id) return;
    generateVideo(id);
  });
  document.getElementById("sendOutreachBtn")?.addEventListener("click", () => {
    const id = selectedLeadId;
    if (!id) return;
    sendToOutreach(id);
  });

  // Reports
  document.getElementById("downloadReportBtn")?.addEventListener("click", downloadReport);

  // Logout
  document.getElementById("logoutBtn")?.addEventListener("click", async () => {
    await auth0Client.logout({ logoutParams: { returnTo: window.location.origin } });
  });
}

function switchView(view) {
  const panel=document.getElementById(view+"View");
  if(view!=="tasks")ceTaskFilter="all";
  if (!panel || panel.classList.contains("hidden")) return;
  document.getElementById("sidebar").classList.remove("open");
  if (view === "tasks") ceRenderTasks();
  if (view === "dashboard") renderTopLeads();
  if (view === "pipeline") cePipelineMode(ceMode);
  if (view === "research") ceById("ceNew").hidden = true;
  else ceById("ceNew").hidden = false;
  window.scrollTo(0,0);
  document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b.dataset.view === view));
  document.querySelectorAll(".view-section").forEach(s => s.classList.toggle("active", s.id === `${view}View`));

  setText("topbarTitle",ceTitle(view));
}

// ─────────────────────────────────────────────────────────────
// LOADER / APP SHELL
// ─────────────────────────────────────────────────────────────
function showLoader(show) {
  document.getElementById("authLoader").style.display = show ? "flex" : "none";
}

function showApp() {
  document.getElementById("appShell").classList.remove("hidden");
}

// ─────────────────────────────────────────────────────────────
// REPORT DOWNLOAD
// ─────────────────────────────────────────────────────────────
function downloadReport() {
  if (!leads.length) { showToast("Keine Daten fuer Report.", "error"); return; }

  const total = leads.length;
  const aLeads = leads.filter(function(l) { return l.priority === "A"; }).length;
  const emailFound = leads.filter(function(l) { return l.findymail_email || l.email; }).length;
  const avgScore = Math.round(leads.reduce(function(s, l) { return s + (l.opportunity_score || 0); }, 0) / total);
  const company = (companyData && companyData.company_name) ? companyData.company_name : "Agentur";
  const dateStr = new Date().toLocaleDateString("de-DE");

  const parts = [
    "<!DOCTYPE html><html><head>",
    "<meta charset='UTF-8'>",
    "<title>Report - " + company + "</title>",
    "<style>body{font-family:system-ui,sans-serif;padding:40px;color:#111}",
    "h1{color:#ff5c00}.card{border:1px solid #eee;border-radius:10px;padding:16px;margin-bottom:12px}",
    "strong{font-weight:700}</style></head><body>",
    "<h1>" + company + " - Management Report</h1>",
    "<p style='color:#888'>" + dateStr + "</p>",
    "<div class='card'><strong>Analysierte Leads:</strong> " + total + "</div>",
    "<div class='card'><strong>A-Chancen:</strong> " + aLeads + "</div>",
    "<div class='card'><strong>E-Mail gefunden:</strong> " + emailFound + "</div>",
    "<div class='card'><strong>Sales Potential:</strong> " + avgScore + "%</div>",
    "</body></html>"
  ];
  const html = parts.join("");

  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `report-${Date.now()}.html`;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
}

// ─────────────────────────────────────────────────────────────
// TOAST
// ─────────────────────────────────────────────────────────────
let toastTimer = null;
function showToast(text, type = "") {
  const toast = document.getElementById("toast");
  const toastText = document.getElementById("toastText");
  toastText.textContent = text;
  toast.className = `toast${type ? " " + type : ""}`;
  toast.classList.remove("hidden");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("hidden"), 3500);
}

// ─────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────
function esc(str) {
  return String(str || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}
function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}
function setHTML(id, val) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = val;
}
function formatDate(iso) {
  if (!iso) return "–";
  return new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
}
function formatTime(date) {
  if (!date) return "";
  const d = new Date(date);
  return d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
}
function priorityBadge(p) {
  const cls = { A: "badge-A", B: "badge-B", C: "badge-C" }[p] || "badge-C";
  return `<span class="badge ${cls}">${p || "C"}</span>`;
}
function statusBadge(s) {
  const map = {
    new: ["Neu", "badge-new"],
    hubspot_imported: ["Bereit", "badge-new"],
    ready: ["Bereit", "badge-new"],
    contact_confirmed: ["Kontakt bestätigt", "badge-new"],
    no_email: ["Ohne E-Mail", "badge-B"],
    processing: [isCompany4RecruitingCompany() ? "In Kampagne" : "In Analyse", "badge-B"],
    analyzed: ["Analysiert", "badge-qualified"],
    analysed: ["Analysiert", "badge-qualified"],
    enriched: ["Angereichert", "badge-qualified"],
    qualified: ["Qualifiziert", "badge-qualified"],
    video_requested: ["Video läuft", "badge-video"],
    video_ready: ["Video ✓", "badge-video"],
    outreach_active: ["Outreach", "badge-sent"],
    sent: ["Outreach", "badge-sent"],
    active: ["Outreach", "badge-sent"],
    email_sent: ["Mail gesendet", "badge-sent"],
    email_opened: ["Mail geöffnet", "badge-sent"],
    email_clicked: ["Mail geklickt", "badge-sent"],
    replied: ["Antwort erhalten", "badge-qualified"],
    bounced: ["Bounce", "badge-B"],
    unsubscribed: ["Abgemeldet", "badge-B"],
    manual_override: ["Manuell gestoppt", "badge-B"],
    paused: ["Outreach pausiert", "badge-B"],
    skipped: ["Outreach übersprungen", "badge-B"],
    video_opened: ["Video geöffnet", "badge-video"],
    video_started: ["Video gestartet", "badge-video"],
    video_finished: ["Video angesehen", "badge-qualified"],
    outreach_completed: ["Abgeschlossen", "badge-qualified"],
    archived: ["Archiv", "badge-B"],
    completed: ["Abgeschlossen", "badge-qualified"],
    done: ["Abgeschlossen", "badge-qualified"],
    closed: ["Abgeschlossen", "badge-qualified"],
    no_interest: ["Kein Interesse", "badge-B"],
    disqualified: ["Nicht qualifiziert", "badge-B"],
    follow_up: ["Follow-up offen", "badge-B"],
    meeting: ["Termin", "badge-qualified"],
    won: ["Gewonnen", "badge-qualified"],
    lost: ["Verloren", "badge-B"],
    existing_customer: ["Bereits Kunde", "badge-qualified"]
  };
  const [label, cls] = map[s] || [s || "Neu", "badge-new"];
  return `<span class="badge ${cls}">${label}</span>`;
}
function scoreCell(score, colorClass) {
  return `<div class="score-cell">
    <div class="score-mini-bar"><div class="score-mini-fill ${colorClass}" style="width:${score}%"></div></div>
    <span style="font-size:12px;font-weight:700;color:var(--text-2)">${score}%</span>
  </div>`;
}

// Global helper für onclick in HTML
window.openDrawer = openDrawer;
window.switchView = switchView;
window.toggleAnalysisLead = toggleAnalysisLead;
window.toggleAllVisibleAnalysisLeads = toggleAllVisibleAnalysisLeads;

// ─────────────────────────────────────────────────────────────
// START
// ─────────────────────────────────────────────────────────────
// CRM workspace. All data comes from the signed-in tenant and the current lead scope.
const ceById = id => document.getElementById(id);
let ceTaskFilter = "all";
let ceMode = "board";
let ceLoadSequence = 0;
const ceTaskLabels = { all:"Alle", late:"Überfällig", today:"Heute", future:"Geplant", open:"Ohne Datum" };

function ceFirstName() {
  const name = currentUser?.given_name || currentUser?.name || "";
  return name && !name.includes("@") ? name.trim().split(/\s+/)[0] : "";
}
function ceTitle(view) {
  const title = document.querySelector('.nav-btn[data-view="' + view + '"]')?.title || "Dashboard";
  if (view !== 'dashboard') return title;
  const name = ceFirstName();
  return name ? "Willkommen zurück, " + name : "Willkommen zurück";
}
function ceBrand() {
  const sideLogo = ceById("sidebarLogo");
  const fallback = ceById("loaderLogo");
  ceById("userChip").title=currentUser?.email||"Konto";
  const mono = ceById("ceMonogram");
  const name = companyData?.company_name || "Workspace";
  mono.textContent = name.slice(0,2).toUpperCase();
  sideLogo.alt = name;
  if(companyData.logo_url && sideLogo.complete && sideLogo.naturalWidth)sideLogo.hidden=false;
  sideLogo.onerror = () => { sideLogo.hidden = true; mono.hidden = false; };
  sideLogo.onload = () => { sideLogo.hidden = false; mono.hidden = true; };
  if (!companyData.logo_url && isKopietzCompany()) {
    sideLogo.src = fallback.src;
    sideLogo.classList.add("ce-original");
  } else if (!companyData.logo_url || (sideLogo.complete && !sideLogo.naturalWidth)) {
    sideLogo.hidden = true; mono.hidden = false;
  }
  if (companyData.favicon_url) {
    const link = document.querySelector('link[rel="icon"]') || document.createElement("link");
    link.rel="icon"; link.href=companyData.favicon_url;
    if (!link.parentNode) document.head.appendChild(link);
  }
  if (isISYMarketingCompany()) {
    document.querySelector('[data-tab="call"]').textContent="Kontakt";
    setText('ceCallJump','Kontaktdaten bearbeiten');
  }
  const shade=getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  if (/^#[0-9a-f]{6}$/i.test(shade)) {
    const [r,g,b]=shade.slice(1).match(/../g).map(h=>parseInt(h,16));
    document.documentElement.style.setProperty("--ce-on",.299*r+.587*g+.114*b>165?"#1b1b1b":"#fff");
  }
  const team=companyData.features?.ai_team;
  const nav=document.querySelector('[data-view="team"]');
  const booking = typeof team?.booking_url === "string" ? team.booking_url : "";
  if (/^https:\/\//i.test(booking)) {
    document.querySelectorAll('#teamView a').forEach(el=>{el.href=booking;});
  }
  const hideTeam = team === false || team?.enabled === false;
  nav.classList.toggle('hidden',hideTeam);
  nav.previousElementSibling.classList.toggle('hidden',hideTeam);
  ceById("teamView").classList.toggle("hidden", hideTeam);
}
function ceDue(lead) {
  const raw=lead.crm_snoozed_until || lead.follow_up || lead.crm_follow_up;
  if (!raw) return null;
  const d=new Date(raw);
  return Number.isNaN(+d) ? null : d;
}
function ceNext(lead) {
  return String(lead.next_step ?? lead.crm_next_step ?? "").trim();
}
function ceTask(lead, now=new Date()) {
  const due=ceDue(lead), text=ceNext(lead);
  if (lead.crm_reminded_at || (!due && !text)) return null;
  const kind=!due ? "open" : due < now ? "late" :
    due.toDateString()===now.toDateString() ? "today" : "future";
  return {lead,due,kind,text:text||"Wiedervorlage"};
}
function ceTasks(scoped) {
  const now=new Date();
  return scoped.map(l=>ceTask(l,now)).filter(Boolean)
    .sort((a,b)=>(a.due?.getTime()??Infinity)-(b.due?.getTime()??Infinity));
}
function ceWhen(d) {
  return d ? d.toLocaleString("de-DE",{day:"2-digit",month:"2-digit",year:"2-digit",hour:"2-digit",minute:"2-digit"}) : "Ohne Datum";
}
function ceList(items,mode) {
  if (!items.length) return '<div class="empty-state">'+(mode==="tasks"?"Keine Aufgaben in dieser Ansicht.":"Keine Leads in dieser Ansicht.")+'</div>';
  const tasks=mode==="tasks", jobs=isCompany4RecruitingCompany();
  return `<table><thead><tr><th>Unternehmen</th><th>${tasks?"Verantwortlich":"Ansprechpartner"}</th><th>${tasks?"Wiedervorlage":jobs?"Stellen":"Potenzial"}</th><th>${mode==="pipe"?"Phase":"Status"}</th><th>Nächster Schritt</th></tr></thead><tbody>`+
    items.map(l=>{
      const due=ceDue(l), contact=jobs?getCompany4ContactPerson(l):getLeadContactPerson(l);
      const initials=String(l.lead_name||"–").trim().slice(0,2).toUpperCase();
      const score=Number(l.opportunity_score);
      const step=ceNext(l)||(due?"Wiedervorlage":"–");
      return `<tr data-ce-id="${Number(l.id)}" data-ce-target="${tasks?"crm":"overview"}">
      <td><button class="ce-company"><span>${esc(initials)}</span><b>${esc(l.lead_name||"Unternehmen")}<small>${esc([l.city||l.region,l.industry].filter(Boolean).join(" · "))}</small></b></button></td>
      <td>${esc(tasks?(l.owner||l.crm_owner||"–"):contact)}</td>
      <td>${tasks?esc(ceWhen(due)):jobs?String(Number(getJobsCount(l))||0):l.opportunity_score!=null&&Number.isFinite(score)?`<span class="ce-score">${score} % <meter min="0" max="100" value="${score}"></meter></span>`:"–"}</td>
      <td>${mode==="pipe"?esc(formatStatusLabel(getLeadPipelineStatus(l))):statusBadge(getLeadDisplayStatus(l))}</td>
      <td>${!tasks&&due&&!l.crm_reminded_at?`<small class="${due<new Date()?'ce-late':''}">${esc(ceWhen(due))}</small>`:""}${esc(step)}</td></tr>`;
    }).join("")+"</tbody></table>";
}
function ceRenderTasks(tasks=ceTasks(getK1ScopedLeads())) {
  const count=tasks.filter(x=>["late","today"].includes(x.kind)).length;
  setText('ceDueCount',count);ceById("ceDueCount").hidden=!count;
  ceById("ceBell").classList.toggle("ce-has-due",count>0);
  setHTML("ceTaskTabs", Object.entries(ceTaskLabels).map(([k,label])=>{
    const n=k==="all"?tasks.length:tasks.filter(x=>x.kind===k).length;
    return `<button type="button" aria-pressed="${ceTaskFilter===k}" data-ce-task="${k}">${label} <span>${n}</span></button>`;
  }).join(""));
  setHTML('ceTaskList',ceList(tasks.filter(x=>ceTaskFilter==="all"||x.kind===ceTaskFilter).map(x=>x.lead),"tasks"));
}
function ceTrend(scoped=getK1ScopedLeads()) {
  const days=Number(ceById("cePeriod").value)||30;
  const points=Array.from({length:days},(_,i)=>{const d=new Date();d.setDate(d.getDate()-days+1+i);return {date:d,count:0};});
  const byDay=new Map(points.map(p=>[p.date.toDateString(),p]));
  scoped.forEach(l=>{if(!l.created_at)return;const p=byDay.get(new Date(l.created_at).toDateString());if(p)p.count++;});
  const total=points.reduce((s,p)=>s+p.count,0);
  setText("ceTotal",total.toLocaleString("de-DE"));
  const label=p=>p.date.toLocaleDateString("de-DE",{day:"2-digit",month:"2-digit"});
  setHTML("ceTicks",[0,.25,.5,.75,1].map(f=>"<span>"+label(points[Math.round(f*(days-1))])+"</span>").join(""));
  if(!total){setHTML("cePlot",'<div class="ce-muted">Keine neuen Leads im Zeitraum.</div>');return;}
  const max=Math.max(...points.map(p=>p.count));
  const coords=points.map((p,i)=>[500*i/(days-1),143-p.count*134/max]);
  const path=coords.map(([x,y],i)=>i?`C${(coords[i-1][0]+x)/2} ${coords[i-1][1]} ${(coords[i-1][0]+x)/2} ${y} ${x} ${y}`:`M${x} ${y}`).join(" ");
  setHTML("cePlot",`<svg role="img" aria-label="${total} neue Leads in ${days} Tagen" viewBox="0 0 500 145" preserveAspectRatio="none">
  <defs><linearGradient id="ceFade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity=".015"/></linearGradient></defs>
  ${[1,36,72,108,144].map(y=>`<path d="M0 ${y}H500" stroke="#e9e6e1" stroke-dasharray="4 4"/>`).join("")}
  <path d="${path} L500 145 H0Z" fill="url(#ceFade)"/><path d="${path}" fill="none" stroke="currentColor" stroke-width="2.4" vector-effect="non-scaling-stroke"/>
  ${points.map((p,i)=>`<rect x="${coords[i][0]-250/(days-1)}" width="${500/(days-1)}" height="145" fill="transparent"><title>${label(p)} · ${p.count} Leads</title></rect>`).join("")}</svg>`);
}
function renderTopLeads() {
  const scoped=getK1ScopedLeads(),tasks=ceTasks(scoped),jobs=isCompany4RecruitingCompany();
  const top=[...scoped].sort((a,b)=>jobs?(getJobsCount(b)-getJobsCount(a)||Number(b.id)-Number(a.id)):(Number(b.opportunity_score||0)-Number(a.opportunity_score||0)));
  const hot=top.filter(l=>jobs?l.jobs_found===true||getJobsCount(l)>0:l.priority==="A");
  setText("ceDate",new Date().toLocaleDateString("de-DE",{weekday:"long",day:"numeric",month:"long"}));
  setText("ceTopTitle",jobs?"Top-Job-Signale":"Top-Chancen");
  setText("ceBasis",`Basis: ${scoped.length.toLocaleString("de-DE")} geladene Leads · ${activeArchiveMode?"Archiv":"Aktive Leads"} · Verlauf nach Erstellungsdatum`);
  const scope=[activeArchiveMode?"Archiv aktiv":"",activeK1LeadListKey?formatK1LeadListLabel(activeK1LeadListKey):""].filter(Boolean);
  ceById("ceScope").hidden=!scope.length;
  setText("ceScope",scope.join(" · ")+" — Auswahl unter Leads ändern");
  const groups=["late","today","future"].map(k=>tasks.filter(t=>t.kind===k).map(t=>t.lead));groups.push(hot);
  groups.forEach((ls,i)=>{
    setText("ceLabel"+i,["Überfällige Aufgaben","Heute fällig","Geplante Wiedervorlagen",jobs?"Job-Signale":"A-Chancen"][i]);
    setText("ceHint"+i,ls.slice(0,3).map(l=>l.lead_name).filter(Boolean).join(" · ")||["Nichts überfällig","Keine weiteren Termine","Keine späteren Termine","Keine Treffer"][i]);
    setText("ceNum"+i,ls.length);
  });
  setHTML("topLeadsPreview",ceList(top.slice(0,6),"top"));
  ceRenderTasks(tasks);ceTrend(scoped);
  if(ceMode==="list")setHTML("cePipelineList",ceList(scoped,"pipe"));
}
function ceOpenCall(l) {
  const number=String(l.phone||"").trim(),digits=number.replace(/[^0-9+]/g,"");
  const contact=isCompany4RecruitingCompany()?getCompany4ContactPerson(l):getLeadContactPerson(l);
  const values = [["Ansprechpartner",contact],["Standort",[l.street,l.postal_code,l.city].filter(Boolean).join(" ")],["E-Mail",getLeadEmail(l)],["Telefon",l.phone],["Branche",l.industry],["Website",l.website]];
  setHTML("ceDetails",values.map(([k,v])=>"<div><span>"+k+"</span>"+esc(v||"–")+"</div>").join(""));
  setHTML("ceCallInfo",`<h3>${esc(contact)}</h3><p>${digits?`<a href="tel:${digits}">${esc(number)}</a>`:"Keine Telefonnummer hinterlegt"}</p><p>${esc(getLeadEmail(l)||"")}</p>`);
}
function cePipelineMode(mode) {
  ceMode=mode;
  ceById('pipelineBoard').hidden=mode!=="board";
  ceById('cePipelineList').hidden=mode!=="list";
  document.querySelectorAll('[data-ce-mode]').forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.ceMode===mode)));
  if(mode==="list")setHTML('cePipelineList',ceList(getK1ScopedLeads(),"pipe"));
}
function ceFind() {
  switchView('opportunities');
  ceById('searchInput').focus();
}
function ceBind() {
  const root=document.documentElement;
  const sidebar=ceById('sidebar');
  const fold=ceById('ceFold');
  fold.addEventListener('click',()=>fold.setAttribute('aria-expanded',String(!root.classList.toggle('ce-folded'))));
  ceById('ceShade').addEventListener('click',()=>sidebar.classList.remove('open'));
  ceById("cePeriod").addEventListener("change",()=>ceTrend());
  ceById("ceFind").addEventListener("click",ceFind);
  ceById("userChip").addEventListener("click",ceAccount);
  ceById("userChip").addEventListener("keydown",event=>{
    if(event.key==="Enter"||event.key===" "){event.preventDefault();ceAccount();}
  });
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"){closeDrawer();sidebar.classList.remove("open");}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="k"&&!selectedLeadId){event.preventDefault();ceFind();}
  });
  document.addEventListener("click",event=>{
    const el=event.target.closest("[data-ce-id],[data-ce-go],[data-ce-group],[data-ce-mode],[data-ce-task],[data-ce-tab]");
    if(!el)return;
    const d=el.dataset;
    if(d.ceGo){if(d.ceGo==="tasks")ceTaskFilter="all";switchView(d.ceGo);}
    if(d.ceMode)cePipelineMode(d.ceMode);
    if(d.ceTask){ceTaskFilter=d.ceTask;ceRenderTasks();}
    if(d.ceTab)setDrawerTab(d.ceTab);
    if(d.ceId){
      const lead=leads.find(l=>Number(l.id)===Number(d.ceId));
      if(!lead)return;
      openDrawer(lead.id);setDrawerTab(d.ceTarget);
    }
    if(d.ceGroup!==undefined){
      if(d.ceGroup==="3"){
        switchView("opportunities");
        for(const id of ["searchInput","priorityFilter","statusFilter"])ceById(id).value="";
        document.querySelector(isCompany4RecruitingCompany()?'[data-filter="no-ads"]':'[data-filter="a-only"]').click();
      }else{
        ceTaskFilter=["late","today","future"][Number(d.ceGroup)];
        switchView("tasks");
      }
    }
  });
  window.setInterval(()=>{if(!document.hidden&&companyData?.id)renderTopLeads();},60000);
}
function ceAccount() {
  const values = [["Unternehmen",companyData.company_name],["Angemeldet als",currentUser?.email],
    ["Tarif",companyData.plan],["Verfügbare Credits",String(getCreditsRemaining())],
    ["Primärfarbe",companyData.primary_color],["Sekundärfarbe",companyData.secondary_color]];
  setHTML("ceAccountFields",values.filter(([,v])=>v).map(([k,v])=>"<div><span>"+k+"</span><b>"+esc(v)+"</b></div>").join(""));
  ceById("ceAccount").showModal();
}
function ceUnavailable(message) {
  showLoader(true);
  ceById("authLoader").innerHTML='<div class="auth-loader-inner"><p class="loader-text"></p><button class="btn btn-primary" type="button">Erneut versuchen</button></div>';
  ceById("authLoader").querySelector("p").textContent=message;
  ceById("authLoader").querySelector("button").onclick=()=>window.location.reload();
}





initAuth();
