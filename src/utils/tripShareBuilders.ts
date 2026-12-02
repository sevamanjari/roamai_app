import type {
  ItineraryActivity,
  ItineraryRouteDTO,
  PdfExportFormat,
  ShareSectionKey,
  StoredItineraryDTO,
  TripFinanceSnapshotDTO,
} from "../types/aiItinerary";
import {
  formatCurrencyAmount,
  formatItineraryDateSummary,
  formatTransportModeLabel,
  formatTravellerSummary,
  getDayCalendarDate,
  getEffectiveTripTitle,
  getEffectiveUserState,
} from "./itineraryHelpers";
import { formatMinorCurrency } from "./financeHelpers";

export const DEFAULT_SHARE_SECTIONS: ShareSectionKey[] = [
  "overview",
  "itinerary",
  "route",
  "estimatedBudget",
  "recommendations",
  "packingChecklist",
];

export interface ShareSectionDefinition {
  key: ShareSectionKey;
  label: string;
  description: string;
  privateByDefault: boolean;
}

export const SHARE_SECTION_DEFINITIONS: ShareSectionDefinition[] = [
  {
    key: "overview",
    label: "Trip Overview",
    description: "Title, dates, destinations, and overnight stay areas",
    privateByDefault: false,
  },
  {
    key: "itinerary",
    label: "Day-Wise Itinerary",
    description: "Activities, suggested timings, and descriptions",
    privateByDefault: false,
  },
  {
    key: "route",
    label: "Route Summary",
    description: "Transport mode, distances, drive times, and warnings",
    privateByDefault: false,
  },
  {
    key: "estimatedBudget",
    label: "Estimated Budget",
    description: "AI-estimated group and per-person budget breakdown",
    privateByDefault: false,
  },
  {
    key: "recommendations",
    label: "Travel Recommendations",
    description: "Advisories, assumptions, and data limitations",
    privateByDefault: false,
  },
  {
    key: "packingChecklist",
    label: "Packing Checklist",
    description: "Essential and optional trip packing items",
    privateByDefault: false,
  },
  {
    key: "actualExpenses",
    label: "Actual Expenses (Totals & Items)",
    description:
      "Recorded spend without participant balances or settlements",
    privateByDefault: true,
  },
  {
    key: "personalNotes",
    label: "Personal Notes",
    description: "Your private notes saved on individual activities",
    privateByDefault: true,
  },
];

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function cleanText(raw: unknown, maxLen = 1000): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLen);
}

function formatActivityTime(activity: ItineraryActivity): string {
  const s = activity.schedule;
  if (!s) return "";
  if (s.startTime && s.endTime) return `${s.startTime}–${s.endTime}`;
  if (s.startTime) return s.startTime;
  return s.period ? s.period.charAt(0).toUpperCase() + s.period.slice(1) : "";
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

export function buildPlainTextShareSummary(input: {
  record: StoredItineraryDTO;
  selectedSections: ShareSectionKey[];
  route?: ItineraryRouteDTO | null;
  finance?: TripFinanceSnapshotDTO | null;
  shareUrl?: string;
}): string {
  const { record, selectedSections, route, finance, shareUrl } = input;
  const include = new Set<ShareSectionKey>(
    selectedSections.length > 0 ? selectedSections : DEFAULT_SHARE_SECTIONS
  );
  const title = getEffectiveTripTitle(record);
  const userState = getEffectiveUserState(record);
  const { itinerary } = record;

  const lines: string[] = [];
  lines.push(`${title} (RoamAI v${record.itineraryVersion ?? 1})`);
  lines.push(
    `${formatItineraryDateSummary(record)} · ${formatTravellerSummary(record)} · ${formatTransportModeLabel(record)}`
  );

  if (shareUrl) {
    lines.push(`Read-only trip link: ${shareUrl}`);
  }

  if (include.has("overview")) {
    lines.push("");
    lines.push("OVERVIEW");
    if (itinerary.destinationSequence.length > 0) {
      lines.push(`Route: ${itinerary.destinationSequence.join(" -> ")}`);
    }
    if (itinerary.summary) {
      lines.push(cleanText(itinerary.summary, 420));
    }
  }

  if (include.has("itinerary")) {
    lines.push("");
    lines.push("DAY-WISE ITINERARY");
    const includeNotes = include.has("personalNotes");
    for (const day of itinerary.days) {
      const dateStr = getDayCalendarDate(record, day.dayNumber);
      lines.push(
        `Day ${day.dayNumber}${dateStr ? ` (${dateStr})` : ""}: ${day.title} [${day.primaryDestination}]`
      );
      for (const act of day.activities) {
        const tm = formatActivityTime(act);
        lines.push(`  - ${tm ? `[${tm}] ` : ""}${act.name} (${act.location})`);
        if (includeNotes && userState.activityNotes[act.id]?.trim()) {
          lines.push(
            `    Note: ${cleanText(userState.activityNotes[act.id], 220)}`
          );
        }
      }
    }
  }

  if (include.has("route")) {
    lines.push("");
    lines.push("ROUTE SUMMARY");
    if (route) {
      lines.push(
        `Total Distance: ${formatDistanceLabel(route.totalDistanceMeters)} · Est. Driving: ${formatSecondsLabel(route.totalDrivingSeconds)} (${route.mode})`
      );
    } else {
      lines.push(
        `Mode: ${formatTransportModeLabel(record)} · Route sequence: ${itinerary.destinationSequence.join(" -> ")}`
      );
    }
  }

  if (include.has("estimatedBudget")) {
    const b = itinerary.budgetBreakdown;
    lines.push("");
    lines.push("ESTIMATED BUDGET (AI ESTIMATE)");
    lines.push(
      `Group Est.: ${formatCurrencyAmount(b.estimatedTotalGroupCost, b.currency)} · Per Person: ${formatCurrencyAmount(b.estimatedTotalPerPersonCost, b.currency)}`
    );
  }

  if (include.has("actualExpenses") && finance) {
    lines.push("");
    lines.push("ACTUAL EXPENSES");
    lines.push(
      `Total Recorded: ${formatMinorCurrency(finance.dashboard.actualTotalMinor, finance.budget.currency)} · Per Person: ${formatMinorCurrency(finance.dashboard.actualPerPersonMinor, finance.budget.currency)}`
    );
    for (const exp of finance.expenses.slice(0, 12)) {
      lines.push(
        `  - ${exp.expenseDate}: ${exp.description} (${formatMinorCurrency(exp.amountMinor, exp.currency)})`
      );
    }
    if (finance.expenses.length > 12) {
      lines.push(`  ...and ${finance.expenses.length - 12} more recorded items.`);
    }
  }

  if (include.has("recommendations") && itinerary.recommendations.length > 0) {
    lines.push("");
    lines.push("TRAVEL TIPS");
    for (const tip of itinerary.recommendations.slice(0, 5)) {
      lines.push(`  - ${cleanText(tip, 200)}`);
    }
  }

  if (include.has("packingChecklist") && itinerary.packingChecklist.length > 0) {
    lines.push("");
    lines.push("PACKING CHECKLIST (ESSENTIALS)");
    const essentials = itinerary.packingChecklist.filter((p) => p.essential);
    const list = essentials.length > 0 ? essentials : itinerary.packingChecklist.slice(0, 8);
    lines.push(`  ${list.map((i) => i.item).join(", ")}`);
  }

  lines.push("");
  lines.push(
    "Note: AI timings & estimated costs are unverified. Participant balances and account records are excluded."
  );

  return lines.join("\n").trim();
}

export function buildPdfHtmlDocument(input: {
  record: StoredItineraryDTO;
  format: PdfExportFormat;
  selectedSections: ShareSectionKey[];
  route?: ItineraryRouteDTO | null;
  finance?: TripFinanceSnapshotDTO | null;
  localCoverDataUri?: string | null;
  coverAttributionNote?: string | null;
  isOfflineSnapshot?: boolean;
  isOutdated?: boolean;
}): string {
  const {
    record,
    format,
    selectedSections,
    route,
    finance,
    localCoverDataUri,
    coverAttributionNote,
    isOfflineSnapshot = false,
    isOutdated = false,
  } = input;

  const include = new Set<ShareSectionKey>(
    selectedSections.length > 0 ? selectedSections : DEFAULT_SHARE_SECTIONS
  );
  const userState = getEffectiveUserState(record);
  const title = getEffectiveTripTitle(record);
  const { itinerary } = record;
  const version = record.itineraryVersion ?? 1;
  const updatedLabel = record.updatedAt ? record.updatedAt.slice(0, 16).replace("T", " ") : "Unknown";
  const isDetailed = format === "detailed";
  const includeNotes = include.has("personalNotes");

  const safeDataUri =
    localCoverDataUri && localCoverDataUri.startsWith("data:image/")
      ? localCoverDataUri
      : null;

  const bannerStatusHtml =
    isOfflineSnapshot || isOutdated
      ? `<div class="status-banner ${isOutdated ? "status-warn" : ""}">
          ${
            isOutdated
              ? "Offline Snapshot Notice: This trip has newer updates on the server or pending offline edits; exported details may be outdated."
              : "Generated from downloaded offline data — timings, weather, and provider prices were not refreshed."
          }
         </div>`
      : "";

  const coverHtml = isDetailed
    ? `<section class="cover-page">
        <div class="cover-brand">ROAMAI TRAVEL GUIDE · VERSION ${version}</div>
        ${
          safeDataUri
            ? `<div class="cover-img-wrap"><img src="${safeDataUri}" alt="Trip destination cover" class="cover-img" />${coverAttributionNote ? `<div class="img-credit">${escapeHtml(coverAttributionNote)}</div>` : ""}</div>`
            : `<div class="cover-fallback">
                 <div class="fallback-kicker">OCEAN &amp; ADVENTURE ITINERARY</div>
                 <div class="fallback-route">${escapeHtml(itinerary.destinationSequence.join(" → ") || title)}</div>
               </div>`
        }
        <h1 class="cover-title">${escapeHtml(title)}</h1>
        <p class="cover-summary">${escapeHtml(cleanText(itinerary.summary, 600))}</p>
        <div class="meta-cards">
          <div class="meta-box"><span>Dates</span><strong>${escapeHtml(formatItineraryDateSummary(record))}</strong></div>
          <div class="meta-box"><span>Travellers</span><strong>${escapeHtml(formatTravellerSummary(record))}</strong></div>
          <div class="meta-box"><span>Transport</span><strong>${escapeHtml(formatTransportModeLabel(record))}</strong></div>
          <div class="meta-box"><span>Est. Group Budget</span><strong>${escapeHtml(formatCurrencyAmount(itinerary.budgetBreakdown.estimatedTotalGroupCost, itinerary.budgetBreakdown.currency))}</strong></div>
        </div>
        <div class="cover-footer">
          Last updated: ${escapeHtml(updatedLabel)} UTC · Itinerary v${version}<br/>
          All AI timings, availability, and estimated costs require independent verification.
        </div>
      </section>`
    : `<section class="compact-header">
        <div class="header-top">
          <span class="brand-pill">RoamAI Quick Itinerary · v${version}</span>
          <span class="meta-small">Updated ${escapeHtml(updatedLabel)} UTC</span>
        </div>
        <h1>${escapeHtml(title)}</h1>
        <div class="meta-line">
          <span>${escapeHtml(formatItineraryDateSummary(record))}</span> ·
          <span>${escapeHtml(formatTravellerSummary(record))}</span> ·
          <span>${escapeHtml(formatTransportModeLabel(record))}</span>
        </div>
        <div class="route-pill">${escapeHtml(itinerary.destinationSequence.join(" → "))}</div>
      </section>`;

  const overviewSection =
    include.has("overview") && isDetailed
      ? `<section class="section avoid-break">
          <h2>Trip Overview &amp; Stays</h2>
          <p>${escapeHtml(cleanText(itinerary.summary, 900))}</p>
          <p><strong>Local transport:</strong> ${escapeHtml(itinerary.transportationRequirements.localTransport)}</p>
          ${
            itinerary.overnightStayRecommendations.length > 0
              ? `<table>
                  <thead><tr><th>Destination</th><th>Area</th><th>Style</th><th>Nights</th></tr></thead>
                  <tbody>
                    ${itinerary.overnightStayRecommendations
                      .map(
                        (s) => `<tr>
                          <td>${escapeHtml(s.destination)}</td>
                          <td>${escapeHtml(s.area)}</td>
                          <td>${escapeHtml(s.tier)}</td>
                          <td>${s.nights}</td>
                        </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>`
              : ""
          }
        </section>`
      : "";

  const itinerarySection = include.has("itinerary")
    ? `<section class="section">
        <h2>Day-by-Day Itinerary</h2>
        ${itinerary.days
          .map((day) => {
            const cal = getDayCalendarDate(record, day.dayNumber);
            const dailyEst = formatCurrencyAmount(
              day.estimatedDailyExpenses.groupAmount,
              day.estimatedDailyExpenses.currency
            );
            return `<div class="day-block">
              <div class="day-title-row">
                <div>
                  <h3>Day ${day.dayNumber}: ${escapeHtml(day.title)}</h3>
                  <div class="day-sub">${escapeHtml(day.primaryDestination)}${cal ? ` · ${escapeHtml(cal)}` : ""} · ${escapeHtml(day.theme)}</div>
                </div>
                <span class="est-chip">${escapeHtml(dailyEst === "Unavailable" ? "Cost unavailable" : `${dailyEst} AI est.`)}</span>
              </div>
              ${day.activities
                .map((act) => {
                  const tm = formatActivityTime(act);
                  const cost = act.estimatedCost?.amount;
                  const costCur =
                    act.estimatedCost?.currency || itinerary.budgetBreakdown.currency;
                  const note = includeNotes
                    ? cleanText(userState.activityNotes[act.id], 450)
                    : "";
                  const prog = userState.activityProgress[act.id];
                  return `<div class="activity-card avoid-break">
                    <div class="act-top">
                      <span class="act-time">${escapeHtml(tm || "Flexible")} · ${escapeHtml(act.category)}</span>
                      ${prog && prog !== "pending" ? `<span class="act-status">${escapeHtml(prog.toUpperCase())}</span>` : ""}
                    </div>
                    <div class="act-name">${escapeHtml(act.name)}</div>
                    <div class="act-loc">${escapeHtml(act.location)}${cost !== null && cost !== undefined ? ` · Est. ${escapeHtml(formatCurrencyAmount(cost, costCur))} (${escapeHtml(act.estimatedCost?.scope || "group")})` : ""}</div>
                    ${isDetailed ? `<div class="act-desc">${escapeHtml(cleanText(act.description, 420))}</div>` : ""}
                    ${note ? `<div class="act-note"><strong>Note:</strong> ${escapeHtml(note)}</div>` : ""}
                  </div>`;
                })
                .join("")}
            </div>`;
          })
          .join("")}
      </section>`
    : "";

  const routeSection = include.has("route")
    ? `<section class="section avoid-break">
        <h2>Route Information</h2>
        ${
          route
            ? `<p>
                <strong>Mode:</strong> ${escapeHtml(route.mode)} ·
                <strong>Distance:</strong> ${escapeHtml(formatDistanceLabel(route.totalDistanceMeters))} ·
                <strong>Drive Time:</strong> ${escapeHtml(formatSecondsLabel(route.totalDrivingSeconds))} ·
                <strong>Status:</strong> ${escapeHtml(route.verificationStatus)}
              </p>
              <table>
                <thead><tr><th>Day</th><th>Distance</th><th>Drive Time</th><th>Advisories</th></tr></thead>
                <tbody>
                  ${route.daySummaries
                    .map(
                      (d) => `<tr>
                        <td>Day ${d.dayNumber}</td>
                        <td>${escapeHtml(formatDistanceLabel(d.totalDistanceMeters))}</td>
                        <td>${escapeHtml(formatSecondsLabel(d.drivingDurationSeconds))}</td>
                        <td>${escapeHtml(d.warnings.join("; ") || "None")}</td>
                      </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
              <p class="muted-note">${escapeHtml(route.attributionText)}</p>`
            : `<p>Planned sequence: ${escapeHtml(itinerary.destinationSequence.join(" → "))}. Detailed verified route metrics are not cached offline.</p>`
        }
      </section>`
    : "";

  const budgetSection = include.has("estimatedBudget")
    ? `<section class="section avoid-break">
        <h2>Estimated Budget (Unverified AI Estimate)</h2>
        <p>
          <strong>Estimated Group Cost:</strong> ${escapeHtml(formatCurrencyAmount(itinerary.budgetBreakdown.estimatedTotalGroupCost, itinerary.budgetBreakdown.currency))} ·
          <strong>Per Traveller:</strong> ${escapeHtml(formatCurrencyAmount(itinerary.budgetBreakdown.estimatedTotalPerPersonCost, itinerary.budgetBreakdown.currency))}
          ${itinerary.budgetBreakdown.hasUnknownCosts ? " · Includes unpriced items" : ""}
        </p>
        <table>
          <thead><tr><th>Category</th><th>Group Est.</th><th>Per Person</th><th>Basis</th></tr></thead>
          <tbody>
            ${itinerary.budgetBreakdown.items
              .map(
                (i) => `<tr>
                  <td>${escapeHtml(i.label)}</td>
                  <td>${escapeHtml(formatCurrencyAmount(i.groupAmount, itinerary.budgetBreakdown.currency))}</td>
                  <td>${escapeHtml(formatCurrencyAmount(i.perPersonAmount, itinerary.budgetBreakdown.currency))}</td>
                  <td>${escapeHtml(cleanText(i.basis, 90))}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </section>`
    : "";

  const actualExpensesSection =
    include.has("actualExpenses") && finance
      ? `<section class="section avoid-break">
          <h2>Recorded Actual Expenses</h2>
          <p>
            <strong>Total Spent:</strong> ${escapeHtml(formatMinorCurrency(finance.dashboard.actualTotalMinor, finance.budget.currency))} ·
            <strong>Per Traveller:</strong> ${escapeHtml(formatMinorCurrency(finance.dashboard.actualPerPersonMinor, finance.budget.currency))}
          </p>
          ${
            finance.expenses.length > 0
              ? `<table>
                  <thead><tr><th>Date</th><th>Description</th><th>Method</th><th>Amount</th></tr></thead>
                  <tbody>
                    ${finance.expenses
                      .map(
                        (exp) => `<tr>
                          <td>${escapeHtml(exp.expenseDate)}</td>
                          <td>${escapeHtml(cleanText(exp.description, 120))}</td>
                          <td>${escapeHtml(exp.paymentMethod)}</td>
                          <td>${escapeHtml(formatMinorCurrency(exp.amountMinor, exp.currency))}</td>
                        </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>`
              : `<p class="muted-note">No actual expenses have been logged for this trip.</p>`
          }
        </section>`
      : "";

  const packingSection = include.has("packingChecklist")
    ? `<section class="section avoid-break">
        <h2>Packing Checklist</h2>
        <ul>
          ${itinerary.packingChecklist
            .map((p, idx) => {
              const checked = Boolean(userState.packingState[`ai-${idx}`]);
              return `<li>[${checked ? "x" : " "}] <strong>${escapeHtml(p.item)}</strong> (${escapeHtml(p.category)})${p.essential ? " — Essential" : ""}</li>`;
            })
            .join("")}
          ${userState.customPackingItems
            .map(
              (c) =>
                `<li>[${c.packed ? "x" : " "}] <strong>${escapeHtml(c.item)}</strong> (${escapeHtml(c.category)}) · Custom</li>`
            )
            .join("")}
        </ul>
      </section>`
    : "";

  const considerationsSection = include.has("recommendations")
    ? `<section class="section avoid-break">
        <h2>Travel Considerations &amp; Data Limitations</h2>
        ${
          itinerary.recommendations.length > 0
            ? `<h3>Recommendations</h3><ul>${itinerary.recommendations.map((r) => `<li>${escapeHtml(cleanText(r, 260))}</li>`).join("")}</ul>`
            : ""
        }
        ${
          itinerary.travelAdvisories.length > 0
            ? `<h3>Advisories</h3><ul>${itinerary.travelAdvisories.map((a) => `<li>${escapeHtml(cleanText(a, 260))}</li>`).join("")}</ul>`
            : ""
        }
        <h3>Assumptions &amp; Limitations</h3>
        <ul>
          <li>AI-generated itinerary (version ${version}, updated ${escapeHtml(updatedLabel)} UTC).</li>
          ${itinerary.assumptions.map((a) => `<li>${escapeHtml(cleanText(a, 220))}</li>`).join("")}
          ${itinerary.limitations.map((l) => `<li>${escapeHtml(cleanText(l, 220))}</li>`).join("")}
          <li>Private account credentials, participant balances, and settlement records are excluded.</li>
        </ul>
      </section>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} — RoamAI Export</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 15mm 14mm 16mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #17212A;
      background: #FFFFFF;
      font-size: 11px;
      line-height: 1.48;
    }
    .avoid-break {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .status-banner {
      padding: 8px 12px;
      background: #E6EFF4;
      color: #0F3D56;
      border-left: 4px solid #0F3D56;
      margin-bottom: 12px;
      font-size: 10px;
      border-radius: 4px;
    }
    .status-warn {
      background: #FEF3E7;
      color: #B45309;
      border-left-color: #F4A261;
    }
    .cover-page {
      page-break-after: always;
      break-after: page;
      padding: 10px 0 20px;
      display: flex;
      flex-direction: column;
      min-height: 245mm;
    }
    .cover-brand {
      font-size: 11px;
      font-weight: 700;
      color: #0D9488;
      letter-spacing: 1.2px;
      margin-bottom: 14px;
    }
    .cover-img-wrap { margin-bottom: 16px; }
    .cover-img {
      width: 100%;
      height: 220px;
      object-fit: cover;
      border-radius: 12px;
      border: 1px solid #E2E8F0;
    }
    .img-credit {
      font-size: 9px;
      color: #64748B;
      margin-top: 4px;
    }
    .cover-fallback {
      background: #0F3D56;
      color: #FFFFFF;
      border-radius: 12px;
      padding: 26px 20px;
      margin-bottom: 16px;
    }
    .fallback-kicker {
      font-size: 10px;
      letter-spacing: 1px;
      color: #F4A261;
      font-weight: 700;
    }
    .fallback-route {
      font-size: 18px;
      font-weight: 700;
      margin-top: 6px;
    }
    .cover-title {
      font-size: 24px;
      color: #0F3D56;
      margin: 4px 0 8px;
      line-height: 1.2;
    }
    .cover-summary {
      font-size: 12px;
      color: #475569;
      margin: 0 0 18px;
    }
    .meta-cards {
      display: table;
      width: 100%;
      border-spacing: 8px;
      margin: 0 -8px 18px;
    }
    .meta-box {
      display: table-cell;
      width: 25%;
      background: #F5F8FA;
      border: 1px solid #E2E8F0;
      border-radius: 8px;
      padding: 10px;
      vertical-align: top;
    }
    .meta-box span {
      display: block;
      font-size: 9px;
      color: #64748B;
      text-transform: uppercase;
      margin-bottom: 3px;
    }
    .meta-box strong {
      font-size: 11px;
      color: #0F3D56;
    }
    .cover-footer {
      margin-top: auto;
      padding-top: 12px;
      border-top: 1px solid #E2E8F0;
      font-size: 10px;
      color: #64748B;
    }
    .compact-header {
      border-bottom: 2px solid #0F3D56;
      padding-bottom: 10px;
      margin-bottom: 14px;
    }
    .header-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 4px;
    }
    .brand-pill {
      background: #0F3D56;
      color: #FFFFFF;
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 9px;
      font-weight: 700;
    }
    .meta-small { font-size: 9px; color: #64748B; }
    .compact-header h1 { margin: 4px 0; font-size: 18px; color: #0F3D56; }
    .meta-line { font-size: 11px; color: #475569; }
    .route-pill { font-size: 11px; font-weight: 700; color: #0D9488; margin-top: 4px; }
    .section { margin-bottom: 16px; }
    h2 {
      font-size: 14px;
      color: #0F3D56;
      border-bottom: 1px solid #E2E8F0;
      padding-bottom: 4px;
      margin: 0 0 10px;
    }
    h3 { font-size: 12px; color: #0F3D56; margin: 0; }
    .day-block { margin-bottom: 14px; }
    .day-title-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      background: #E6EFF4;
      padding: 7px 10px;
      border-radius: 6px;
      margin-bottom: 8px;
      break-inside: avoid;
    }
    .day-sub { font-size: 10px; color: #475569; margin-top: 2px; }
    .est-chip {
      background: #FFFFFF;
      color: #0F3D56;
      border: 1px solid #E2E8F0;
      border-radius: 999px;
      padding: 2px 7px;
      font-size: 9px;
      font-weight: 600;
      white-space: nowrap;
    }
    .activity-card {
      border-left: 3px solid #0D9488;
      padding: 4px 8px 6px 10px;
      margin-bottom: 7px;
      background: #F5F8FA;
      border-radius: 0 6px 6px 0;
    }
    .act-top { display: flex; justify-content: space-between; font-size: 9.5px; color: #475569; }
    .act-status { font-weight: 700; color: #0B6E65; }
    .act-name { font-size: 11.5px; font-weight: 700; color: #17212A; margin: 2px 0; }
    .act-loc { font-size: 10px; color: #475569; }
    .act-desc { font-size: 10px; color: #334155; margin-top: 3px; }
    .act-note {
      margin-top: 4px;
      padding: 4px 6px;
      background: #FEF3E7;
      border-radius: 4px;
      font-size: 10px;
    }
    table { width: 100%; border-collapse: collapse; margin: 6px 0 8px; font-size: 10px; }
    th, td {
      border: 1px solid #E2E8F0;
      padding: 5px 6px;
      text-align: left;
      vertical-align: top;
    }
    th { background: #F5F8FA; color: #0F3D56; font-weight: 700; }
    ul { margin: 4px 0 8px; padding-left: 16px; }
    li { margin-bottom: 3px; font-size: 10.5px; }
    .muted-note { font-size: 9.5px; color: #64748B; }
    .doc-footer {
      margin-top: 16px;
      padding-top: 8px;
      border-top: 1px solid #E2E8F0;
      font-size: 9px;
      color: #64748B;
      text-align: center;
    }
  </style>
</head>
<body>
  ${bannerStatusHtml}
  ${coverHtml}
  ${overviewSection}
  ${itinerarySection}
  ${routeSection}
  ${budgetSection}
  ${actualExpensesSection}
  ${packingSection}
  ${considerationsSection}
  <div class="doc-footer">
    RoamAI Travel Export · Itinerary v${version} · Updated ${escapeHtml(updatedLabel)} UTC · Read-only personal export
  </div>
</body>
</html>`;
}

