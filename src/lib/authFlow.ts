import { supabase } from './supabase';

// Sign-in = email + password, then a phone code. See PLAN.md and
// supabase/migrations/20261204100100_auth_second_factor.sql.

export type Next = { step: 'link_phone' } | { step: 'login_code'; phone: string } | { step: 'confirm_email' };

/** Accepts "+14165550101", "4165550101" or "(416) 555-0101" and returns E.164. */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+')) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return null;
}

export function maskPhone(phone: string) {
  const d = phone.replace(/\D/g, '');
  return `+${d.slice(0, Math.max(1, d.length - 10))} ••• ••• ${d.slice(-4)}`;
}

/** Starts the phone step from a password session and sends the code. */
async function sendLoginCode(): Promise<Next> {
  const { data: phone, error } = await supabase.rpc('begin_phone_challenge');
  if (error) throw error;
  if (!phone) return { step: 'link_phone' };
  const e164 = String(phone).startsWith('+') ? String(phone) : `+${phone}`;
  // Drop the password-only session; the phone code creates the real one.
  await supabase.auth.signOut({ scope: 'local' });
  const { error: otpError } = await supabase.auth.signInWithOtp({ phone: e164, options: { shouldCreateUser: false } });
  if (otpError) throw otpError;
  return { step: 'login_code', phone: e164 };
}

export async function signInWithPassword(email: string, password: string): Promise<Next> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) throw error;
  return sendLoginCode();
}

export async function signUp(fullName: string, email: string, password: string): Promise<Next> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: { data: { full_name: fullName.trim() } },
  });
  if (error) throw error;
  if (!data.session) return { step: 'confirm_email' };
  return { step: 'link_phone' };
}

/** Sends a code to a new phone number for this (password) session. */
export async function linkPhone(phone: string) {
  const { error } = await supabase.auth.updateUser({ phone });
  if (error) throw error;
}

/** Confirms the linked phone, then immediately sends the sign-in code. */
export async function confirmLinkedPhone(phone: string, code: string): Promise<Next> {
  const { error } = await supabase.auth.verifyOtp({ phone, token: code, type: 'phone_change' });
  if (error) throw error;
  return sendLoginCode();
}

export async function verifyLoginCode(phone: string, code: string) {
  const { error } = await supabase.auth.verifyOtp({ phone, token: code, type: 'sms' });
  if (error) throw error;
}

export async function resendLoginCode(phone: string) {
  const { error } = await supabase.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
  if (error) throw error;
}
