/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module 'virtual:truelabel-kb' {
  import type {
    AdditiveEntry,
    FatAliasEntry,
    IngredientEntry,
    SugarAliasEntry,
  } from '@truelabel/schemas';

  export const additives: AdditiveEntry[];
  export const ingredients: IngredientEntry[];
  export const sugarAliases: SugarAliasEntry[];
  export const fatAliases: FatAliasEntry[];
}
