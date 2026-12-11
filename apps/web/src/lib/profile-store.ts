import type { ChildAgeBand, HealthConditionKeyDto, UserProfilePayload } from '@truelabel/schemas';

export type HealthConditionKey = HealthConditionKeyDto;

export interface UserHealthProfile {
  conditions: Record<HealthConditionKey, boolean>;
  allergies: string[];
  childAgeBand?: ChildAgeBand | null;
  language?: string;
  localOnly?: boolean;
}

export const PROFILE_STORAGE_KEY = 'truelabel:user-profile:v1';

export const PRESET_ALLERGENS = [
  { id: 'peanut', label: 'Peanuts' },
  { id: 'tree nut', label: 'Tree nuts (almond, cashew, walnut)' },
  { id: 'milk', label: 'Milk / Dairy' },
  { id: 'soy', label: 'Soy' },
  { id: 'wheat', label: 'Wheat' },
  { id: 'gluten', label: 'Gluten' },
  { id: 'egg', label: 'Egg' },
  { id: 'sesame', label: 'Sesame' },
  { id: 'mustard', label: 'Mustard' },
  { id: 'sulfite', label: 'Sulfites' },
] as const;

export const CONDITION_METADATA: Array<{
  key: HealthConditionKey;
  label: string;
  description: string;
}> = [
  {
    key: 'diabetes',
    label: 'Diabetes / pre-diabetes',
    description: 'Highlights added sugars, hidden sugar aliases, refined flours, and sweeteners.',
  },
  {
    key: 'hypertension',
    label: 'Hypertension (high BP)',
    description: 'Highlights medium/high salt, sodium content, and sodium-containing additives.',
  },
  {
    key: 'highCholesterol',
    label: 'High cholesterol',
    description: 'Highlights saturated fat, palm oil, vanaspati, and trans-fat risk.',
  },
  {
    key: 'kidneyDisease',
    label: 'Kidney disease',
    description:
      'Flags potassium/phosphate additives and high sodium with clinician guidance reminders.',
  },
  {
    key: 'celiac',
    label: 'Celiac / gluten intolerance',
    description: 'Flags wheat, maida, barley, rye, malt, and may-contain gluten statements.',
  },
  {
    key: 'children',
    label: 'Children',
    description:
      'Flags artificial colours linked to hyperactivity, high sugars, caffeine, and choking cues.',
  },
  {
    key: 'pregnancy',
    label: 'Pregnancy',
    description: 'Flags caffeine cues and sensitive additives with medical-advice reminder.',
  },
];

export function createEmptyProfile(): UserHealthProfile {
  return {
    conditions: {
      diabetes: false,
      hypertension: false,
      highCholesterol: false,
      kidneyDisease: false,
      celiac: false,
      children: false,
      pregnancy: false,
    },
    allergies: [],
    childAgeBand: null,
    language: 'en',
    localOnly: false,
  };
}

export function profileToPayload(profile: UserHealthProfile): UserProfilePayload {
  const activeConditions = (Object.keys(profile.conditions) as HealthConditionKey[]).filter((key) =>
    Boolean(profile.conditions[key]),
  );
  return {
    conditions: activeConditions,
    allergies: profile.allergies,
    childAgeBand: activeConditions.includes('children') ? (profile.childAgeBand ?? null) : null,
    language: profile.language ?? 'en',
    localOnly: Boolean(profile.localOnly),
  };
}

export function payloadToProfile(payload: UserProfilePayload): UserHealthProfile {
  const next = createEmptyProfile();
  for (const key of payload.conditions) {
    next.conditions[key] = true;
  }
  next.allergies = Array.from(
    new Set(payload.allergies.map((a) => a.trim().toLowerCase()).filter(Boolean)),
  );
  next.childAgeBand = payload.childAgeBand ?? null;
  next.language = payload.language ?? 'en';
  next.localOnly = Boolean(payload.localOnly);
  return next;
}

function getDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadUserProfile(storage: Storage | null = getDefaultStorage()): UserHealthProfile {
  const base = createEmptyProfile();
  if (!storage) return base;
  try {
    const raw = storage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<UserHealthProfile>;
    const conditions = { ...base.conditions };
    for (const key of Object.keys(base.conditions) as HealthConditionKey[]) {
      if (parsed.conditions && typeof parsed.conditions[key] === 'boolean') {
        conditions[key] = parsed.conditions[key];
      }
    }
    const allergies = Array.isArray(parsed.allergies)
      ? Array.from(
          new Set(
            parsed.allergies
              .filter((item): item is string => typeof item === 'string')
              .map((s) => s.trim().toLowerCase())
              .filter(Boolean),
          ),
        )
      : [];
    const childAgeBand =
      parsed.childAgeBand === 'toddler' ||
      parsed.childAgeBand === 'child' ||
      parsed.childAgeBand === 'teen'
        ? parsed.childAgeBand
        : null;
    const language =
      typeof parsed.language === 'string' && parsed.language ? parsed.language : 'en';
    const localOnly = Boolean(parsed.localOnly);
    return { conditions, allergies, childAgeBand, language, localOnly };
  } catch {
    return base;
  }
}

export function saveUserProfile(
  profile: UserHealthProfile,
  storage: Storage | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export function clearUserProfile(storage: Storage | null = getDefaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(PROFILE_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors cleanly.
  }
}

export function countActiveProfileRules(profile: UserHealthProfile): number {
  const conditionCount = Object.values(profile.conditions).filter(Boolean).length;
  return conditionCount + (profile.allergies.length > 0 ? 1 : 0);
}
