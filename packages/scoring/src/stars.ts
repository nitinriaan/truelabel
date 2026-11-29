import type { ScoringCategory, StarAdjustment } from '@truelabel/schemas';
import {
  BEVERAGE_STAR_CUT_POINTS,
  DEFAULT_SCORING_CONFIG,
  STAR_CUT_POINTS,
  type ScoringConfig,
} from './config.js';
import { hasArtificialSweeteners, type NovaOutput } from './nova.js';

export interface StarsOutput {
  base: number;
  adjusted: number;
  adjustments: StarAdjustment[];
}

const HEALTHY_CLAIM_PATTERN =
  /\b(healthy|diet|light|lite|sugar[\s-]*free|no added sugar|zero sugar|low calorie|fitness|protein|natural|immunity|wellness|diabetic)\b/i;

function mapNutriPointsToBaseStars(
  points: number,
  category: ScoringCategory,
  isPlainWater: boolean,
): number {
  if (category === 'beverage') {
    if (isPlainWater) return 5.0;
    for (const cut of BEVERAGE_STAR_CUT_POINTS) {
      if (points <= cut.maxPoints) return cut.stars;
    }
    return 1.0;
  }

  const table = STAR_CUT_POINTS[category];
  for (const cut of table) {
    if (points <= cut.maxPoints) return cut.stars;
  }
  return 1.0;
}

function clampHalfStar(value: number, min: number, max: number): number {
  const clamped = Math.min(max, Math.max(min, value));
  return Math.round(clamped * 2) / 2;
}

/**
 * Converts continuous Nutri-Score points to base half-star ratings (1.0–5.0)
 * and applies transparent, configurable adjustments.
 */
export function computeStars(params: {
  nutriPoints: number;
  category: ScoringCategory;
  isPlainWater?: boolean;
  nova: NovaOutput;
  highConcernAdditives?: string[];
  ingredientsText?: string;
  claimsOnPack?: string[];
  config?: ScoringConfig;
}): StarsOutput {
  const config = params.config ?? DEFAULT_SCORING_CONFIG;
  const base = mapNutriPointsToBaseStars(
    params.nutriPoints,
    params.category,
    params.isPlainWater ?? false,
  );

  const adjustments: StarAdjustment[] = [];
  let adjusted = base;

  if (params.nova.group === 4) {
    const delta = config.adjustments.nova4Delta;
    adjusted += delta;
    const triggerSample =
      params.nova.triggers.length > 0
        ? `Triggered by: ${params.nova.triggers.slice(0, 3).join(', ')}`
        : 'Classified as ultra-processed (NOVA 4)';
    adjustments.push({
      label: 'Ultra-processed food (NOVA 4)',
      delta,
      reason: triggerSample,
    });
  }

  const highConcern = params.highConcernAdditives ?? [];
  if (highConcern.length > 0) {
    const delta = config.adjustments.highConcernAdditiveDelta;
    adjusted += delta;
    adjustments.push({
      label: 'High-concern additive(s)',
      delta,
      reason: `Contains additive(s) flagged high concern: ${highConcern.join(', ')}`,
    });
  }

  const claimsJoined = (params.claimsOnPack ?? []).join(' ');
  const hasHealthyClaim = HEALTHY_CLAIM_PATTERN.test(claimsJoined);
  if (hasArtificialSweeteners(params.ingredientsText) && hasHealthyClaim) {
    const delta = config.adjustments.sweetenerHealthyClaimDelta;
    adjusted += delta;
    adjustments.push({
      label: 'Artificial sweetener in health-marketed product',
      delta,
      reason:
        'Contains non-sugar artificial sweetener(s) while marketed with health/diet claims (informational note; no star change).',
    });
  }

  return {
    base,
    adjusted: clampHalfStar(adjusted, config.adjustments.minStars, config.adjustments.maxStars),
    adjustments,
  };
}
