import { readFileSync } from 'node:fs';
import { URL, fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ScoreResultSchema,
  ScoringProductInputSchema,
  type NutriGrade,
  type ScoringProductInput,
  type TrafficLightLevel,
} from '@truelabel/schemas';
import { scoreProduct } from '../index.js';

interface ProductFixture {
  id: string;
  sourceNote: string;
  input: ScoringProductInput;
  expected: {
    nutriPoints: number;
    grade: NutriGrade;
    baseStars: number;
    adjustedStars: number;
    novaGroup: 1 | 2 | 3 | 4;
    trafficLights: Record<'fat' | 'saturatedFat' | 'sugars' | 'salt', TrafficLightLevel>;
  };
}

const fixturesPath = fileURLToPath(
  new URL('../../../../data/fixtures/indian-products.json', import.meta.url),
);
const fixtures = JSON.parse(readFileSync(fixturesPath, 'utf8')) as ProductFixture[];

describe('Indian packaged food fixtures (hand-verified against 2017 spec)', () => {
  it('contains at least 20 real Indian product fixtures', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(20);
  });

  it.each(fixtures)('scores fixture "$id" ($input.name) accurately', (fixture) => {
    const parsedInput = ScoringProductInputSchema.safeParse(fixture.input);
    expect(parsedInput.success).toBe(true);

    const result = scoreProduct(fixture.input);
    expect(ScoreResultSchema.safeParse(result).success).toBe(true);
    expect(result.status).toBe('ok');

    expect(result.nutriScore.points).toBe(fixture.expected.nutriPoints);
    expect(result.nutriScore.grade).toBe(fixture.expected.grade);
    expect(result.stars.base).toBe(fixture.expected.baseStars);
    expect(result.stars.adjusted).toBe(fixture.expected.adjustedStars);
    expect(result.nova.group).toBe(fixture.expected.novaGroup);

    expect(result.trafficLights.fat.level).toBe(fixture.expected.trafficLights.fat);
    expect(result.trafficLights.saturatedFat.level).toBe(
      fixture.expected.trafficLights.saturatedFat,
    );
    expect(result.trafficLights.sugars.level).toBe(fixture.expected.trafficLights.sugars);
    expect(result.trafficLights.salt.level).toBe(fixture.expected.trafficLights.salt);
  });
});
