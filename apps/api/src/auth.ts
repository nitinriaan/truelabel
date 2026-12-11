import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface AuthenticatedUser {
  id: string;
  email: string | null;
}

export interface AuthVerifier {
  verifyToken(token: string): Promise<AuthenticatedUser | null>;
  deleteUser(userId: string): Promise<void>;
}

/**
 * Verifies Supabase Auth JWTs and deletes users via the Admin API.
 */
export class SupabaseAuthVerifier implements AuthVerifier {
  private readonly client: SupabaseClient;

  constructor(supabaseUrl: string, serviceRoleKey: string) {
    this.client = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async verifyToken(token: string): Promise<AuthenticatedUser | null> {
    if (!token.trim()) return null;
    const { data, error } = await this.client.auth.getUser(token);
    if (error || !data.user) {
      return null;
    }
    return {
      id: data.user.id,
      email: data.user.email ?? null,
    };
  }

  async deleteUser(userId: string): Promise<void> {
    const { error } = await this.client.auth.admin.deleteUser(userId);
    if (error) {
      throw new Error(`Supabase deleteUser failed: ${error.message}`);
    }
  }
}

/**
 * Deterministic in-memory auth verifier for unit/integration tests and local dev mocking.
 */
export class InMemoryAuthVerifier implements AuthVerifier {
  private readonly usersByToken = new Map<string, AuthenticatedUser>();
  readonly deletedUserIds: string[] = [];

  constructor(initialUsers: Array<{ token: string; user: AuthenticatedUser }> = []) {
    for (const entry of initialUsers) {
      this.usersByToken.set(entry.token, entry.user);
    }
  }

  registerToken(token: string, user: AuthenticatedUser): void {
    this.usersByToken.set(token, user);
  }

  async verifyToken(token: string): Promise<AuthenticatedUser | null> {
    return this.usersByToken.get(token) ?? null;
  }

  async deleteUser(userId: string): Promise<void> {
    this.deletedUserIds.push(userId);
    for (const [token, user] of this.usersByToken.entries()) {
      if (user.id === userId) {
        this.usersByToken.delete(token);
      }
    }
  }
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}
