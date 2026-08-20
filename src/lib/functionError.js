// supabase.functions.invoke() only ever puts a generic "Edge Function
// returned a non-2xx status code" into error.message — the actual reason our
// edge functions send back (e.g. "OPENROUTER_KEY не настроен", "Недостаточно
// средств на балансе") lives in the JSON body of error.context, which the
// SDK does not read for you. This pulls it out.
const parseFunctionErrorBody = async (error) => {
  if (!error?.context || typeof error.context.json !== 'function') return null;
  try {
    return await error.context.clone().json();
  } catch {
    return null; // Body wasn't JSON (or already consumed).
  }
};

export const resolveFunctionError = async (error, fallbackMessage) => {
  if (!error) return fallbackMessage;
  const body = await parseFunctionErrorBody(error);
  if (typeof body?.error === 'string' && body.error) return body.error;
  return error.message || fallbackMessage;
};

// Machine-readable error code our own edge functions attach alongside the
// human-readable message (e.g. 'insufficient_balance'), so the UI can react
// (open the top-up modal) without string-matching the translated text.
export const resolveFunctionErrorCode = async (error) => {
  const body = await parseFunctionErrorBody(error);
  return typeof body?.code === 'string' ? body.code : null;
};
