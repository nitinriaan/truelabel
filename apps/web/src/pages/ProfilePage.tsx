import { Check, HeartPulse, Plus, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  CONDITION_METADATA,
  createEmptyProfile,
  loadUserProfile,
  PRESET_ALLERGENS,
  saveUserProfile,
  type HealthConditionKey,
  type UserHealthProfile,
} from '../lib/profile-store.js';

export function ProfilePage() {
  const [profile, setProfile] = useState<UserHealthProfile>(() => loadUserProfile());
  const [customAllergy, setCustomAllergy] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const persist = (next: UserHealthProfile) => {
    setProfile(next);
    saveUserProfile(next);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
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

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
            <HeartPulse className="h-6 w-6 text-teal-700" aria-hidden="true" />
            Health profile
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

      <div className="flex items-start gap-2.5 rounded-2xl border border-teal-200 bg-teal-50/80 p-3.5 text-xs text-teal-950">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
        <div>
          <p className="font-semibold">Saved locally on this device only</p>
          <p className="mt-0.5 text-teal-900">
            Your health profile is stored in your browser’s local storage without uploading health
            data to any server.
          </p>
        </div>
      </div>

      {savedNotice && (
        <p
          role="status"
          className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900"
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          Profile saved locally
        </p>
      )}

      <section className="space-y-2.5 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <h2 className="text-base font-bold text-slate-900">Health goals &amp; conditions</h2>
        <div className="space-y-2">
          {CONDITION_METADATA.map((item) => {
            const active = profile.conditions[item.key];
            return (
              <label
                key={item.key}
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
    </div>
  );
}
