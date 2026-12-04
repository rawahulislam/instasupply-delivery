import { FunctionsHttpError } from '@supabase/supabase-js';

import { supabase } from './supabase';

export class ApiError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

/** Calls an Edge Function and turns its error JSON into a readable message. */
export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(name, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      try {
        const payload = await error.context.json();
        throw new ApiError(payload?.error?.code ?? 'error', payload?.error?.message ?? 'Request failed.');
      } catch (e) {
        if (e instanceof ApiError) throw e;
      }
    }
    throw new ApiError('network', 'Could not reach the server. Check your connection.');
  }
  return data as T;
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e && typeof e === 'object' && 'message' in e && typeof (e as { message: unknown }).message === 'string') {
    return (e as { message: string }).message;
  }
  return 'Something went wrong.';
}
