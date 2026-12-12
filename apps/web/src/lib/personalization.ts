import type { IngredientAnalysisResult, ParsedIngredient } from '@truelabel/ingredients';
import type { ProductApiResponse } from '@truelabel/schemas';
import type { HealthConditionKey, UserHealthProfile } from './profile-store.js';

export type WarningCondition = HealthConditionKey | 'allergies';

export interface PersonalizedWarning {
  id: string;
  condition: WarningCondition;
  severity: 'high' | 'caution' | 'info';
  title: string;
  detail: string;
  evidence: string;
  disclaimer?: string;
}

const KIDNEY_PHOSPHATE_POTASSIUM_INS = new Set([
  '202',
  '338',
  '339',
  '340',
  '341',
  '343',
  '450',
  '451',
  '452',
  '508',
  '622',
  '950',
]);

const SOUTHAMPTON_COLOUR_INS = new Set(['102', '104', '110', '122', '124', '129']);

const GLUTEN_REGEX =
  /\b(wheat|maida|atta|suji|sooji|semolina|dalia|barley|malt|rye|triticale|gluten)\b/i;

const CAFFEINE_REGEX = /\b(caffeine|coffee|espresso|guarana|yerba mate|cola nut|taurine)\b/i;

const CHOKING_REGEX =
  /\b(whole nuts?|peanuts?|almonds?|cashews?|popcorn|hard candy|gummy|chewing gum)\b/i;

function flattenIngredients(nodes: ParsedIngredient[]): ParsedIngredient[] {
  const out: ParsedIngredient[] = [];
  for (const node of nodes) {
    out.push(node);
    if (node.subIngredients.length > 0) {
      out.push(...flattenIngredients(node.subIngredients));
    }
  }
  return out;
}

function getAllIngredientText(
  data: ProductApiResponse,
  analysis: IngredientAnalysisResult | null,
): string {
  const chunks: string[] = [];
  if (data.product.ingredientsText) chunks.push(data.product.ingredientsText);
  if (analysis) {
    for (const ing of flattenIngredients(analysis.ingredients)) {
      chunks.push(ing.raw);
      if (ing.canonicalName) chunks.push(ing.canonicalName);
    }
  }
  return chunks.join(' ').toLowerCase();
}

/**
 * Evaluates deterministic "For you" profile warnings. Never modifies `data.score`.
 */
export function evaluatePersonalizedWarnings(
  data: ProductApiResponse,
  profile: UserHealthProfile,
  analysis: IngredientAnalysisResult | null = null,
  locale: 'en' | 'hi' = 'en',
): PersonalizedWarning[] {
  const hi = locale === 'hi';
  const warnings: PersonalizedWarning[] = [];
  const nutrition = data.product.nutritionPer100g;
  const tl = data.score.trafficLights;
  const fullText = getAllIngredientText(data, analysis);
  const additives = data.ingredientSummary.matchedAdditives;
  const flatIngredients = analysis ? flattenIngredients(analysis.ingredients) : [];

  // 1. Allergies (prominent banner first)
  if (profile.allergies.length > 0) {
    const productAllergenText = [
      ...data.product.allergens,
      ...(analysis?.mayContainAllergens ?? []),
    ]
      .join(' ')
      .toLowerCase();

    const matched: string[] = [];
    for (const allergy of profile.allergies) {
      const token = allergy.trim().toLowerCase();
      if (!token) continue;
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escaped}s?\\b`, 'i');
      if (regex.test(productAllergenText) || regex.test(fullText)) {
        matched.push(allergy);
      }
    }

    if (matched.length > 0) {
      const joined = matched.join(', ');
      warnings.push({
        id: 'allergies-match',
        condition: 'allergies',
        severity: 'high',
        title: hi
          ? `एलर्जी चेतावनी: इसमें ${joined} मौजूद या संभावित है`
          : `Allergen alert: contains or may contain ${joined}`,
        detail: hi
          ? 'यह आपकी सहेजी एलर्जी सूची से उत्पाद एलर्जी टैग, सामग्री या “may contain” कथन में मिला है। खाने से पहले पैकेट अवश्य जांचें।'
          : 'Matched against your saved allergens in product allergen tags, ingredients, or "may contain" statements. Verify the physical wrapper before eating.',
        evidence:
          [...data.product.allergens, ...(analysis?.mayContainAllergens ?? [])]
            .filter(Boolean)
            .slice(0, 5)
            .join(', ') || (hi ? `मिला शब्द: ${joined}` : `Matched text: ${joined}`),
      });
    }
  }

  // 2. Diabetes / pre-diabetes
  if (profile.conditions.diabetes) {
    const sugarLevel = tl.sugars.level;
    const sugarCount =
      analysis?.sugarReport.distinctCount ?? data.ingredientSummary.sugarWarnings.length;
    const hasSweeteners = additives.some((a) => a.category === 'sweetener');
    const hasRefinedFlour =
      /\b(maida|refined wheat flour|maltodextrin|dextrose|glucose syrup)\b/i.test(fullText);

    if (sugarLevel === 'red' || sugarLevel === 'yellow' || sugarCount > 0) {
      warnings.push({
        id: 'diabetes-sugars',
        condition: 'diabetes',
        severity: sugarLevel === 'red' ? 'high' : 'caution',
        title: hi
          ? `शक्कर व ग्लाइसेमिक सावधानी (${tl.sugars.value.toFixed(1)} ग्रा शक्कर/100g)`
          : `Sugars & glycemic watch (${tl.sugars.value.toFixed(1)} g sugars/100g)`,
        detail: hi
          ? 'इस उत्पाद में उल्लेखनीय शक्कर या तेज़ी से पचने वाले मीठे/स्टार्च घटक हैं जो ब्लड शुगर बढ़ा सकते हैं।'
          : 'This product contains notable sugars or fast-digesting sugar/starch ingredients that can raise blood glucose quickly.',
        evidence:
          data.ingredientSummary.sugarWarnings.join(' · ') ||
          (hi
            ? `शक्कर ट्रैफ़िक लाइट: ${tl.sugars.value.toFixed(1)} g/100g`
            : `Traffic light: ${tl.sugars.level.toUpperCase()} (${tl.sugars.value.toFixed(1)} g/100g)`),
      });
    } else if (hasRefinedFlour) {
      warnings.push({
        id: 'diabetes-refined-carbs',
        condition: 'diabetes',
        severity: 'caution',
        title: hi
          ? 'रिफ़ाइंड कार्बोहाइड्रेट / मैदा मौजूद'
          : 'Refined carbohydrate / high-glycemic ingredients present',
        detail: hi
          ? 'कुल शक्कर कम दिखने के बावजूद इसमें मैदा, माल्टोडेक्सट्रिन या तेज़ी से पचने वाले स्टार्च मौजूद हैं।'
          : 'Contains refined flour (maida) or rapidly absorbed starch derivatives despite modest total sugars.',
        evidence: hi
          ? 'सामग्री सूची में मैदा / माल्टोडेक्सट्रिन / सिरप मिला।'
          : 'Detected maida / maltodextrin / syrup in ingredient list.',
      });
    }

    if (hasSweeteners) {
      const sweetenerNames = additives
        .filter((a) => a.category === 'sweetener')
        .map((a) => `${a.name} (INS ${a.ins})`)
        .join(', ');
      warnings.push({
        id: 'diabetes-sweeteners',
        condition: 'diabetes',
        severity: 'info',
        title: hi ? 'गैर-शक्कर स्वीटनर टिप्पणी' : 'Non-nutritive sweetener note',
        detail: hi
          ? 'इसमें चीनी के बजाय स्वीटनर का उपयोग हुआ है; कुल कार्बोहाइड्रेट मात्रा अलग से जांचें।'
          : 'Uses non-sugar sweeteners instead of sucrose; check overall carbohydrate load separately.',
        evidence: sweetenerNames,
      });
    }
  }

  // 3. Hypertension
  if (profile.conditions.hypertension) {
    const saltLevel = tl.salt.level;
    const sodiumMg = nutrition?.sodiumMg;
    const sodiumAdditives = additives.filter((a) =>
      /\b(sodium|glutamate|monosodium|benzoate|nitrite)\b/i.test(a.name),
    );

    if (saltLevel === 'red' || saltLevel === 'yellow' || sodiumAdditives.length > 0) {
      warnings.push({
        id: 'hypertension-sodium',
        condition: 'hypertension',
        severity: saltLevel === 'red' ? 'high' : 'caution',
        title: hi
          ? `सोडियम सावधानी (${tl.salt.value.toFixed(2)} ग्रा नमक/100g)`
          : `Sodium watch (${tl.salt.value.toFixed(2)} g salt/100g)`,
        detail: hi
          ? 'मध्यम या उच्च नमक रक्तचाप बढ़ा सकता है (FSSAI दैनिक सीमा: 2,000 मिग्रा सोडियम)।'
          : 'High or moderate sodium adds significantly to daily blood-pressure sodium budgets (FSSAI 2,000 mg/day benchmark).',
        evidence:
          [
            typeof sodiumMg === 'number'
              ? hi
                ? `${Math.round(sodiumMg)} मिग्रा सोडियम/100g`
                : `${Math.round(sodiumMg)} mg sodium/100g`
              : null,
            typeof tl.salt.pctDaily === 'number'
              ? hi
                ? `दैनिक सीमा का ${tl.salt.pctDaily}% प्रति सर्विंग`
                : `${tl.salt.pctDaily}% daily limit per serving`
              : null,
            sodiumAdditives.length > 0
              ? `${hi ? 'सोडियम योजक' : 'Sodium additives'}: ${sodiumAdditives.map((a) => a.name).join(', ')}`
              : null,
          ]
            .filter(Boolean)
            .join(' · ') || `${hi ? 'नमक स्तर' : 'Salt traffic light'}: ${saltLevel}`,
      });
    }
  }

  // 4. High cholesterol
  if (profile.conditions.highCholesterol) {
    const satLevel = tl.saturatedFat.level;
    const hasTransRisk = analysis?.fatReport.hasTransFatRisk || (nutrition?.transFatG ?? 0) > 0;
    const hasPalmOrUnspecified =
      analysis?.fatReport.hasPalmOil ||
      analysis?.fatReport.hasUnspecifiedVegetableOil ||
      data.ingredientSummary.fatWarnings.length > 0;

    if (satLevel === 'red' || satLevel === 'yellow' || hasTransRisk || hasPalmOrUnspecified) {
      warnings.push({
        id: 'cholesterol-fats',
        condition: 'highCholesterol',
        severity: satLevel === 'red' || hasTransRisk ? 'high' : 'caution',
        title: hi
          ? `संतृप्त / ट्रांस-फ़ैट सावधानी (${tl.saturatedFat.value.toFixed(1)} ग्रा/100g)`
          : `Saturated / trans-fat watch (${tl.saturatedFat.value.toFixed(1)} g sat fat/100g)`,
        detail: hi
          ? 'संतृप्त वसा, पाम ऑयल, वनस्पति और ट्रांस फ़ैट LDL कोलेस्ट्रॉल बढ़ाते हैं।'
          : 'Saturated fat, palm oil, hydrogenated fat (vanaspati), and trans fats elevate LDL cholesterol.',
        evidence:
          [
            data.ingredientSummary.fatWarnings.join(' · '),
            typeof nutrition?.transFatG === 'number' && nutrition.transFatG > 0
              ? `${hi ? 'ट्रांस फ़ैट' : 'Trans fat'}: ${nutrition.transFatG} g/100g`
              : null,
          ]
            .filter(Boolean)
            .join(' · ') ||
          (hi
            ? `संतृप्त वसा स्तर: ${satLevel.toUpperCase()}`
            : `Saturated fat light: ${satLevel.toUpperCase()}`),
      });
    }
  }

  // 5. Kidney disease
  if (profile.conditions.kidneyDisease) {
    const kidneyAdditives = additives.filter(
      (a) =>
        KIDNEY_PHOSPHATE_POTASSIUM_INS.has(a.ins) ||
        /\b(potassium|phosphate|phosphoric)\b/i.test(a.name),
    );
    const highSodium = tl.salt.level === 'red';
    if (kidneyAdditives.length > 0 || highSodium) {
      warnings.push({
        id: 'kidney-additives',
        condition: 'kidneyDisease',
        severity: 'high',
        title: hi
          ? 'फ़ॉस्फ़ेट / पोटैशियम योजक या उच्च नमक चेतावनी'
          : 'Phosphate / potassium additive or high-sodium alert',
        detail: hi
          ? 'अकार्बनिक फ़ॉस्फ़ेट/पोटैशियम एडिटिव्स और उच्च सोडियम किडनी पर दबाव डाल सकते हैं।'
          : 'Inorganic phosphate/potassium additives and high sodium require caution for reduced kidney clearance.',
        evidence: [
          kidneyAdditives.length > 0
            ? `${hi ? 'मिले योजक' : 'Matched additives'}: ${kidneyAdditives.map((a) => `INS ${a.ins} (${a.name})`).join(', ')}`
            : null,
          highSodium ? `${hi ? 'उच्च नमक' : 'High salt'}: ${tl.salt.value.toFixed(2)} g/100g` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        disclaimer: hi
          ? 'फ़ॉस्फ़ेट या पोटैशियम युक्त खाद्य पदार्थ लेने से पहले अपने डॉक्टर / नेफ़्रोलॉजिस्ट से सलाह लें।'
          : 'Clinician / nephrologist guidance recommended before consuming phosphate or potassium additives.',
      });
    } else {
      warnings.push({
        id: 'kidney-baseline',
        condition: 'kidneyDisease',
        severity: 'info',
        title: hi ? 'किडनी प्रोफ़ाइल सक्रिय' : 'Kidney profile active',
        detail: hi
          ? 'कोई स्पष्ट फ़ॉस्फ़ेट/पोटैशियम INS कोड नहीं मिला, हालांकि भारतीय पैकेटों पर पोटैशियम प्रायः छपा नहीं होता।'
          : 'No explicit phosphate/potassium INS additives were matched, though potassium is rarely listed on Indian nutrition panels.',
        evidence: hi
          ? 'ज्ञात फ़ॉस्फ़ेट/पोटैशियम INS कोड और सोडियम की जांच की गई।'
          : 'Checked against known phosphate/potassium INS codes and sodium.',
        disclaimer: hi
          ? 'हमेशा अपने डॉक्टर या रीनल डायटीशियन के निर्देशों का पालन करें।'
          : 'Always follow your clinician or renal dietitian guidance.',
      });
    }
  }

  // 6. Celiac / gluten
  if (profile.conditions.celiac) {
    const allergenGluten = data.product.allergens.some((a) =>
      /\b(gluten|wheat|barley|rye)\b/i.test(a),
    );
    const mayContainGluten = (analysis?.mayContainAllergens ?? []).some((a) =>
      /\b(gluten|wheat|barley|rye)\b/i.test(a),
    );
    const matchedIngs = flatIngredients.filter((ing) => GLUTEN_REGEX.test(ing.raw));

    if (allergenGluten || mayContainGluten || GLUTEN_REGEX.test(fullText)) {
      warnings.push({
        id: 'celiac-gluten',
        condition: 'celiac',
        severity: 'high',
        title: hi ? 'ग्लूटेन / गेहूं स्रोत मिला' : 'Gluten / wheat source detected',
        detail: hi
          ? 'इसमें गेहूं, मैदा, आटा, जौ, माल्ट या ग्लूटेन के संभावित अंश हैं जो सीलिएक में असुरक्षित हैं।'
          : 'Contains wheat, maida, atta, barley, malt, rye, or may-contain gluten traces unsuitable for celiac disease.',
        evidence:
          matchedIngs
            .map((i) => i.raw)
            .slice(0, 4)
            .join(', ') ||
          data.product.allergens.join(', ') ||
          (hi ? 'सामग्री में ग्लूटेन/गेहूं शब्द मिला' : 'Gluten/wheat keyword found in ingredients'),
      });
    }
  }

  // 7. Children
  if (profile.conditions.children) {
    const hyperColours = additives.filter((a) => SOUTHAMPTON_COLOUR_INS.has(a.ins));
    const hasCaffeine =
      CAFFEINE_REGEX.test(fullText) || /\bcola\b/i.test(data.product.category ?? '');
    const highSugar = tl.sugars.level === 'red';
    const chokingCue = CHOKING_REGEX.test(fullText) || CHOKING_REGEX.test(data.product.name ?? '');

    if (hyperColours.length > 0 || hasCaffeine || highSugar) {
      warnings.push({
        id: 'children-watch',
        condition: 'children',
        severity: hyperColours.length > 0 || hasCaffeine ? 'high' : 'caution',
        title: hi ? 'बच्चों के लिए पोषण व योजक चेतावनी' : 'Children nutrition & additive notice',
        detail: hi
          ? 'बच्चों में अतिसक्रियता से जुड़े कृत्रिम रंग (Southampton Six), कैफ़ीन या अत्यधिक शक्कर की जांच।'
          : 'Flags synthetic colours linked to hyperactivity (Southampton Six), caffeine sources, or high free sugars.',
        evidence: [
          hyperColours.length > 0
            ? `${hi ? 'कृत्रिम रंग' : 'Synthetic colours'}: ${hyperColours.map((a) => `INS ${a.ins} (${a.name})`).join(', ')}`
            : null,
          hasCaffeine
            ? hi
              ? 'कैफ़ीन / कोला घटक मौजूद'
              : 'Contains caffeine / cola ingredients'
            : null,
          highSugar
            ? `${hi ? 'अधिक शक्कर' : 'High sugar'} (${tl.sugars.value.toFixed(1)} g/100g)`
            : null,
        ]
          .filter(Boolean)
          .join(' · '),
      });
    }

    if (chokingCue && profile.childAgeBand !== 'teen') {
      warnings.push({
        id: 'children-choking',
        condition: 'children',
        severity: profile.childAgeBand === 'toddler' ? 'caution' : 'info',
        title:
          profile.childAgeBand === 'toddler'
            ? hi
              ? 'छोटे बच्चों (<4 वर्ष) के लिए गले में अटकने की चेतावनी'
              : 'Choking caution for toddlers (<4 yrs)'
            : hi
              ? 'छोटे बच्चों के लिए बनावट टिप्पणी'
              : 'Texture note for young children',
        detail: hi
          ? 'साबुत मेवे, कठोर टॉफ़ी या चबाने योग्य टुकड़े 4 वर्ष से कम उम्र के बच्चों के गले में अटक सकते हैं।'
          : 'Whole nuts, hard candies, or chewy foods may pose a choking hazard for toddlers under 4.',
        evidence: hi
          ? 'नाम या सामग्री में कठोर/साबुत बनावट शब्द मिले।'
          : 'Texture keywords matched in product name or ingredient list.',
      });
    }
  }

  // 8. Pregnancy
  if (profile.conditions.pregnancy) {
    const hasCaffeine = CAFFEINE_REGEX.test(fullText);
    const sensitiveAdditives = additives.filter((a) => a.ins === '954' || a.ins === '250');

    warnings.push({
      id: 'pregnancy-notice',
      condition: 'pregnancy',
      severity: hasCaffeine || sensitiveAdditives.length > 0 ? 'caution' : 'info',
      title:
        hasCaffeine || sensitiveAdditives.length > 0
          ? hi
            ? 'गर्भावस्था सावधानी: कैफ़ीन या संवेदनशील योजक मिला'
            : 'Pregnancy caution: caffeine or sensitive additive matched'
          : hi
            ? 'गर्भावस्था अनुस्मारक'
            : 'Pregnancy reminder',
      detail:
        hasCaffeine || sensitiveAdditives.length > 0
          ? hi
            ? 'कैफ़ीन या ऐसे योजक मिले हैं जिनकी गर्भावस्था में सीमित मात्रा रखनी चाहिए।'
            : 'Detected caffeine-containing ingredients or additives requiring moderation during pregnancy.'
          : hi
            ? 'उपलब्ध पाठ में कोई विशेष उच्च-जोखिम योजक नहीं मिला।'
            : 'No specific high-risk pregnancy trigger additives were matched in available text.',
      evidence:
        [
          hasCaffeine
            ? hi
              ? 'कैफ़ीन / कॉफ़ी घटक मौजूद'
              : 'Caffeine / coffee ingredient present'
            : null,
          sensitiveAdditives.length > 0
            ? sensitiveAdditives.map((a) => `INS ${a.ins} (${a.name})`).join(', ')
            : null,
        ]
          .filter(Boolean)
          .join(' · ') ||
        (hi ? 'पैकेट की पूरी सामग्री सूची जांचें।' : 'Review full ingredient panel on physical label.'),
      disclaimer: hi
        ? 'गर्भावस्था के दौरान आहार उपयुक्तता के लिए अपने डॉक्टर से सलाह लें।'
        : 'Consult your doctor or obstetrician regarding dietary suitability during pregnancy.',
    });
  }

  return warnings;
}
