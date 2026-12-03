/**
 * Endpoint security policy for this host.
 *
 * ATN requires every request that carries the user's API key or message text
 * to travel over TLS. The engine therefore refuses a custom base URL that is
 * not `https:` — including `http://localhost` and bare hosts — before any
 * request is made. An empty base URL is allowed: it means "use the provider's
 * own endpoint", and every built-in provider endpoint is https.
 *
 * Keep the refusal at the request boundary, not only in the form: the stored
 * value can also be written by the Options DevTools console, an older build or
 * a hand-edited profile.
 */

export const INSECURE_ENDPOINT_CODE = "INSECURE_ENDPOINT";
export const INSECURE_ENDPOINT_MESSAGE =
  "The custom endpoint must use https:// — plain http, ws and ftp are refused because they would send the API key and message text unencrypted.";

/**
 * @param {string} value user-entered base URL
 * @returns {boolean} true when empty or an absolute https URL
 */
export function isSecureEndpoint(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return true;
  try {
    return new URL(raw).protocol === "https:";
  } catch {
    return false;
  }
}
