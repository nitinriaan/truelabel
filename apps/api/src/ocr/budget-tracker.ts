import { normalizeDayKey, normalizeMonthKey } from '@truelabel/ocr';
import type { OcrBudgetStatus, OcrProviderName } from '@truelabel/schemas';

export interface OcrBudgetOptions {
  monthlyCapUsd?: number;
  dailyIpLimit?: number;
}

export interface OcrAdminStats {
  budgetStatus: OcrBudgetStatus;
  totalScans: number;
  cacheHits: number;
  visionScans: number;
  fallbackScans: number;
}

export class OcrBudgetTracker {
  private readonly monthlyCapUsd: number;
  private readonly dailyIpLimit: number;
  private readonly spentByMonth = new Map<string, number>();
  private readonly countByDayIp = new Map<string, number>();
  private totalScans = 0;
  private cacheHits = 0;
  private visionScans = 0;
  private fallbackScans = 0;

  constructor(options: OcrBudgetOptions = {}) {
    const envCap = Number.parseFloat(process.env.OCR_MONTHLY_BUDGET_USD ?? '');
    const envLimit = Number.parseInt(process.env.OCR_DAILY_IP_LIMIT ?? '', 10);
    this.monthlyCapUsd =
      options.monthlyCapUsd ?? (Number.isFinite(envCap) && envCap >= 0 ? envCap : 5.0);
    this.dailyIpLimit =
      options.dailyIpLimit ?? (Number.isFinite(envLimit) && envLimit >= 1 ? envLimit : 10);
  }

  getStatus(clientIp = 'unknown', now = new Date()): OcrBudgetStatus {
    const monthKey = normalizeMonthKey(now);
    const dayIpKey = `${normalizeDayKey(now)}:${clientIp}`;
    const spentUsd = Math.round((this.spentByMonth.get(monthKey) ?? 0) * 10000) / 10000;
    const usedToday = this.countByDayIp.get(dayIpKey) ?? 0;

    return {
      monthKey,
      spentUsd,
      capUsd: this.monthlyCapUsd,
      capReached: spentUsd >= this.monthlyCapUsd,
      remainingDailyIp: Math.max(0, this.dailyIpLimit - usedToday),
      dailyIpLimit: this.dailyIpLimit,
    };
  }

  isIpAllowed(clientIp = 'unknown', now = new Date()): boolean {
    const dayIpKey = `${normalizeDayKey(now)}:${clientIp}`;
    return (this.countByDayIp.get(dayIpKey) ?? 0) < this.dailyIpLimit;
  }

  recordUsage(
    params: {
      clientIp?: string;
      provider: OcrProviderName;
      costUsd: number;
      cached: boolean;
    },
    now = new Date(),
  ): OcrBudgetStatus {
    const clientIp = params.clientIp ?? 'unknown';
    const monthKey = normalizeMonthKey(now);
    const dayIpKey = `${normalizeDayKey(now)}:${clientIp}`;

    this.totalScans += 1;
    if (params.cached) {
      this.cacheHits += 1;
    } else {
      // Only non-cached requests consume the per-IP daily quota.
      this.countByDayIp.set(dayIpKey, (this.countByDayIp.get(dayIpKey) ?? 0) + 1);
      if (params.provider === 'gemini' || params.provider === 'openai') {
        this.visionScans += 1;
      } else if (params.provider === 'tesseract_fallback') {
        this.fallbackScans += 1;
      }
    }

    if (params.costUsd > 0) {
      this.spentByMonth.set(monthKey, (this.spentByMonth.get(monthKey) ?? 0) + params.costUsd);
    }

    return this.getStatus(clientIp, now);
  }

  getAdminStats(now = new Date()): OcrAdminStats {
    return {
      budgetStatus: this.getStatus('admin', now),
      totalScans: this.totalScans,
      cacheHits: this.cacheHits,
      visionScans: this.visionScans,
      fallbackScans: this.fallbackScans,
    };
  }
}
