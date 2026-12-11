import type { SupabaseClient } from '@supabase/supabase-js';

export interface AuthSessionUser {
  id: string;
  email: string | null;
  accessToken: string;
  provider: 'email' | 'google' | 'unknown';
}

let cachedClientPromise: Promise<SupabaseClient | null> | null = null;
const AUTH_CHANGE_EVENT = 'truelabel:auth-changed';

export function isSupabaseAuthConfigured(): boolean {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
  return Boolean(url && key && !url.includes('your-project-ref'));
}

async function getSupabaseClient(): Promise<SupabaseClient | null> {
  if (!isSupabaseAuthConfigured()) return null;
  if (!cachedClientPromise) {
    cachedClientPromise = (async () => {
      const { createClient } = await import('@supabase/supabase-js');
      const url = import.meta.env.VITE_SUPABASE_URL!.trim();
      const key = import.meta.env.VITE_SUPABASE_ANON_KEY!.trim();
      return createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
    })();
  }
  return cachedClientPromise;
}

function sessionToAuthUser(
  session: {
    access_token?: string;
    user?: { id?: string; email?: string; app_metadata?: { provider?: string } };
  } | null,
): AuthSessionUser | null {
  if (!session?.access_token || !session.user?.id) return null;
  const rawProvider = session.user.app_metadata?.provider;
  const provider: AuthSessionUser['provider'] =
    rawProvider === 'google' ? 'google' : rawProvider === 'email' ? 'email' : 'unknown';
  return {
    id: session.user.id,
    email: session.user.email ?? null,
    accessToken: session.access_token,
    provider,
  };
}

export async function getCurrentAuthSession(): Promise<AuthSessionUser | null> {
  const client = await getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return sessionToAuthUser(data.session);
}

export function subscribeToAuthChanges(
  onChange: (user: AuthSessionUser | null) => void,
): () => void {
  let unsubscribeSupabase: (() => void) | undefined;
  let cancelled = false;

  void (async () => {
    const client = await getSupabaseClient();
    if (!client || cancelled) return;
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      onChange(sessionToAuthUser(session));
    });
    unsubscribeSupabase = () => data.subscription.unsubscribe();
  })();

  const handleLocalEvent = () => {
    void getCurrentAuthSession().then(onChange);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(AUTH_CHANGE_EVENT, handleLocalEvent);
  }

  return () => {
    cancelled = true;
    unsubscribeSupabase?.();
    if (typeof window !== 'undefined') {
      window.removeEventListener(AUTH_CHANGE_EVENT, handleLocalEvent);
    }
  };
}

export async function signInWithMagicLink(
  email: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const cleaned = email.trim();
  if (!cleaned || !cleaned.includes('@')) {
    return { ok: false, message: 'Enter a valid email address.' };
  }
  const client = await getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      message:
        'Cloud accounts require VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. Guest local-only mode remains active.',
    };
  }
  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}/profile` : undefined;
  const { error } = await client.auth.signInWithOtp({
    email: cleaned,
    options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
  });
  if (error) {
    return { ok: false, message: error.message };
  }
  return { ok: true };
}

export async function signInWithGoogle(): Promise<{ ok: true } | { ok: false; message: string }> {
  const client = await getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      message:
        'Google sign-in requires VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. Guest local-only mode remains active.',
    };
  }
  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}/profile` : undefined;
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: redirectTo ? { redirectTo } : undefined,
  });
  if (error) {
    return { ok: false, message: error.message };
  }
  return { ok: true };
}

export async function signOutAuth(): Promise<void> {
  const client = await getSupabaseClient();
  if (client) {
    await client.auth.signOut();
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AUTH_CHANGE_EVENT));
  }
}
