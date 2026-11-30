import { createAuthClient } from 'better-auth/react';
import { dashClient, sentinelClient } from '@better-auth/infra/client';
import { adminClient } from 'better-auth/client/plugins';

export const authClient = createAuthClient({
  baseURL:
    typeof window !== 'undefined'
      ? window.location.origin
      : process.env.NEXT_PUBLIC_APP_URL || process.env.BETTER_AUTH_URL || 'http://localhost:3000',
  plugins: [
    dashClient(),
    sentinelClient({
      identifyUrl: process.env.NEXT_PUBLIC_BETTER_AUTH_IDENTIFY_URL || process.env.BETTER_AUTH_IDENTIFY_URL,
    }),
    adminClient(),
  ],
});

export const { signIn, signUp, signOut, useSession } = authClient;
