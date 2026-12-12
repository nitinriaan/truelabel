import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  Flag,
  GitCompare,
  HeartPulse,
  ShieldAlert,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import type { IngredientAnalysisResult, ParsedIngredient } from '@truelabel/ingredients';
import type { AlternativesResponse } from '@truelabel/schemas';
import {
  IngredientDetailSheet,
  type SelectedSheetItem,
} from '../components/IngredientDetailSheet.js';
import { ReportErrorModal } from '../components/ReportErrorModal.js';
import {
  DataQualityBadge,
  NutriGradeBadge,
  StarRatingDisplay,
  TrafficLightGrid,
} from '../components/ScoreBadges.js';
import { fetchAlternatives } from '../lib/api-client.js';
import { isSupabaseAuthConfigured } from '../lib/auth-client.js';
import { analyzeIngredientsInBrowser } from '../lib/kb-browser.js';
import {
  localizeAlternativeReason,
  localizeClaimVerdict,
  localizeIngredientWarningBanner,
  localizeScoringNote,
} from '../lib/localize-results.js';
import { fetchProductWithOfflineFallback, type ProductFetchOutcome } from '../lib/offline-cache.js';
import { evaluatePersonalizedWarnings } from '../lib/personalization.js';
import { countActiveProfileRules, loadUserProfile } from '../lib/profile-store.js';

function IngredientChip({
  ingredient,
  locale,
  onSelect,
}: {
  ingredient: ParsedIngredient;
  locale: 'en' | 'hi';
  onSelect: (item: SelectedSheetItem) => void;
}) {
  const { t } = useTranslation();
  const additive = ingredient.matchedAdditive;
  const kbIngredient = ingredient.matchedIngredient;
  const hasDetails = Boolean(additive || kbIngredient);
  const localizedIngName =
    locale === 'hi'
      ? (kbIngredient?.translations?.hi?.canonical_name ?? kbIngredient?.canonical_name)
      : kbIngredient?.canonical_name;
  const localizedAddName =
    locale === 'hi' ? (additive?.translations?.hi?.name ?? additive?.name) : additive?.name;

  const handleOpen = () => {
    if (additive) {
      onSelect({ kind: 'additive', entry: additive, matchedToken: ingredient.raw });
    } else if (kbIngredient) {
      onSelect({ kind: 'ingredient', entry: kbIngredient, parsed: ingredient });
    } else {
      onSelect({ kind: 'parsed', parsed: ingredient });
    }
  };

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={handleOpen}
        className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-left text-xs transition hover:border-teal-400 ${
          additive?.concern_level === 'high'
            ? 'border-red-300 bg-red-50/70 text-red-950'
            : additive?.concern_level === 'moderate'
              ? 'border-amber-200 bg-amber-50/60 text-amber-950'
              : hasDetails
                ? 'border-slate-200 bg-slate-50 text-slate-900'
                : 'border-slate-200 bg-white text-slate-700'
        }`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[11px] font-bold text-slate-500">
              #{ingredient.rank}
            </span>
            <span className="font-semibold">
              {additive
                ? `${localizedAddName} (INS ${additive.ins})`
                : kbIngredient
                  ? `${localizedIngName}`
                  : ingredient.raw}
            </span>
            {typeof ingredient.percentage === 'number' && (
              <span className="rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                {ingredient.percentage}%
              </span>
            )}
          </div>
          {kbIngredient &&
            ingredient.raw.toLowerCase() !== kbIngredient.canonical_name.toLowerCase() && (
              <p className="mt-0.5 truncate text-[11px] text-slate-500">
                {t('product.onPack', { raw: ingredient.raw })}
              </p>
            )}
        </div>

        <span className="shrink-0 text-[11px] font-semibold text-teal-800">
          {additive
            ? t(`sheet.concern.${additive.concern_level}`)
            : kbIngredient
              ? t('common.details')
              : t('common.info')}{' '}
          →
        </span>
      </button>

      {ingredient.subIngredients.length > 0 && (
        <div className="ml-4 space-y-1 border-l-2 border-slate-200 pl-3">
          {ingredient.subIngredients.map((sub) => (
            <IngredientChip
              key={`${sub.rank}-${sub.raw}`}
              ingredient={sub}
              locale={locale}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function ProductPage() {
  const { t, i18n } = useTranslation();
  const localeKey = i18n.language.startsWith('hi') ? 'hi' : 'en';
  const { barcode = '' } = useParams();
  const [outcome, setOutcome] = useState<ProductFetchOutcome | null>(null);
  const [ingredientAnalysis, setIngredientAnalysis] = useState<IngredientAnalysisResult | null>(
    null,
  );
  const [alternatives, setAlternatives] = useState<AlternativesResponse | null>(null);
  const [alternativesLoading, setAlternativesLoading] = useState(false);
  const [selectedItem, setSelectedItem] = useState<SelectedSheetItem | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [showRawText, setShowRawText] = useState(false);
  const [showPassedClaims, setShowPassedClaims] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const profile = useMemo(() => loadUserProfile(), []);
  const activeProfileRules = useMemo(() => countActiveProfileRules(profile), [profile]);

  useEffect(() => {
    let active = true;
    setOutcome(null);
    setIngredientAnalysis(null);
    setAlternatives(null);

    void fetchProductWithOfflineFallback(barcode).then(async (result) => {
      if (!active) return;
      setOutcome(result);

      if (result.status === 'ok') {
        if (isSupabaseAuthConfigured()) {
          void import('../lib/account-sync.js').then(({ recordCloudScan }) =>
            recordCloudScan(result.data),
          );
        }
        setAlternatives(null);
        // Kick off off-thread Web Worker KB analysis in parallel with alternatives lookup.
        const kbPromise = analyzeIngredientsInBrowser(result.data.product.ingredientsText).catch(
          () => null,
        );
        const [alts, parsedResult] = await Promise.all([
          fetchAlternatives(result.data.product.barcode),
          kbPromise,
        ]);
        if (!active) return;
        setAlternatives(alts);
        setAlternativesLoading(false);
        setIngredientAnalysis(parsedResult);
      }
    });

    return () => {
      active = false;
    };
  }, [barcode, reloadKey]);

  const personalizedWarnings = useMemo(() => {
    if (outcome?.status !== 'ok') return [];
    return evaluatePersonalizedWarnings(outcome.data, profile, ingredientAnalysis, localeKey);
  }, [ingredientAnalysis, localeKey, outcome, profile]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 py-1 text-sm font-semibold text-teal-800 hover:bg-teal-50"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('common.backToScan')}
        </Link>
        <div className="flex items-center gap-2">
          {outcome?.status === 'ok' && (
            <Link
              to={`/compare?left=${encodeURIComponent(outcome.data.product.barcode)}`}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-teal-300 hover:bg-teal-50"
            >
              <GitCompare className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              {t('product.compareButton')}
            </Link>
          )}
          <span className="font-mono text-xs text-slate-500">{barcode}</span>
        </div>
      </div>

      {!outcome && (
        <div
          aria-busy="true"
          aria-label={t('product.loadingAria')}
          className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <div className="h-6 w-2/3 rounded-lg bg-slate-200" />
          <div className="h-4 w-1/3 rounded-lg bg-slate-100" />
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="h-20 rounded-2xl bg-slate-100" />
            <div className="h-20 rounded-2xl bg-slate-100" />
          </div>
        </div>
      )}

      {outcome?.status === 'invalid_barcode' && (
        <div
          role="alert"
          className="space-y-3 rounded-3xl border border-red-200 bg-red-50 p-5 text-red-950"
        >
          <p className="font-semibold">Invalid barcode format</p>
          <p className="text-sm">
            “{outcome.barcode}” is not an 8 to 14 digit EAN/UPC retail food barcode.
          </p>
          <Link
            to="/"
            className="inline-flex min-h-10 items-center rounded-xl bg-red-700 px-4 text-sm font-semibold text-white"
          >
            Back to scanner
          </Link>
        </div>
      )}

      {outcome?.status === 'not_found' && (
        <div
          role="status"
          className="space-y-3 rounded-3xl border border-amber-200 bg-amber-50 p-5 text-amber-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <h1 className="text-base font-bold">{t('product.notFoundTitle')}</h1>
              <p className="mt-1 text-sm text-amber-900">
                {t('product.notFoundBody', { barcode: outcome.barcode })}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/scan-label?barcode=${encodeURIComponent(outcome.barcode)}`}
              className="inline-flex min-h-11 items-center rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800"
            >
              {t('product.photographLabelCta')}
            </Link>
            <Link
              to="/"
              className="inline-flex min-h-11 items-center rounded-xl border border-amber-300 bg-white px-4 text-sm font-semibold text-amber-950"
            >
              {t('common.backToScan')}
            </Link>
          </div>
        </div>
      )}

      {outcome?.status === 'offline_miss' && (
        <div
          role="alert"
          className="space-y-3 rounded-3xl border border-slate-300 bg-slate-100 p-5 text-slate-900"
        >
          <div className="flex items-start gap-2.5">
            <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-slate-700" aria-hidden="true" />
            <div>
              <h1 className="text-base font-bold">You are offline</h1>
              <p className="mt-1 text-sm text-slate-700">
                Barcode {outcome.barcode} is not saved in your offline cache yet. Reconnect to fetch
                and score it.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="inline-flex min-h-10 items-center rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white"
          >
            Retry Lookup
          </button>
        </div>
      )}

      {outcome?.status === 'error' && (
        <div
          role="alert"
          className="space-y-3 rounded-3xl border border-red-200 bg-red-50 p-5 text-red-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
            <div>
              <h1 className="text-base font-bold">Could not load product</h1>
              <p className="mt-1 text-sm">{outcome.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="inline-flex min-h-10 items-center rounded-xl bg-red-700 px-4 text-sm font-semibold text-white"
          >
            Try Again
          </button>
        </div>
      )}

      {outcome?.status === 'ok' && (
        <>
          {outcome.fromOfflineCache && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-950"
            >
              <WifiOff className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>{t('product.offlineServedBanner')}</span>
            </div>
          )}

          {/* Hero verdict (above the fold) */}
          <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
                  {outcome.data.product.brand ?? 'Packaged Food'}
                  {outcome.data.product.category ? ` · ${outcome.data.product.category}` : ''}
                </p>
                <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-slate-900">
                  {outcome.data.product.name ?? `Product ${outcome.data.product.barcode}`}
                </h1>
              </div>
              <DataQualityBadge quality={outcome.data.score.dataQuality} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-50 p-4">
              <div>
                <StarRatingDisplay value={outcome.data.score.stars.adjusted} />
                {outcome.data.score.stars.base !== outcome.data.score.stars.adjusted && (
                  <p className="mt-1 text-xs text-slate-600">
                    Base nutrition score: {outcome.data.score.stars.base}★ (adjusted for processing
                    / additives)
                  </p>
                )}
              </div>
              <NutriGradeBadge
                grade={outcome.data.score.nutriScore.grade}
                points={outcome.data.score.nutriScore.points}
              />
              <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
                <p className="font-bold text-slate-900">
                  NOVA Group {outcome.data.score.nova.group}
                </p>
                <p className="text-slate-600 capitalize">
                  Source: {outcome.data.score.nova.source}
                </p>
              </div>
            </div>

            <TrafficLightGrid trafficLights={outcome.data.score.trafficLights} />
          </section>

          {/* Distinct "For you" personalized warnings section (never mutates general score) */}
          <section
            aria-label="For you health warnings"
            className="space-y-3 rounded-3xl border border-indigo-200 bg-indigo-50/50 p-5 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-indigo-950">
                  <HeartPulse className="h-5 w-5 text-indigo-700" aria-hidden="true" />
                  {t('product.forYouTitle')}
                </h2>
                <p className="text-xs text-indigo-900/80">{t('product.forYouSubtitle')}</p>
              </div>
              <Link
                to="/profile"
                className="inline-flex min-h-9 items-center rounded-xl border border-indigo-300 bg-white px-3 text-xs font-semibold text-indigo-900 hover:bg-indigo-100"
              >
                {activeProfileRules > 0
                  ? t('product.editProfile', { count: activeProfileRules })
                  : t('product.setupProfile')}
              </Link>
            </div>

            {activeProfileRules === 0 ? (
              <p className="rounded-2xl bg-white/80 p-3 text-xs text-slate-700">
                {t('product.noProfileHint')}
              </p>
            ) : personalizedWarnings.length === 0 ? (
              <p className="rounded-2xl border border-emerald-200 bg-white p-3 text-xs font-medium text-emerald-950">
                {t('product.noProfileConflicts')}
              </p>
            ) : (
              <div className="space-y-2.5">
                {personalizedWarnings.map((w) => (
                  <article
                    key={w.id}
                    className={`rounded-2xl border p-3.5 text-sm ${
                      w.severity === 'high'
                        ? 'border-red-300 bg-red-50 text-red-950'
                        : w.severity === 'caution'
                          ? 'border-amber-300 bg-amber-50 text-amber-950'
                          : 'border-indigo-200 bg-white text-slate-900'
                    }`}
                  >
                    <p className="font-bold">{w.title}</p>
                    <p className="mt-1 text-xs leading-relaxed">{w.detail}</p>
                    <p className="mt-1.5 text-[11px] font-medium opacity-85">
                      Evidence: {w.evidence}
                    </p>
                    {w.disclaimer && (
                      <p className="mt-1.5 rounded-lg bg-white/70 px-2.5 py-1 text-[11px] font-semibold">
                        {w.disclaimer}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Why this score */}
          <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">{t('product.whyScoreTitle')}</h2>
              <Link
                to="/how-we-score"
                className="text-xs font-semibold text-teal-800 hover:underline"
              >
                Method v{outcome.data.score.methodVersion} →
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 p-3 text-center text-xs">
              <div>
                <p className="text-slate-500">Negative (N)</p>
                <p className="text-base font-bold text-red-700">
                  +{outcome.data.score.nutriScore.negative}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Positive (P)</p>
                <p className="text-base font-bold text-emerald-700">
                  −{outcome.data.score.nutriScore.positive}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Net Nutri-Score</p>
                <p className="text-base font-extrabold text-slate-900">
                  {outcome.data.score.nutriScore.points} ({outcome.data.score.nutriScore.grade})
                </p>
              </div>
            </div>

            {(outcome.data.score.pros.length > 0 ||
              outcome.data.score.cons.length > 0 ||
              outcome.data.score.stars.adjustments.length > 0) && (
              <div className="grid gap-3 sm:grid-cols-2">
                {outcome.data.score.pros.length > 0 && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-emerald-900">
                      {t('product.positives')}
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-sm text-emerald-950">
                      {outcome.data.score.pros.map((pro) => (
                        <li key={pro} className="flex items-start gap-1.5">
                          <Check
                            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                            aria-hidden="true"
                          />
                          <span>{localizeScoringNote(pro, localeKey)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(outcome.data.score.cons.length > 0 ||
                  outcome.data.score.stars.adjustments.length > 0) && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-amber-900">
                      {t('product.concerns')}
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-sm text-amber-950">
                      {outcome.data.score.cons.map((con) => (
                        <li key={con}>• {localizeScoringNote(con, localeKey)}</li>
                      ))}
                      {outcome.data.score.stars.adjustments.map((adj) => (
                        <li key={`${adj.label}-${adj.reason}`} className="text-xs">
                          •{' '}
                          <span className="font-semibold">
                            {localizeScoringNote(adj.label, localeKey)}
                          </span>{' '}
                          ({adj.delta}★): {localizeScoringNote(adj.reason, localeKey)}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Misleading claims */}
          {(outcome.data.claims.flags.length > 0 ||
            outcome.data.claims.passedChecks.length > 0) && (
            <section className="space-y-3 rounded-3xl border border-red-200 bg-white p-5 shadow-xs">
              <h2 className="text-base font-bold text-slate-900">{t('product.claimsTitle')}</h2>
              {outcome.data.claims.flags.length > 0 && (
                <div className="space-y-2.5">
                  {outcome.data.claims.flags.map((flag) => (
                    <article
                      key={`${flag.ruleId}-${flag.matchedClaim}`}
                      className="rounded-2xl border border-red-200 bg-red-50/70 p-3.5 text-sm text-red-950"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold">
                          “{flag.matchedClaim}” — {flag.ruleName}
                        </p>
                        <span className="rounded-full bg-red-700 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                          {localizeClaimVerdict(flag.verdict, localeKey)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed">{flag.message}</p>
                      <ul className="mt-2 list-disc pl-4 text-xs text-red-900">
                        {flag.evidence.map((ev) => (
                          <li key={ev}>{ev}</li>
                        ))}
                      </ul>
                      <p className="mt-1.5 text-[11px] font-medium text-red-800">
                        {flag.regulation}
                      </p>
                    </article>
                  ))}
                </div>
              )}

              {outcome.data.claims.passedChecks.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowPassedClaims((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:underline"
                  >
                    {showPassedClaims ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {outcome.data.claims.passedChecks.length} claim check(s) passed
                  </button>
                  {showPassedClaims && (
                    <ul className="mt-2 space-y-1.5 text-xs text-emerald-950">
                      {outcome.data.claims.passedChecks.map((chk) => (
                        <li
                          key={`${chk.ruleId}-${chk.matchedClaim}`}
                          className="rounded-xl bg-emerald-50 p-2.5"
                        >
                          <span className="font-semibold">“{chk.matchedClaim}”:</span> {chk.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Interactive ingredients list + Tap for Ingredient Detail Sheet */}
          <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {t('product.ingredientsTitle', {
                    count:
                      ingredientAnalysis?.ingredients.length ??
                      outcome.data.ingredientSummary.totalIngredients,
                  })}
                </h2>
                <p className="text-xs text-slate-500">{t('product.ingredientsOrderHint')}</p>
              </div>
              {outcome.data.product.ingredientsText && (
                <button
                  type="button"
                  onClick={() => setShowRawText((v) => !v)}
                  className="text-xs font-semibold text-teal-800 hover:underline"
                >
                  {showRawText ? t('product.hideRawText') : t('product.viewRawText')}
                </button>
              )}
            </div>

            {(outcome.data.ingredientSummary.sugarWarnings.length > 0 ||
              outcome.data.ingredientSummary.fatWarnings.length > 0) && (
              <div className="space-y-1.5 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                {outcome.data.ingredientSummary.sugarWarnings.map((w) => (
                  <p key={w} className="font-medium">
                    • {localizeIngredientWarningBanner(w, localeKey)}
                  </p>
                ))}
                {outcome.data.ingredientSummary.fatWarnings.map((w) => (
                  <p key={w} className="font-medium">
                    • {localizeIngredientWarningBanner(w, localeKey)}
                  </p>
                ))}
              </div>
            )}

            {showRawText && outcome.data.product.ingredientsText && (
              <p className="rounded-2xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                {outcome.data.product.ingredientsText}
              </p>
            )}

            {ingredientAnalysis && ingredientAnalysis.ingredients.length > 0 ? (
              <div className="space-y-2">
                {ingredientAnalysis.ingredients.map((ing) => (
                  <IngredientChip
                    key={`${ing.rank}-${ing.raw}`}
                    ingredient={ing}
                    locale={localeKey}
                    onSelect={setSelectedItem}
                  />
                ))}
              </div>
            ) : outcome.data.product.ingredientsText ? (
              <p className="rounded-2xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                {outcome.data.product.ingredientsText}
              </p>
            ) : (
              <p className="text-xs text-slate-500">
                Ingredient list missing in database for this barcode.
              </p>
            )}
          </section>

          {/* Healthier alternatives */}
          <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-teal-700" aria-hidden="true" />
              {t('product.alternativesTitle')}
            </h2>

            {alternativesLoading ? (
              <div className="space-y-2">
                <div className="h-14 animate-pulse rounded-2xl bg-slate-100" />
                <div className="h-14 animate-pulse rounded-2xl bg-slate-100" />
              </div>
            ) : alternatives && alternatives.alternatives.length > 0 ? (
              <ul className="space-y-2">
                {alternatives.alternatives.map((alt) => (
                  <li
                    key={alt.barcode}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3"
                  >
                    <Link to={`/product/${alt.barcode}`} className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900">{alt.name}</p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {localizeAlternativeReason(alt.reason, localeKey)}
                      </p>
                    </Link>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="rounded-xl bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-900">
                        {alt.stars}★ (+{alt.starDiff}★)
                      </span>
                      <Link
                        to={`/compare?left=${encodeURIComponent(outcome.data.product.barcode)}&right=${encodeURIComponent(alt.barcode)}`}
                        aria-label={`Compare with ${alt.name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-teal-800 hover:bg-teal-50"
                      >
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">{t('product.alternativesEmpty')}</p>
            )}
          </section>

          {/* Actions & Attribution */}
          <footer className="space-y-3 rounded-2xl border border-slate-200 bg-slate-100/80 p-4 text-xs text-slate-600">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Flag className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                {t('product.reportErrorButton')}
              </button>
              <Link to="/about" className="font-semibold text-teal-800 hover:underline">
                {t('about.sourcesHeading')}
              </Link>
            </div>

            <p className="flex items-center gap-1.5 font-medium text-slate-800">
              <Database className="h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden="true" />
              {outcome.data.attribution.credit}
            </p>
            {outcome.data.attribution.url && (
              <a
                href={outcome.data.attribution.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-teal-800 underline"
              >
                Source details <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
            <p className="flex items-start gap-1.5 text-[11px] text-slate-700">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t('common.disclaimer')}
            </p>
          </footer>

          <IngredientDetailSheet item={selectedItem} onClose={() => setSelectedItem(null)} />
          <ReportErrorModal
            barcode={outcome.data.product.barcode}
            open={reportOpen}
            onClose={() => setReportOpen(false)}
          />
        </>
      )}
    </div>
  );
}
