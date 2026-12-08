import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NutritionPanel, ProductRecord, ScoringCategory } from '@truelabel/schemas';
import { loadKnowledgeBase } from '../kb-loader.js';
import { evaluateProduct } from '../pipeline.js';
import { SupabaseDataRepository, type StoredProductEntry } from '../repository.js';

interface FixtureInput {
  id: string;
  input: {
    barcode: string;
    name: string;
    category?: ScoringCategory;
    isBeverage?: boolean;
    isPlainWater?: boolean;
    servingSizeG?: number;
    nutritionPer100g?: NutritionPanel;
    fruitVegNutPct?: number;
    ingredientsText?: string;
    claimsOnPack?: string[];
  };
}

export function buildSeedEntriesFromFixtures(rootDir = process.cwd()): StoredProductEntry[] {
  const loadedKb = loadKnowledgeBase(resolve(rootDir, 'data'));
  const fixtures = JSON.parse(
    readFileSync(resolve(rootDir, 'data/fixtures/indian-products.json'), 'utf8'),
  ) as FixtureInput[];

  return fixtures.map((f) => {
    const scoringCategory = f.input.category ?? (f.input.isBeverage ? 'beverage' : 'general');
    const record: ProductRecord = {
      barcode: f.input.barcode,
      name: f.input.name,
      brand: 'TrueLabel Fixture',
      category: f.id.includes('biscuit')
        ? 'biscuits'
        : f.id.includes('chips') || f.id.includes('namkeen')
          ? 'savory snacks'
          : f.id.includes('cola') || f.id.includes('juice') || f.id.includes('drink')
            ? 'beverages'
            : f.id.includes('oats')
              ? 'breakfast cereals'
              : scoringCategory,
      scoringCategory,
      isBeverage: Boolean(f.input.isBeverage),
      isPlainWater: Boolean(f.input.isPlainWater),
      quantityText: null,
      servingSizeG: f.input.servingSizeG ?? null,
      ingredientsText: f.input.ingredientsText ?? null,
      nutritionPer100g: f.input.nutritionPer100g ?? null,
      nutritionPerServing: null,
      fruitVegNutPct: f.input.fruitVegNutPct ?? null,
      novaGroup: null,
      claimsOnPack: f.input.claimsOnPack ?? [],
      allergens: [],
      imageUrl: null,
      source: 'verified',
      dataQuality: 'verified',
    };

    const bundle = evaluateProduct(record, loadedKb, false);
    return {
      record: bundle.response.product,
      stars: bundle.response.score.stars.adjusted,
      grade: bundle.response.score.nutriScore.grade,
      ingredientsParsed: bundle.ingredientAnalysis?.ingredients ?? null,
    };
  });
}

async function main(): Promise<void> {
  const entries = buildSeedEntriesFromFixtures();
  const isDryRun = process.argv.includes('--dry-run');

  if (isDryRun) {
    console.log(`Dry run: prepared ${entries.length} product records for Supabase seeding.`);
    return;
  }

  const url = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('Missing SUPABASE_URL / VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }

  const repo = new SupabaseDataRepository(url, serviceKey);
  for (const entry of entries) {
    await repo.upsertProduct(entry);
  }
  console.log(`Seeded ${entries.length} products into Supabase.`);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('seed.js')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
