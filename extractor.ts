/**
 * Zero-LLM Deterministic B2B Pricing & Stealth Paywall Diff Engine (`extractor.ts`)
 *
 * Iron Law #3: 0.00 AED LLM token cost, < 2ms execution time, 100% deterministic output.
 * Parses HTML or Markdown/plain-text SaaS pricing tables into normalized tiers and
 * detects price hikes, discounts, removed plans, and features shifted behind Enterprise paywalls.
 */

export interface ExtractedPricingTier {
  tierName: string;
  normalizedKey: string;
  monthlyPriceUsd: number | null;
  isCustomEnterprise: boolean;
  billingNote: string;
  features: string[];
}

export interface TierPriceChange {
  tierName: string;
  previousMonthlyUsd: number | null;
  currentMonthlyUsd: number | null;
  deltaUsd: number | null;
  deltaPct: number | null;
  addedFeatures: string[];
  removedFeatures: string[];
}

export interface PaywallShiftAlert {
  feature: string;
  movedFromTier: string;
  movedToTier: string;
}

export interface PricingDiffReport {
  vendorName: string;
  analyzedAtIso: string;
  llmTokensUsed: 0;
  severity: "NONE" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL_PRICE_HIKE";
  addedTiers: string[];
  removedTiers: string[];
  tierChanges: TierPriceChange[];
  paywallShifts: PaywallShiftAlert[];
  executiveSummary: string;
}

const KNOWN_TIER_NAMES = [
  "Free",
  "Hobby",
  "Starter",
  "Basic",
  "Plus",
  "Pro",
  "Professional",
  "Growth",
  "Team",
  "Teams",
  "Business",
  "Scale",
  "Enterprise",
];

const ENTERPRISE_KEYS = new Set(["enterprise", "scale", "custom"]);

function stripHtmlToStructuredLines(raw: string): string[] {
  const withBreaks = raw
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(?:h[1-6]|li|p|div|tr|section|article|header)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#36;/g, "$");

  return withBreaks
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0);
}

function matchTierHeader(line: string): string | null {
  const cleaned = line.replace(/^#+\s*/, "").replace(/\*+/g, "").trim();
  if (cleaned.length > 42) return null;
  for (const name of KNOWN_TIER_NAMES) {
    const re = new RegExp(`^(?:${name})(?:\\s+Plan|\\s+Tier)?$`, "i");
    if (re.test(cleaned)) {
      return name;
    }
  }
  return null;
}

function parsePriceFromLine(line: string): {
  price: number | null;
  isCustom: boolean;
  note: string;
} | null {
  if (/\b(?:custom\s+pricing|contact\s+sales|talk\s+to\s+sales)\b/i.test(line)) {
    return { price: null, isCustom: true, note: "Custom / Contact Sales" };
  }
  if (/^\$?\s*0(?:\.00)?\s*(?:\/\s*(?:mo|month)|free\s+forever)?$/i.test(line)) {
    return { price: 0, isCustom: false, note: "Free ($0/mo)" };
  }
  const m = line.match(
    /\$\s*(\d{1,4}(?:,\d{3})*(?:\.\d{1,2})?)\s*(?:\/\s*(?:user\s*\/\s*)?(?:mo|month|seat)|per\s+(?:month|seat|user))?/i
  );
  if (!m) return null;
  const val = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(val)) return null;
  const perSeat = /\b(?:seat|user)\b/i.test(line);
  return {
    price: val,
    isCustom: false,
    note: perSeat ? `$${val}/seat/mo` : `$${val}/mo`,
  };
}

/**
 * Deterministically extracts pricing tiers, prices, and feature bullets from HTML or Markdown.
 */
export function extractPricingTiers(rawInput: string): ExtractedPricingTier[] {
  const lines = stripHtmlToStructuredLines(rawInput);
  const tiers: ExtractedPricingTier[] = [];
  let current: ExtractedPricingTier | null = null;

  for (const line of lines) {
    const headerName = matchTierHeader(line);
    if (headerName) {
      current = {
        tierName: headerName,
        normalizedKey: headerName.toLowerCase(),
        monthlyPriceUsd: null,
        isCustomEnterprise: ENTERPRISE_KEYS.has(headerName.toLowerCase()),
        billingNote: "",
        features: [],
      };
      tiers.push(current);
      continue;
    }

    if (!current) continue;

    if (current.monthlyPriceUsd === null && !current.billingNote) {
      const parsedPrice = parsePriceFromLine(line);
      if (parsedPrice) {
        current.monthlyPriceUsd = parsedPrice.price;
        if (parsedPrice.isCustom) current.isCustomEnterprise = true;
        current.billingNote = parsedPrice.note;
        continue;
      }
    }

    // Feature bullet detection
    const bullet = line.replace(/^[-•✓✔*+]\s*/, "").trim();
    if (
      bullet.length >= 3 &&
      bullet.length <= 120 &&
      !/^(?:get\s+started|start\s+free|buy\s+now|subscribe|sign\s+up)$/i.test(bullet)
    ) {
      if (!current.features.includes(bullet)) {
        current.features.push(bullet);
      }
    }
  }

  return tiers;
}

function normalizeFeatureKey(feat: string): string {
  return feat
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Compares baseline vs current pricing snapshots and detects stealth price hikes & paywall moves.
 */
export function diffPricingSnapshots(
  baselineRaw: string,
  currentRaw: string,
  vendorName = "Target SaaS"
): PricingDiffReport {
  const baseTiers = extractPricingTiers(baselineRaw);
  const currTiers = extractPricingTiers(currentRaw);

  const baseMap = new Map(baseTiers.map((t) => [t.normalizedKey, t]));
  const currMap = new Map(currTiers.map((t) => [t.normalizedKey, t]));

  const addedTiers: string[] = [];
  const removedTiers: string[] = [];
  const tierChanges: TierPriceChange[] = [];

  for (const [key, curr] of currMap.entries()) {
    if (!baseMap.has(key)) {
      addedTiers.push(curr.tierName);
      continue;
    }
    const prev = baseMap.get(key)!;
    const prevFeatNorm = new Map(prev.features.map((f) => [normalizeFeatureKey(f), f]));
    const currFeatNorm = new Map(curr.features.map((f) => [normalizeFeatureKey(f), f]));

    const addedFeatures: string[] = [];
    const removedFeatures: string[] = [];
    for (const [fk, label] of currFeatNorm.entries()) {
      if (!prevFeatNorm.has(fk)) addedFeatures.push(label);
    }
    for (const [fk, label] of prevFeatNorm.entries()) {
      if (!currFeatNorm.has(fk)) removedFeatures.push(label);
    }

    let deltaUsd: number | null = null;
    let deltaPct: number | null = null;
    if (prev.monthlyPriceUsd !== null && curr.monthlyPriceUsd !== null) {
      deltaUsd = Number((curr.monthlyPriceUsd - prev.monthlyPriceUsd).toFixed(2));
      deltaPct =
        prev.monthlyPriceUsd > 0
          ? Number(((deltaUsd / prev.monthlyPriceUsd) * 100).toFixed(2))
          : curr.monthlyPriceUsd > 0
            ? 100
            : 0;
    }

    if (
      (deltaUsd !== null && deltaUsd !== 0) ||
      addedFeatures.length > 0 ||
      removedFeatures.length > 0
    ) {
      tierChanges.push({
        tierName: curr.tierName,
        previousMonthlyUsd: prev.monthlyPriceUsd,
        currentMonthlyUsd: curr.monthlyPriceUsd,
        deltaUsd,
        deltaPct,
        addedFeatures,
        removedFeatures,
      });
    }
  }

  for (const [key, prev] of baseMap.entries()) {
    if (!currMap.has(key)) {
      removedTiers.push(prev.tierName);
    }
  }

  // Detect Stealth Paywall Shifts: feature removed from a lower tier and present in a higher/Enterprise tier
  const paywallShifts: PaywallShiftAlert[] = [];
  for (const change of tierChanges) {
    for (const removedFeat of change.removedFeatures) {
      const normKey = normalizeFeatureKey(removedFeat);
      for (const curr of currTiers) {
        if (curr.tierName === change.tierName) continue;
        const currPrice = curr.monthlyPriceUsd ?? 999_999;
        const oldPrice = change.currentMonthlyUsd ?? 0;
        const hasFeat = curr.features.some((f) => normalizeFeatureKey(f) === normKey);
        if (hasFeat && (curr.isCustomEnterprise || currPrice > oldPrice)) {
          paywallShifts.push({
            feature: removedFeat,
            movedFromTier: change.tierName,
            movedToTier: curr.tierName,
          });
        }
      }
    }
  }

  let maxHikePct = 0;
  for (const c of tierChanges) {
    if (c.deltaPct !== null && c.deltaPct > maxHikePct) {
      maxHikePct = c.deltaPct;
    }
  }

  let severity: PricingDiffReport["severity"] = "NONE";
  if (maxHikePct >= 20 || paywallShifts.length >= 2) {
    severity = "CRITICAL_PRICE_HIKE";
  } else if (maxHikePct > 0 || paywallShifts.length > 0 || removedTiers.length > 0) {
    severity = "HIGH";
  } else if (tierChanges.length > 0 || addedTiers.length > 0) {
    severity = "MEDIUM";
  }

  const summaryParts: string[] = [];
  if (tierChanges.length === 0 && addedTiers.length === 0 && removedTiers.length === 0) {
    summaryParts.push(`${vendorName}: No pricing or feature changes detected.`);
  } else {
    for (const c of tierChanges) {
      if (c.deltaUsd !== null && c.deltaUsd !== 0) {
        const sign = c.deltaUsd > 0 ? "+" : "";
        summaryParts.push(
          `${c.tierName} plan changed $${c.previousMonthlyUsd} -> $${c.currentMonthlyUsd}/mo (${sign}${c.deltaPct}%)`
        );
      }
    }
    for (const shift of paywallShifts) {
      summaryParts.push(
        `Stealth Paywall Shift: "${shift.feature}" gated from ${shift.movedFromTier} -> ${shift.movedToTier}`
      );
    }
    if (addedTiers.length > 0) summaryParts.push(`Added tiers: ${addedTiers.join(", ")}`);
    if (removedTiers.length > 0) summaryParts.push(`Removed tiers: ${removedTiers.join(", ")}`);
  }

  return {
    vendorName,
    analyzedAtIso: new Date().toISOString(),
    llmTokensUsed: 0,
    severity,
    addedTiers,
    removedTiers,
    tierChanges,
    paywallShifts,
    executiveSummary: summaryParts.join(" | "),
  };
}
