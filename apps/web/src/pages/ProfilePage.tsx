import type { ChildAgeBand } from '@truelabel/schemas';
import {
  AlertTriangle,
  Check,
  Cloud,
  Download,
  HeartPulse,
  LogIn,
  LogOut,
  Mail,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  deleteFullUserAccount,
  exportUserAccountData,
  saveCloudProfile,
  syncLocalAndCloudProfileOnLogin,
  triggerJsonDownload,
} from '../lib/account-sync.js';
import {
  getCurrentAuthSession,
  isSupabaseAuthConfigured,
  signInWithGoogle,
  signInWithMagicLink,
  signOutAuth,
  subscribeToAuthChanges,
  type AuthSessionUser,
} from '../lib/auth-client.js';
import {
  CONDITION_METADATA,
  createEmptyProfile,
  loadUserProfile,
  PRESET_ALLERGENS,
  saveUserProfile,
  type HealthConditionKey,
  type UserHealthProfile,
} from '../lib/profile-store.js';

const CHILD_AGE_BANDS: Array<{ value: ChildAgeBand; label: string }> = [
  { value: 'toddler', label: 'Toddler (< 4 yrs)' },
  { value: 'child', label: 'Child (4–12 yrs)' },
  { value: 'teen', label: 'Teen (13+ yrs)' },
];

export function ProfilePage() {
  const [profile, setProfile] = useState<UserHealthProfile>(() => loadUserProfile());
  const [customAllergy, setCustomAllergy] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [session, setSession] = useState<AuthSessionUser | null>(null);
  const [magicEmail, setMagicEmail] = useState('');
  const [authFeedback, setAuthFeedback] = useState<{
    kind: 'info' | 'error';
    message: string;
  } | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);

  const supabaseEnabled = isSupabaseAuthConfigured();

  useEffect(() => {
    let active = true;
    const handleSession = async (user: AuthSessionUser | null) => {
      if (!active) return;
      setSession(user);
      if (user?.accessToken) {
        const synced = await syncLocalAndCloudProfileOnLogin(user.accessToken);
        if (active) setProfile(synced);
      }
    };

    void getCurrentAuthSession().then(handleSession);
    const unsub = subscribeToAuthChanges((user) => {
      void handleSession(user);
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const showSavedToast = (message: string) => {
    setSavedNotice(message);
    window.setTimeout(() => setSavedNotice(null), 2200);
  };

  const persist = (next: UserHealthProfile) => {
    setProfile(next);
    saveUserProfile(next);

    if (session?.accessToken) {
      void saveCloudProfile(session.accessToken, next).then((ok) => {
        showSavedToast(
          next.localOnly
            ? 'Saved on device only (cloud health data cleared)'
            : ok
              ? 'Profile synced to account'
              : 'Saved locally (sync pending)',
        );
      });
    } else {
      showSavedToast('Profile saved locally');
    }
  };

  const toggleCondition = (key: HealthConditionKey) => {
    persist({
      ...profile,
      conditions: {
        ...profile.conditions,
        [key]: !profile.conditions[key],
      },
    });
  };

  const setChildAgeBand = (band: ChildAgeBand) => {
    persist({
      ...profile,
      childAgeBand: band,
    });
  };

  const toggleLocalOnly = () => {
    persist({
      ...profile,
      localOnly: !profile.localOnly,
    });
  };

  const toggleAllergy = (id: string) => {
    const normalized = id.trim().toLowerCase();
    const exists = profile.allergies.includes(normalized);
    persist({
      ...profile,
      allergies: exists
        ? profile.allergies.filter((a) => a !== normalized)
        : [...profile.allergies, normalized],
    });
  };

  const handleAddCustomAllergy = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = customAllergy.trim().toLowerCase();
    if (!cleaned) return;
    if (!profile.allergies.includes(cleaned)) {
      persist({
        ...profile,
        allergies: [...profile.allergies, cleaned],
      });
    }
    setCustomAllergy('');
  };

  const handleReset = () => {
    persist(createEmptyProfile());
  };

  const handleMagicLinkSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthBusy(true);
    setAuthFeedback(null);
    const result = await signInWithMagicLink(magicEmail);
    setAuthBusy(false);
    if (result.ok) {
      setAuthFeedback({
        kind: 'info',
        message: 'Magic link sent! Open the link in your inbox on this device to sign in.',
      });
      setMagicEmail('');
    } else {
      setAuthFeedback({ kind: 'error', message: result.message });
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthFeedback(null);
    const result = await signInWithGoogle();
    setAuthBusy(false);
    if (!result.ok) {
      setAuthFeedback({ kind: 'error', message: result.message });
    }
  };

  const handleSignOut = async () => {
    await signOutAuth();
    setSession(null);
    setAuthFeedback({
      kind: 'info',
      message: 'Signed out. Switched back to local guest mode.',
    });
  };

  const handleExportData = async () => {
    const payload = await exportUserAccountData(session?.accessToken);
    triggerJsonDownload('truelabel-data-export.json', payload);
    setExportNotice(
      `Downloaded JSON export (${payload.scanHistory.length} scan${payload.scanHistory.length === 1 ? '' : 's'}).`,
    );
  };

  const handleConfirmDelete = async () => {
    setDeleteBusy(true);
    setDeleteNotice(null);
    const result = await deleteFullUserAccount(session?.accessToken);
    setDeleteBusy(false);

    if (!result.ok) {
      setDeleteNotice(result.message ?? 'Could not complete deletion.');
      return;
    }

    setProfile(createEmptyProfile());
    setSession(null);
    setConfirmDeleteOpen(false);
    setDeleteNotice(
      result.mode === 'authenticated'
        ? 'Account, cloud profile, scan history, and device data permanently deleted.'
        : 'All local profile preferences and cached scans cleared from this device.',
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
            <HeartPulse className="h-6 w-6 text-teal-700" aria-hidden="true" />
            Health profile &amp; account
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Customize personalized “For you” warnings. Base nutrition scores and star ratings never
            change.
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset
        </button>
      </div>

      {/* Account & Privacy Mode */}
      <section
        aria-label="Account and sync settings"
        className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
      >
        {session ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-teal-700" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Signed in ({session.provider === 'google' ? 'Google' : 'Magic Link'})
                  </p>
                  <p className="text-xs text-slate-600">{session.email ?? session.id}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out
              </button>
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-teal-200 bg-teal-50/60 p-3 text-xs text-teal-950">
              <input
                type="checkbox"
                checked={Boolean(profile.localOnly)}
                onChange={toggleLocalOnly}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 accent-teal-700"
              />
              <div>
                <p className="font-bold">Keep health conditions strictly local-only</p>
                <p className="mt-0.5 text-teal-900">
                  When enabled, your health conditions and allergies stay on this device only and
                  are wiped from cloud storage.
                </p>
              </div>
            </label>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5 rounded-2xl border border-teal-200 bg-teal-50/80 p-3.5 text-xs text-teal-950">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  Guest mode active (saved locally on this device only)
                </p>
                <p className="mt-0.5 text-teal-900">
                  Use TrueLabel without an account, or optionally sign in to sync scan history and
                  profile across devices.
                </p>
              </div>
            </div>

            <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Cloud className="h-4 w-4 text-teal-700" aria-hidden="true" />
                Optional cloud sync sign-in
              </p>

              <form onSubmit={(e) => void handleMagicLinkSubmit(e)} className="flex gap-2">
                <input
                  type="email"
                  value={magicEmail}
                  onChange={(e) => setMagicEmail(e.target.value)}
                  placeholder="you@example.com"
                  aria-label="Email for magic link sign-in"
                  className="min-h-10 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={authBusy}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  Magic link
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleGoogleSignIn()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                >
                  <LogIn className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                  Continue with Google
                </button>
                {!supabaseEnabled && (
                  <span className="text-[11px] text-slate-500">
                    Local-only fallback active until Supabase Auth keys are set.
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {authFeedback && (
          <p
            role="status"
            className={`rounded-xl px-3 py-2 text-xs font-medium ${
              authFeedback.kind === 'error'
                ? 'border border-amber-200 bg-amber-50 text-amber-950'
                : 'border border-emerald-200 bg-emerald-50 text-emerald-950'
            }`}
          >
            {authFeedback.message}
          </p>
        )}
      </section>

      {savedNotice && (
        <p
          role="status"
          className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900"
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          {savedNotice}
        </p>
      )}

      <section className="space-y-2.5 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <h2 className="text-base font-bold text-slate-900">Health goals &amp; conditions</h2>
        <div className="space-y-2">
          {CONDITION_METADATA.map((item) => {
            const active = profile.conditions[item.key];
            return (
              <div key={item.key} className="space-y-2">
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${
                    active
                      ? 'border-teal-500 bg-teal-50/50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => toggleCondition(item.key)}
                    className="mt-0.5 h-5 w-5 rounded border-slate-300 text-teal-700 accent-teal-700"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">{item.label}</p>
                    <p className="mt-0.5 text-xs text-slate-600">{item.description}</p>
                  </div>
                </label>

                {item.key === 'children' && active && (
                  <div className="ml-4 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2">
                    <span className="text-xs font-semibold text-slate-700">Child age group:</span>
                    {CHILD_AGE_BANDS.map((band) => {
                      const selected = profile.childAgeBand === band.value;
                      return (
                        <button
                          key={band.value}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setChildAgeBand(band.value)}
                          className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                            selected
                              ? 'border-teal-700 bg-teal-700 text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {band.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div>
          <h2 className="text-base font-bold text-slate-900">Food allergies</h2>
          <p className="text-xs text-slate-600">
            Prominent alerts trigger when ingredients or “may contain” statements match.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {PRESET_ALLERGENS.map((allergen) => {
            const selected = profile.allergies.includes(allergen.id);
            return (
              <button
                key={allergen.id}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleAllergy(allergen.id)}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
                  selected
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                }`}
              >
                {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                {allergen.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleAddCustomAllergy} className="flex gap-2 pt-1">
          <input
            type="text"
            value={customAllergy}
            onChange={(e) => setCustomAllergy(e.target.value)}
            placeholder="Add custom allergen (e.g. chickpea, coconut)"
            aria-label="Add custom allergen keyword"
            className="min-h-11 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add
          </button>
        </form>

        {profile.allergies.some((a) => !PRESET_ALLERGENS.some((p) => p.id === a)) && (
          <div className="flex flex-wrap gap-2 pt-1">
            {profile.allergies
              .filter((a) => !PRESET_ALLERGENS.some((p) => p.id === a))
              .map((custom) => (
                <span
                  key={custom}
                  className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-950"
                >
                  {custom}
                  <button
                    type="button"
                    aria-label={`Remove allergen ${custom}`}
                    onClick={() => toggleAllergy(custom)}
                    className="rounded-full p-0.5 hover:bg-indigo-200"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
          </div>
        )}
      </section>

      {/* Data Export & Full Account Deletion */}
      <section
        aria-label="Your data controls"
        className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
      >
        <div>
          <h2 className="text-base font-bold text-slate-900">Your data &amp; privacy rights</h2>
          <p className="text-xs text-slate-600">
            Export everything TrueLabel stores for you as JSON, or permanently delete your profile
            {session ? ', scan history, and account' : ' and cached scan history'}.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleExportData()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-900 hover:bg-slate-50"
          >
            <Download className="h-4 w-4 text-teal-700" aria-hidden="true" />
            Export my data (JSON)
          </button>

          <button
            type="button"
            onClick={() => setConfirmDeleteOpen((v) => !v)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-4 text-xs font-semibold text-red-900 hover:bg-red-100"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {session ? 'Delete account & data' : 'Delete all local data'}
          </button>
        </div>

        {exportNotice && (
          <p role="status" className="text-xs font-medium text-emerald-900">
            {exportNotice}
          </p>
        )}

        {confirmDeleteOpen && (
          <div className="space-y-2.5 rounded-2xl border border-red-300 bg-red-50/80 p-3.5 text-xs text-red-950">
            <p className="flex items-start gap-2 font-semibold">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <span>
                {session
                  ? 'This permanently deletes your Supabase account, cloud health profile, synced scan history, and local device cache. This cannot be undone.'
                  : 'This permanently wipes your health profile and offline scan cache from this browser.'}
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex min-h-10 items-center rounded-xl bg-red-700 px-3.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
              >
                {deleteBusy ? 'Deleting…' : 'Confirm permanent deletion'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="inline-flex min-h-10 items-center rounded-xl border border-red-200 bg-white px-3.5 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {deleteNotice && (
          <p role="status" className="text-xs font-semibold text-slate-800">
            {deleteNotice}
          </p>
        )}
      </section>
    </div>
  );
}
