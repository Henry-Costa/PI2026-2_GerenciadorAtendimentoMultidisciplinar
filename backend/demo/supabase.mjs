import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: publishable, SUPABASE_SECRET_KEY: secret } =
  process.env;

if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url ?? '') || !publishable || !secret) {
  throw new Error('Configure SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e SUPABASE_SECRET_KEY no backend.');
}

const options = {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  global: {
    fetch(input, init) {
      const timeout = AbortSignal.timeout(10000);
      const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
      return fetch(input, { ...init, signal });
    },
  },
};

export const database = createClient(url, secret, options);
export const authClient = () => createClient(url, publishable, options).auth;
export const demoEmail = /^[a-z0-9][a-z0-9._+-]{0,60}@pi-demo\.example\.com$/;

export function demoUserId(email) {
  const bytes = createHash('sha256').update('fatec-espaco-bianca-pi-demo:' + email).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
