/**
 * Customer Habit & Retention Lock-In Engine (`lockin_engine.ts`)
 *
 * Solves the #1 SaaS churn problem: turns raw pricing diffs into zero-effort,
 * habit-forming workflow outputs at 0.00 AED LLM token cost:
 * 1. Zero-Copy-Paste Baseline Vault (`WatchlistVault`): remembers past snapshots automatically
 *    so switching away means losing months of competitor pricing audit history (Data Moat).
 * 2. Instant Sales Battlecard & Churn-Poaching Script: gives sales/PM teams ready-to-send
 *    counter-positioning copy the moment a rival raises prices or gates features.
 * 3. Ready-to-Paste Slack / Webhook Alert Digest.
 */

import fs from "node:fs";
import path from "node:path";
import { type PricingDiffReport, diffPricingSnapshots } from "./extractor.ts";

function writeVaultAtomicSync(filePath: string, payload: unknown): void {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const tmpPath = `${resolved}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
  fs.renameSync(tmpPath, resolved);
}

export interface ActionableBattlecard {
  headline: string;
  urgencyBadge: "NO_ACTION" | "WATCH" | "POACH_WINDOW_OPEN";
  salesTalkTrack: string;
  poachingEmailSubject: string;
  slackDigestMarkdown: string;
  estimatedHoursSavedPerWeek: number;
}

export interface WatchlistHistoryEntry {
  capturedAtIso: string;
  severity: PricingDiffReport["severity"];
  headline: string;
}

export interface WatchedCompetitorRecord {
  competitorId: string;
  vendorName: string;
  pricingUrl: string;
  latestSnapshot: string;
  updatedAtIso: string;
  history: WatchlistHistoryEntry[];
}

export interface PresetScenario {
  id: string;
  tabLabel: string;
  vendorName: string;
  pricingUrl: string;
  baseline: string;
  current: string;
}

/** Three realistic B2B SaaS stealth-change presets for instant 3-second storefront體驗. */
export const PRESET_SCENARIOS: PresetScenario[] = [
  {
    id: "cloudscale-hike",
    tabLabel: "Case 1 · Pro +25% Hike & SSO Paywall",
    vendorName: "CloudScale AI",
    pricingUrl: "https://cloudscale.example.com/pricing",
    baseline: `
## Starter Plan
$29/month
- 10,000 API requests
- Email support
- Webhook alerts

## Pro Plan
$79/month
- 100,000 API requests
- SSO SAML authentication
- Audit logs (90 days)
- Priority Slack support

## Enterprise Plan
Custom pricing
- Unlimited API requests
- Dedicated VPC
- 24/7 SLA
`.trim(),
    current: `
## Starter Plan
$29/month
- 5,000 API requests
- Email support

## Pro Plan
$99/month
- 100,000 API requests
- Priority Slack support

## Enterprise Plan
Custom pricing
- Unlimited API requests
- SSO SAML authentication
- Audit logs (90 days)
- Dedicated VPC
- 24/7 SLA
`.trim(),
  },
  {
    id: "devflow-seat-trap",
    tabLabel: "Case 2 · Team Plan Hike & Feature Strip",
    vendorName: "DevFlow CI",
    pricingUrl: "https://devflow.example.com/pricing",
    baseline: `
## Free Plan
$0/month
- 2,000 build minutes
- Unlimited public repos
- Parallel runners (4x)

## Team Plan
$45/seat/month
- 20,000 build minutes
- Parallel runners (16x)
- Self-hosted runners
- SOC2 compliance reports

## Enterprise Plan
Custom pricing
- Custom cloud runners
- Dedicated TAM
`.trim(),
    current: `
## Free Plan
$0/month
- 1,000 build minutes
- Unlimited public repos

## Team Plan
$59/seat/month
- 15,000 build minutes
- Parallel runners (16x)

## Enterprise Plan
Custom pricing
- Self-hosted runners
- SOC2 compliance reports
- Custom cloud runners
- Dedicated TAM
`.trim(),
  },
  {
    id: "metrichub-retention-cut",
    tabLabel: "Case 3 · Stealth Retention Downgrade",
    vendorName: "MetricHub Analytics",
    pricingUrl: "https://metrichub.example.com/pricing",
    baseline: `
## Growth Plan
$120/month
- 5M monthly events
- 12-month data retention
- SQL warehouse sync
- Unlimited dashboards

## Scale Plan
$350/month
- 25M monthly events
- 24-month data retention
- Dedicated cluster
`.trim(),
    current: `
## Growth Plan
$120/month
- 3M monthly events
- 30-day data retention
- Unlimited dashboards

## Scale Plan
$399/month
- 25M monthly events
- 24-month data retention
- SQL warehouse sync
- Dedicated cluster
`.trim(),
  },
];

/**
 * Deterministically builds an executive Sales Battlecard & Slack Digest (0 LLM tokens).
 */
export function generateActionableBattlecard(
  report: PricingDiffReport
): ActionableBattlecard {
  if (
    report.tierChanges.length === 0 &&
    report.addedTiers.length === 0 &&
    report.removedTiers.length === 0
  ) {
    return {
      headline: `${report.vendorName}: Pricing & feature matrix unchanged since last check.`,
      urgencyBadge: "NO_ACTION",
      salesTalkTrack: "No pricing movement detected today. Existing positioning holds.",
      poachingEmailSubject: `${report.vendorName} vs Our Transparent Pricing`,
      slackDigestMarkdown: `✅ *${report.vendorName}* — Checked automatically. Zero price or paywall changes.`,
      estimatedHoursSavedPerWeek: 2.5,
    };
  }

  const hikes = report.tierChanges.filter(
    (c) => c.deltaUsd !== null && c.deltaUsd > 0
  );
  const gatedNames = report.paywallShifts.map((s) => s.feature);
  const removedCount = report.tierChanges.reduce(
    (acc, c) => acc + c.removedFeatures.length,
    0
  );

  const headlineParts: string[] = [];
  if (hikes.length > 0) {
    const top = hikes[0];
    headlineParts.push(
      `${top.tierName} hiked +${top.deltaPct}% ($${top.previousMonthlyUsd} -> $${top.currentMonthlyUsd}/mo)`
    );
  }
  if (report.paywallShifts.length > 0) {
    headlineParts.push(
      `${report.paywallShifts.length} feature(s) locked behind ${report.paywallShifts[0].movedToTier}`
    );
  } else if (removedCount > 0) {
    headlineParts.push(`${removedCount} plan allowance(s) quietly reduced`);
  }

  const headline = `${report.vendorName}: ${headlineParts.join(" + ")}`;
  const isPoachWindow =
    report.severity === "CRITICAL_PRICE_HIKE" || report.severity === "HIGH";

  let salesTalkTrack = `Prospects using ${report.vendorName} just hit friction: `;
  if (hikes.length > 0 && gatedNames.length > 0) {
    salesTalkTrack += `${hikes[0].tierName} jumped from $${hikes[0].previousMonthlyUsd} to $${hikes[0].currentMonthlyUsd}/mo (+${hikes[0].deltaPct}%) while "${gatedNames.join(", ")}" moved behind ${report.paywallShifts[0].movedToTier}. Pitch our transparent lock-in rate with those features included on day one.`;
  } else if (gatedNames.length > 0) {
    salesTalkTrack += `"${gatedNames.join(", ")}" was stripped out and gated into ${report.paywallShifts[0].movedToTier}. Lead with zero Enterprise tax.`;
  } else if (hikes.length > 0) {
    salesTalkTrack += `${hikes[0].tierName} increased +${hikes[0].deltaPct}% without adding core features. Offer immediate contract buyout / price-lock.`;
  } else {
    salesTalkTrack += `plan quotas shifted (${report.executiveSummary}). Highlight predictable usage limits.`;
  }

  const slackBullets: string[] = [
    `🚨 *[PricePulse Watchdog] ${headline}*`,
  ];
  for (const c of report.tierChanges) {
    if (c.deltaUsd !== null && c.deltaUsd !== 0) {
      const sign = c.deltaUsd > 0 ? "+" : "";
      slackBullets.push(
        `• *${c.tierName} Price*: \`$${c.previousMonthlyUsd}\` ➔ \`$${c.currentMonthlyUsd}/mo\` (\`${sign}${c.deltaPct}%\`)`
      );
    }
    for (const rem of c.removedFeatures) {
      slackBullets.push(`• *Removed from ${c.tierName}*: ~${rem}~`);
    }
  }
  for (const shift of report.paywallShifts) {
    slackBullets.push(
      `• 🔒 *Paywall Shift*: \`${shift.feature}\` moved *${shift.movedFromTier} ➔ ${shift.movedToTier}*`
    );
  }
  slackBullets.push(`• 🎯 *Sales Play*: ${salesTalkTrack}`);

  return {
    headline,
    urgencyBadge: isPoachWindow ? "POACH_WINDOW_OPEN" : "WATCH",
    salesTalkTrack,
    poachingEmailSubject: `Avoiding the new ${report.vendorName} pricing / paywall change?`,
    slackDigestMarkdown: slackBullets.join("\n"),
    estimatedHoursSavedPerWeek: 3.5,
  };
}

/**
 * Persistent Competitor Snapshot Vault: eliminates manual baseline copy-pasting
 * and compounds historical audit data over time (high switching-cost moat).
 */
export class WatchlistVault {
  private readonly storePath: string;

  constructor(storePath: string) {
    this.storePath = path.resolve(storePath);
  }

  private loadAll(): Record<string, WatchedCompetitorRecord> {
    if (!fs.existsSync(this.storePath)) return {};
    try {
      return JSON.parse(fs.readFileSync(this.storePath, "utf8")) as Record<
        string,
        WatchedCompetitorRecord
      >;
    } catch {
      return {};
    }
  }

  public checkAndRecordSnapshot(params: {
    competitorId: string;
    vendorName: string;
    pricingUrl: string;
    currentContent: string;
    nowIso?: string;
  }): {
    isFirstBaseline: boolean;
    historyDepth: number;
    diff: PricingDiffReport;
    battlecard: ActionableBattlecard;
  } {
    const nowIso = params.nowIso ?? new Date().toISOString();
    const store = this.loadAll();
    const existing = store[params.competitorId];

    if (!existing) {
      const initialDiff = diffPricingSnapshots(
        params.currentContent,
        params.currentContent,
        params.vendorName
      );
      const battlecard = generateActionableBattlecard(initialDiff);
      store[params.competitorId] = {
        competitorId: params.competitorId,
        vendorName: params.vendorName,
        pricingUrl: params.pricingUrl,
        latestSnapshot: params.currentContent,
        updatedAtIso: nowIso,
        history: [
          {
            capturedAtIso: nowIso,
            severity: "NONE",
            headline: "Initial baseline snapshot locked into vault.",
          },
        ],
      };
      writeVaultAtomicSync(this.storePath, store);
      return {
        isFirstBaseline: true,
        historyDepth: 1,
        diff: initialDiff,
        battlecard,
      };
    }

    const diff = diffPricingSnapshots(
      existing.latestSnapshot,
      params.currentContent,
      params.vendorName
    );
    const battlecard = generateActionableBattlecard(diff);

    existing.latestSnapshot = params.currentContent;
    existing.updatedAtIso = nowIso;
    existing.pricingUrl = params.pricingUrl;
    existing.history.push({
      capturedAtIso: nowIso,
      severity: diff.severity,
      headline: battlecard.headline,
    });
    if (existing.history.length > 90) {
      existing.history = existing.history.slice(-90);
    }

    writeVaultAtomicSync(this.storePath, store);
    return {
      isFirstBaseline: false,
      historyDepth: existing.history.length,
      diff,
      battlecard,
    };
  }
}
