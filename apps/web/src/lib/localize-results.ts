export type UiLocale = 'en' | 'hi';

export function localizeScoringNote(text: string, locale: UiLocale): string {
  if (locale !== 'hi') return text;

  const exactMap: Record<string, string> = {
    'Zero calories and zero added sugars': 'शून्य कैलोरी और शून्य अतिरिक्त शक्कर',
    'Unprocessed (NOVA 1)': 'अप्रोसेस्ड प्राकृतिक भोजन (NOVA 1)',
    'Minimally processed (NOVA 1)': 'न्यूनतम प्रोसेस्ड (NOVA 1)',
    'Ultra-processed food (NOVA 4)': 'अल्ट्रा-प्रोसेस्ड खाद्य (NOVA 4)',
    'Classified as ultra-processed (NOVA 4)': 'अल्ट्रा-प्रोसेस्ड (NOVA 4) के रूप में वर्गीकृत',
  };
  if (exactMap[text]) return exactMap[text]!;

  const prefixRules: Array<[RegExp, string]> = [
    [/^High fiber \((.+)\)$/, 'उच्च फ़ाइबर ($1)'],
    [/^Source of fiber \((.+)\)$/, 'फ़ाइबर का स्रोत ($1)'],
    [/^High protein \((.+)\)$/, 'उच्च प्रोटीन ($1)'],
    [/^High fruit\/vegetable\/legume\/nut content \((.+)\)$/, 'फल/सब्ज़ी/दाल/मेवे की उच्च मात्रा ($1)'],
    [/^Low sugar \((.+)\)$/, 'कम शक्कर ($1)'],
    [/^Low saturated fat \((.+)\)$/, 'कम संतृप्त वसा ($1)'],
    [/^Low salt \((.+)\)$/, 'कम नमक ($1)'],
    [/^High sugar \((.+)\)$/, 'अधिक शक्कर ($1)'],
    [/^High saturated fat \((.+)\)$/, 'अधिक संतृप्त वसा ($1)'],
    [/^High total fat \((.+)\)$/, 'अधिक कुल वसा ($1)'],
    [/^High salt \((.+)\)$/, 'अधिक नमक ($1)'],
    [/^Contains trans fat \((.+)\)$/, 'ट्रांस फ़ैट मौजूद ($1)'],
    [/^High energy density \((.+)\)$/, 'उच्च कैलोरी घनत्व ($1)'],
    [/^Triggered by: (.+)$/, 'मुख्य कारण: $1'],
  ];

  for (const [pattern, replacement] of prefixRules) {
    if (pattern.test(text)) {
      return text.replace(pattern, replacement);
    }
  }
  return text;
}

export function localizeIngredientWarningBanner(warning: string, locale: UiLocale): string {
  if (locale !== 'hi') return warning;
  return warning
    .replace(/^Multiple sugar sources present/i, 'एक से अधिक शक्कर स्रोत मौजूद')
    .replace(/^Hidden\/free sugar detected/i, 'छिपी / अतिरिक्त शक्कर मिली')
    .replace(/^Contains palm oil/i, 'पाम ऑयल (संतृप्त वसा) मौजूद')
    .replace(
      /^Unspecified vegetable oil \(may include palm oil\)/i,
      'अस्पष्ट वनस्पति तेल (संभवतः पाम ऑयल)',
    )
    .replace(
      /^Hydrogenated \/ vanaspati fat \(trans-fat risk\)/i,
      'हाइड्रोजनेटेड / वनस्पति घी (ट्रांस-फ़ैट जोखिम)',
    );
}

export function localizeAlternativeReason(reason: string, locale: UiLocale): string {
  if (locale !== 'hi') return reason;
  return reason
    .replace(/higher/g, 'अधिक')
    .replace(/less sugar\/100 g/g, 'कम शक्कर/100 g')
    .replace(/less salt\/100 g/g, 'कम नमक/100 g')
    .replace(/Grade ([A-E])/g, 'ग्रेड $1');
}

export function localizeClaimVerdict(verdict: string, locale: UiLocale): string {
  if (locale !== 'hi') return verdict.replace(/_/g, ' ');
  const map: Record<string, string> = {
    misleading: 'भ्रामक दावा',
    contradicted: 'पैकेट डेटा से असंगत',
    unsubstantiated: 'अप्रमाणित दावा',
    exaggerated: 'अतिशयोक्तिपूर्ण',
    caution: 'सावधानी',
  };
  return map[verdict] ?? verdict.replace(/_/g, ' ');
}
