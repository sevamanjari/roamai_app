import crypto from "node:crypto";
import type { StoredItineraryRecord } from "../repositories/plannerRepository.js";
import type {
  ExpenseCategoryDTO,
  ItineraryActivity,
  ItineraryRouteRecord,
  ItineraryUserState,
  PublicSharedDayPlan,
  PublicSharedItineraryPayload,
  PublicShareViewDTO,
  ShareSectionKey,
  TripExpenseDTO,
  TripFinanceSnapshotDTO,
  TripShareSummaryDTO,
} from "../types/shared.js";
import { DEFAULT_SHARE_SECTIONS } from "../types/shared.js";

export interface StoredTripShareRecord {
  shareId: string;
  tripId: string;
  ownerId: string;
  itineraryVersion: number;
  selectedSections: ShareSectionKey[];
  snapshotId: string;
  tokenHash: string;
  tokenHint: string;
  status: "active" | "revoked";
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface StoredPublicSnapshotRecord {
  snapshotId: string;
  shareId: string;
  tripId: string;
  ownerId: string;
  itineraryVersion: number;
  selectedSections: ShareSectionKey[];
  snapshot: PublicSharedItineraryPayload;
  createdAt: Date;
}

export function generateSecureShareToken(): {
  rawToken: string;
  tokenHash: string;
  tokenHint: string;
} {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashShareToken(rawToken);
  const tokenHint = rawToken.slice(-6);
  return { rawToken, tokenHash, tokenHint };
}

export function hashShareToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

export function computeEffectiveShareStatus(
  share: Pick<StoredTripShareRecord, "status" | "expiresAt">,
  now: Date = new Date()
): "active" | "revoked" | "expired" {
  if (share.status === "revoked") return "revoked";
  if (share.expiresAt && share.expiresAt.getTime() <= now.getTime()) {
    return "expired";
  }
  return "active";
}

export function toTripShareSummaryDTO(
  share: StoredTripShareRecord,
  currentItineraryVersion: number,
  now: Date = new Date()
): TripShareSummaryDTO {
  const status = computeEffectiveShareStatus(share, now);
  return {
    shareId: share.shareId,
    tripId: share.tripId,
    itineraryVersion: share.itineraryVersion,
    selectedSections: [...share.selectedSections],
    tokenHint: share.tokenHint,
    status,
    needsRefresh:
      status === "active" && share.itineraryVersion < currentItineraryVersion,
    createdAt: share.createdAt.toISOString(),
    expiresAt: share.expiresAt ? share.expiresAt.toISOString() : null,
    revokedAt: share.revokedAt ? share.revokedAt.toISOString() : null,
  };
}

function sanitizeText(value: unknown, maxLen = 1200): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLen);
}

function formatMoneyLabel(
  amount: number | null | undefined,
  currency: string
): string | undefined {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return undefined;
  }
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return `${currency} ${Math.round(amount).toLocaleString(locale)}`;
}

function formatMinorMoneyLabel(amountMinor: number, currency: string): string {
  const major = amountMinor / 100;
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return `${currency} ${major.toLocaleString(locale, {
    minimumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatScheduleLabel(act: ItineraryActivity): string | undefined {
  if (!act.schedule) return undefined;
  if (act.schedule.startTime && act.schedule.endTime) {
    return `${act.schedule.startTime} - ${act.schedule.endTime}`;
  }
  if (act.schedule.startTime) return act.schedule.startTime;
  return act.schedule.period
    ? act.schedule.period.charAt(0).toUpperCase() + act.schedule.period.slice(1)
    : undefined;
}

function formatDateSummary(record: StoredItineraryRecord): string {
  const dates = record.tripRequest.dates;
  const days = record.itinerary.totalDurationDays;
  const unit = days === 1 ? "Day" : "Days";
  if (dates.dateMode === "fixed" && dates.startDate && dates.endDate) {
    return `${dates.startDate} to ${dates.endDate} (${days} ${unit})`;
  }
  const monthSuffix = dates.preferredMonth ? ` · ${dates.preferredMonth}` : "";
  return `${days} ${unit} · Flexible dates${monthSuffix}`;
}

function getCalendarDateLabel(
  record: StoredItineraryRecord,
  dayNumber: number
): string | null {
  const dates = record.tripRequest.dates;
  if (dates.dateMode !== "fixed" || !dates.startDate) return null;
  const start = new Date(`${dates.startDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return null;
  start.setUTCDate(start.getUTCDate() + (dayNumber - 1));
  return start.toISOString().slice(0, 10);
}

export function buildPublicItinerarySnapshot(input: {
  record: StoredItineraryRecord;
  userState: ItineraryUserState;
  route: ItineraryRouteRecord | null;
  finance?: {
    currency: TripFinanceSnapshotDTO["budget"]["currency"];
    categories: ExpenseCategoryDTO[];
    expenses: TripExpenseDTO[];
    travellerCount: number;
  };
  selectedSections?: ShareSectionKey[];
  snapshotCreatedAt?: Date;
}): PublicSharedItineraryPayload {
  const { record, userState, route, finance } = input;
  const sections =
    input.selectedSections && input.selectedSections.length > 0
      ? Array.from(new Set(input.selectedSections))
      : [...DEFAULT_SHARE_SECTIONS];

  const include = new Set<ShareSectionKey>(sections);
  const { itinerary } = record;
  const effectiveTitle =
    sanitizeText(userState.customTitle, 160) || sanitizeText(itinerary.title, 160);
  const nowIso = (input.snapshotCreatedAt ?? new Date()).toISOString();

  const travellers = record.tripRequest.travellers;
  const travellerLabel = `${itinerary.travellerCount} ${
    itinerary.travellerCount === 1 ? "Traveller" : "Travellers"
  } (${travellers.adults}A${
    travellers.children ? ` · ${travellers.children}C` : ""
  }${travellers.seniors ? ` · ${travellers.seniors}S` : ""})`;

  const includeNotes = include.has("personalNotes");

  let days: PublicSharedDayPlan[] | undefined;
  if (include.has("itinerary")) {
    days = itinerary.days.map((day) => {
      const dailyEst = formatMoneyLabel(
        day.estimatedDailyExpenses.groupAmount,
        day.estimatedDailyExpenses.currency
      );
      return {
        dayNumber: day.dayNumber,
        calendarDateLabel: getCalendarDateLabel(record, day.dayNumber),
        title: sanitizeText(day.title, 180),
        theme: sanitizeText(day.theme, 180),
        primaryDestination: sanitizeText(day.primaryDestination, 140),
        activities: day.activities.map((act) => {
          const rawNote = includeNotes ? userState.activityNotes[act.id] : undefined;
          const sanitizedNote = rawNote ? sanitizeText(rawNote, 600) : "";
          const costAmt = act.estimatedCost?.amount;
          const costCur = act.estimatedCost?.currency || itinerary.budgetBreakdown.currency;
          const costLabel =
            costAmt !== null && costAmt !== undefined
              ? `${formatMoneyLabel(costAmt, costCur)} (AI est. · ${act.estimatedCost?.scope || "group"})`
              : undefined;
          return {
            name: sanitizeText(act.name, 160),
            description: sanitizeText(act.description, 500),
            category: sanitizeText(act.category, 60),
            location: sanitizeText(act.location, 160),
            ...(formatScheduleLabel(act)
              ? { scheduleLabel: formatScheduleLabel(act) }
              : {}),
            estimatedDurationMinutes: act.estimatedDurationMinutes,
            ...(costLabel ? { estimatedCostLabel: costLabel } : {}),
            isMandatory: Boolean(act.isMandatory),
            verificationStatus: act.verificationStatus,
            ...(sanitizedNote ? { personalNote: sanitizedNote } : {}),
          };
        }),
        ...(day.overnightStay
          ? {
              overnightStay: {
                area: sanitizeText(day.overnightStay.area, 140),
                style: sanitizeText(day.overnightStay.style, 100),
                ...(day.overnightStay.note
                  ? { note: sanitizeText(day.overnightStay.note, 260) }
                  : {}),
              },
            }
          : {}),
        ...(dailyEst ? { estimatedDailyLabel: `${dailyEst} (AI est.)` } : {}),
      };
    });
  }

  let actualExpenses: PublicSharedItineraryPayload["actualExpenses"];
  if (include.has("actualExpenses") && finance) {
    // Privacy rule: strip payer IDs, participant names, split shares, balances, and settlements.
    const catMap = new Map(
      finance.categories.map((c) => [c.categoryId, sanitizeText(c.name, 60)])
    );
    const totalActualMinor = finance.expenses.reduce(
      (sum, e) => sum + e.amountMinor,
      0
    );
    const divisor = Math.max(1, finance.travellerCount || 1);
    actualExpenses = {
      currency: finance.currency,
      totalActualMinor,
      perPersonActualMinor: Math.round(totalActualMinor / divisor),
      items: finance.expenses.map((exp) => ({
        description: sanitizeText(exp.description, 160),
        categoryName: catMap.get(exp.categoryId) || "Other",
        amountMinor: exp.amountMinor,
        expenseDate: sanitizeText(exp.expenseDate, 20),
        dayNumber: exp.dayNumber ?? null,
      })),
    };
  }

  const disclaimers: string[] = [
    "Read-only snapshot: reflects the itinerary version active when this link was created.",
    "AI-generated timings, activity suggestions, and cost estimates require independent verification before travel.",
    "Private account records, participant balances, and settlement histories are excluded.",
  ];

  return {
    title: effectiveTitle,
    ...(include.has("overview")
      ? { summary: sanitizeText(itinerary.summary, 1000) }
      : {}),
    dateLabel: formatDateSummary(record),
    travellerLabel,
    transportLabel: sanitizeText(
      itinerary.transportationRequirements.primaryMode,
      80
    ),
    totalDurationDays: itinerary.totalDurationDays,
    travellerCount: itinerary.travellerCount,
    destinationSequence: itinerary.destinationSequence.map((d) =>
      sanitizeText(d, 120)
    ),
    itineraryVersion: record.itineraryVersion ?? 1,
    snapshotCreatedAt: nowIso,
    lastUpdatedAt: record.updatedAt.toISOString(),
    selectedSections: sections,
    ...(include.has("overview")
      ? {
          overview: {
            summary: sanitizeText(itinerary.summary, 1000),
            overnightStayRecommendations:
              itinerary.overnightStayRecommendations.map((s) => ({
                destination: sanitizeText(s.destination, 120),
                area: sanitizeText(s.area, 120),
                tier: sanitizeText(s.tier, 60),
                nights: s.nights,
                note: sanitizeText(s.note, 280),
              })),
            transportationRequirements: {
              primaryMode: sanitizeText(
                itinerary.transportationRequirements.primaryMode,
                80
              ),
              localTransport: sanitizeText(
                itinerary.transportationRequirements.localTransport,
                220
              ),
              notes: itinerary.transportationRequirements.notes.map((n) =>
                sanitizeText(n, 240)
              ),
            },
          },
        }
      : {}),
    ...(days ? { days } : {}),
    ...(include.has("route")
      ? {
          routeSummary: route
            ? {
                mode: route.mode,
                totalDistanceMeters: route.totalDistanceMeters,
                totalDrivingSeconds: route.totalDrivingSeconds,
                verificationStatus: route.verificationStatus,
                attributionText: sanitizeText(route.attributionText, 220),
                limitations: route.limitations.map((l) => sanitizeText(l, 220)),
                daySummaries: route.daySummaries.map((d) => ({
                  dayNumber: d.dayNumber,
                  totalDistanceMeters: d.totalDistanceMeters,
                  drivingDurationSeconds: d.drivingDurationSeconds,
                  warnings: d.warnings.map((w) => sanitizeText(w, 220)),
                })),
              }
            : null,
        }
      : {}),
    ...(include.has("estimatedBudget")
      ? {
          estimatedBudget: {
            currency: itinerary.budgetBreakdown.currency,
            estimatedTotalGroupCost:
              itinerary.budgetBreakdown.estimatedTotalGroupCost,
            estimatedTotalPerPersonCost:
              itinerary.budgetBreakdown.estimatedTotalPerPersonCost,
            hasUnknownCosts: itinerary.budgetBreakdown.hasUnknownCosts,
            items: itinerary.budgetBreakdown.items.map((item) => ({
              category: item.category,
              label: sanitizeText(item.label, 80),
              groupAmount: item.groupAmount,
              perPersonAmount: item.perPersonAmount,
              includedInBudget: item.includedInBudget,
            })),
            ...(itinerary.estimatedDailyExpensesSummary.note
              ? {
                  note: sanitizeText(
                    itinerary.estimatedDailyExpensesSummary.note,
                    240
                  ),
                }
              : {}),
          },
        }
      : {}),
    ...(include.has("recommendations")
      ? {
          recommendations: {
            recommendations: itinerary.recommendations.map((r) =>
              sanitizeText(r, 300)
            ),
            travelAdvisories: itinerary.travelAdvisories.map((a) =>
              sanitizeText(a, 300)
            ),
            assumptions: itinerary.assumptions.map((a) => sanitizeText(a, 240)),
            limitations: itinerary.limitations.map((l) => sanitizeText(l, 240)),
          },
        }
      : {}),
    ...(include.has("packingChecklist")
      ? {
          packingChecklist: itinerary.packingChecklist.map((p) => ({
            item: sanitizeText(p.item, 160),
            category: sanitizeText(p.category, 60),
            essential: Boolean(p.essential),
          })),
        }
      : {}),
    ...(actualExpenses ? { actualExpenses } : {}),
    disclaimers,
  };
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDistanceLabel(meters: number | null): string {
  if (meters === null || meters === undefined) return "Unavailable";
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatSecondsLabel(seconds: number | null): string {
  if (seconds === null || seconds === undefined) return "Unavailable";
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export function renderPublicItineraryHtml(params: {
  view?: PublicShareViewDTO | null;
  errorState?: "expired" | "revoked" | "not_found";
  errorMessage?: string;
}): string {
  const { view, errorState, errorMessage } = params;

  const baseStyles = `
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 24px 16px 48px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
        background: #F5F8FA;
        color: #17212A;
        line-height: 1.55;
      }
      .shell { max-width: 820px; margin: 0 auto; }
      .brand {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 16px;
        font-size: 13px;
        color: #475569;
      }
      .brand-mark { font-weight: 800; color: #0F3D56; font-size: 16px; letter-spacing: -0.2px; }
      .badge {
        display: inline-block;
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 600;
        background: #E6F6F4;
        color: #0B6E65;
      }
      .badge-warn { background: #FEF3E7; color: #B45309; }
      .card {
        background: #FFFFFF;
        border: 1px solid #E2E8F0;
        border-radius: 16px;
        padding: 20px;
        margin-bottom: 16px;
      }
      .hero {
        background: linear-gradient(135deg, #0F3D56 0%, #0D9488 100%);
        color: #FFFFFF;
        border: none;
      }
      .hero h1 { margin: 8px 0 6px; font-size: 24px; line-height: 1.25; }
      .meta-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 10px 18px;
        margin-top: 12px;
        font-size: 13px;
        opacity: 0.94;
      }
      h2 { margin: 0 0 12px; font-size: 18px; color: #0F3D56; }
      h3 { margin: 0 0 8px; font-size: 15px; color: #17212A; }
      .route-chain { font-weight: 600; color: #0D9488; font-size: 14px; }
      .day-header {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: 8px;
        border-bottom: 1px solid #EEF2F6;
        padding-bottom: 8px;
        margin-bottom: 12px;
      }
      .activity {
        border-left: 3px solid #0D9488;
        padding-left: 12px;
        margin-bottom: 12px;
      }
      .activity-meta { font-size: 12px; color: #475569; margin-bottom: 2px; }
      .note-box {
        margin-top: 6px;
        padding: 8px 10px;
        background: #FEF3E7;
        border-radius: 8px;
        font-size: 13px;
        color: #17212A;
      }
      table { width: 100%; border-collapse: collapse; font-size: 13px; }
      th, td {
        text-align: left;
        padding: 8px 6px;
        border-bottom: 1px solid #EEF2F6;
      }
      th { color: #475569; font-weight: 600; }
      ul { margin: 8px 0 0; padding-left: 18px; }
      li { margin-bottom: 6px; font-size: 14px; }
      .footer {
        font-size: 12px;
        color: #64748B;
        margin-top: 20px;
        text-align: center;
      }
      .status-card { text-align: center; padding: 40px 24px; }
      .status-title { color: #0F3D56; font-size: 20px; margin-bottom: 8px; }
    </style>
  `;

  if (!view || errorState) {
    const title =
      errorState === "revoked"
        ? "Shared Link Revoked"
        : errorState === "expired"
          ? "Shared Link Expired"
          : "Shared Itinerary Unavailable";
    const desc =
      errorMessage ||
      (errorState === "revoked"
        ? "The trip owner revoked access to this shared itinerary link."
        : errorState === "expired"
          ? "This read-only itinerary link has passed its expiration date."
          : "This shared itinerary link could not be found.");

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow, noarchive" />
  <title>${escapeHtml(title)} — RoamAI</title>
  ${baseStyles}
</head>
<body>
  <main class="shell">
    <div class="brand">
      <span class="brand-mark">RoamAI</span>
      <span class="badge badge-warn">Read-Only Share</span>
    </div>
    <section class="card status-card">
      <h1 class="status-title">${escapeHtml(title)}</h1>
      <p>${escapeHtml(desc)}</p>
      <p style="font-size: 13px; color: #64748B;">Ask the trip organizer for a fresh sharing link if you still need access.</p>
    </section>
  </main>
</body>
</html>`;
  }

  const s = view.snapshot;

  const overviewHtml = s.overview
    ? `<section class="card">
        <h2>Trip Overview</h2>
        <p>${escapeHtml(s.overview.summary)}</p>
        <p class="route-chain">${escapeHtml(s.destinationSequence.join(" → "))}</p>
        <p style="font-size: 13px; color: #475569; margin-top: 8px;">
          <strong>Local transport:</strong> ${escapeHtml(s.overview.transportationRequirements.localTransport)}
        </p>
        ${
          s.overview.overnightStayRecommendations.length > 0
            ? `<h3 style="margin-top: 12px;">Overnight Stay Areas (AI Estimate)</h3>
               <ul>${s.overview.overnightStayRecommendations
                 .map(
                   (stay) =>
                     `<li><strong>${escapeHtml(stay.destination)}</strong> — ${escapeHtml(stay.area)} (${escapeHtml(stay.tier)}, ${stay.nights} night${stay.nights === 1 ? "" : "s"})${stay.note ? `: ${escapeHtml(stay.note)}` : ""}</li>`
                 )
                 .join("")}</ul>`
            : ""
        }
      </section>`
    : "";

  const daysHtml =
    s.days && s.days.length > 0
      ? `<section class="card">
          <h2>Day-Wise Itinerary</h2>
          ${s.days
            .map(
              (day) => `
              <div style="margin-bottom: 18px;">
                <div class="day-header">
                  <div>
                    <h3>Day ${day.dayNumber}: ${escapeHtml(day.title)}</h3>
                    <div style="font-size: 13px; color: #475569;">${escapeHtml(day.primaryDestination)}${day.calendarDateLabel ? ` · ${escapeHtml(day.calendarDateLabel)}` : ""}</div>
                  </div>
                  ${day.estimatedDailyLabel ? `<span class="badge">${escapeHtml(day.estimatedDailyLabel)}</span>` : ""}
                </div>
                ${day.activities
                  .map(
                    (act) => `
                    <div class="activity">
                      <div class="activity-meta">
                        ${act.scheduleLabel ? `${escapeHtml(act.scheduleLabel)} · ` : ""}${escapeHtml(act.category)} · ${escapeHtml(act.location)}
                        ${act.estimatedCostLabel ? ` · ${escapeHtml(act.estimatedCostLabel)}` : ""}
                      </div>
                      <strong>${escapeHtml(act.name)}</strong>
                      <div style="font-size: 14px; color: #334155;">${escapeHtml(act.description)}</div>
                      ${
                        act.personalNote
                          ? `<div class="note-box"><strong>Shared Note:</strong> ${escapeHtml(act.personalNote)}</div>`
                          : ""
                      }
                    </div>`
                  )
                  .join("")}
                ${
                  day.overnightStay
                    ? `<div style="font-size: 13px; color: #475569;"><strong>Overnight:</strong> ${escapeHtml(day.overnightStay.area)} (${escapeHtml(day.overnightStay.style)})</div>`
                    : ""
                }
              </div>`
            )
            .join("")}
        </section>`
      : "";

  const routeHtml = s.selectedSections.includes("route")
    ? `<section class="card">
        <h2>Route Summary</h2>
        ${
          s.routeSummary
            ? `<p style="font-size: 14px;">
                 <strong>Mode:</strong> ${escapeHtml(s.routeSummary.mode)} ·
                 <strong>Distance:</strong> ${escapeHtml(formatDistanceLabel(s.routeSummary.totalDistanceMeters))} ·
                 <strong>Est. Drive Time:</strong> ${escapeHtml(formatSecondsLabel(s.routeSummary.totalDrivingSeconds))}
               </p>
               <table>
                 <thead><tr><th>Day</th><th>Distance</th><th>Drive Time</th><th>Notes</th></tr></thead>
                 <tbody>
                   ${s.routeSummary.daySummaries
                     .map(
                       (d) => `<tr>
                         <td>Day ${d.dayNumber}</td>
                         <td>${escapeHtml(formatDistanceLabel(d.totalDistanceMeters))}</td>
                         <td>${escapeHtml(formatSecondsLabel(d.drivingDurationSeconds))}</td>
                         <td>${escapeHtml(d.warnings.join(" ") || "No route alerts")}</td>
                       </tr>`
                     )
                     .join("")}
                 </tbody>
               </table>
               <p style="font-size: 12px; color: #64748B; margin-top: 8px;">${escapeHtml(s.routeSummary.attributionText)}</p>`
            : `<p style="font-size: 14px; color: #475569;">Verified route distance metrics were not attached to this snapshot.</p>`
        }
      </section>`
    : "";

  const budgetHtml = s.estimatedBudget
    ? `<section class="card">
        <h2>Estimated Trip Budget (Unverified AI Estimate)</h2>
        <p style="font-size: 14px;">
          <strong>Estimated Group Total:</strong> ${escapeHtml(formatMoneyLabel(s.estimatedBudget.estimatedTotalGroupCost, s.estimatedBudget.currency) || "Unavailable")} ·
          <strong>Per Person:</strong> ${escapeHtml(formatMoneyLabel(s.estimatedBudget.estimatedTotalPerPersonCost, s.estimatedBudget.currency) || "Unavailable")}
        </p>
        <table>
          <thead><tr><th>Category</th><th>Group Est.</th><th>Per Person</th></tr></thead>
          <tbody>
            ${s.estimatedBudget.items
              .map(
                (item) => `<tr>
                  <td>${escapeHtml(item.label)}</td>
                  <td>${escapeHtml(formatMoneyLabel(item.groupAmount, s.estimatedBudget!.currency) || "Unavailable")}</td>
                  <td>${escapeHtml(formatMoneyLabel(item.perPersonAmount, s.estimatedBudget!.currency) || "Unavailable")}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </section>`
    : "";

  const actualExpensesHtml = s.actualExpenses
    ? `<section class="card">
        <h2>Shared Expense Log</h2>
        <p style="font-size: 14px;">
          <strong>Total Recorded:</strong> ${escapeHtml(formatMinorMoneyLabel(s.actualExpenses.totalActualMinor, s.actualExpenses.currency))} ·
          <strong>Per Traveller:</strong> ${escapeHtml(formatMinorMoneyLabel(s.actualExpenses.perPersonActualMinor, s.actualExpenses.currency))}
        </p>
        ${
          s.actualExpenses.items.length > 0
            ? `<table>
                <thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Amount</th></tr></thead>
                <tbody>
                  ${s.actualExpenses.items
                    .map(
                      (exp) => `<tr>
                        <td>${escapeHtml(exp.expenseDate)}</td>
                        <td>${escapeHtml(exp.description)}</td>
                        <td>${escapeHtml(exp.categoryName)}</td>
                        <td>${escapeHtml(formatMinorMoneyLabel(exp.amountMinor, s.actualExpenses!.currency))}</td>
                      </tr>`
                    )
                    .join("")}
                </tbody>
              </table>`
            : `<p style="font-size: 14px; color: #475569;">No recorded expenses yet.</p>`
        }
      </section>`
    : "";

  const recHtml = s.recommendations
    ? `<section class="card">
        <h2>Travel Recommendations & Considerations</h2>
        ${
          s.recommendations.recommendations.length > 0
            ? `<h3>Recommendations</h3><ul>${s.recommendations.recommendations.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}</ul>`
            : ""
        }
        ${
          s.recommendations.travelAdvisories.length > 0
            ? `<h3 style="margin-top: 12px;">Travel Advisories</h3><ul>${s.recommendations.travelAdvisories.map((a) => `<li>${escapeHtml(a)}</li>`).join("")}</ul>`
            : ""
        }
        ${
          s.recommendations.limitations.length > 0
            ? `<h3 style="margin-top: 12px;">Data Limitations</h3><ul>${s.recommendations.limitations.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>`
            : ""
        }
      </section>`
    : "";

  const packingHtml =
    s.packingChecklist && s.packingChecklist.length > 0
      ? `<section class="card">
          <h2>Packing Checklist</h2>
          <ul>
            ${s.packingChecklist
              .map(
                (p) =>
                  `<li><strong>${escapeHtml(p.item)}</strong> (${escapeHtml(p.category)})${p.essential ? " · Essential" : ""}</li>`
              )
              .join("")}
          </ul>
        </section>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow, noarchive" />
  <title>${escapeHtml(s.title)} — Shared RoamAI Itinerary</title>
  ${baseStyles}
</head>
<body>
  <main class="shell">
    <div class="brand">
      <span class="brand-mark">RoamAI · Shared Itinerary</span>
      <span class="badge">v${s.itineraryVersion} · Read-Only</span>
    </div>

    <section class="card hero">
      <div style="font-size: 12px; opacity: 0.9;">Snapshot generated ${escapeHtml(s.snapshotCreatedAt.slice(0, 10))}</div>
      <h1>${escapeHtml(s.title)}</h1>
      <div class="meta-grid">
        <span>📅 ${escapeHtml(s.dateLabel)}</span>
        <span>👥 ${escapeHtml(s.travellerLabel)}</span>
        <span>🧭 ${escapeHtml(s.transportLabel)}</span>
      </div>
    </section>

    ${overviewHtml}
    ${daysHtml}
    ${routeHtml}
    ${budgetHtml}
    ${actualExpensesHtml}
    ${recHtml}
    ${packingHtml}

    <section class="card">
      <h3>Important Disclosures</h3>
      <ul>
        ${s.disclaimers.map((d) => `<li>${escapeHtml(d)}</li>`).join("")}
      </ul>
    </section>

    <footer class="footer">
      RoamAI Read-Only Travel Share · Link expires ${escapeHtml(view.expiresAt ? view.expiresAt.slice(0, 10) : "never")}
    </footer>
  </main>
</body>
</html>`;
}

