/**
 * Client-side gate for contact-relay responses.
 *
 * "Sent" may be shown only when the HTTP status is 2xx AND the body is JSON
 * with boolean `success: true`. A 200 HTML page, empty body, or
 * `{success:false}` is a delivery failure. This does not prove a message
 * reached an inbox — only that the relay reported JSON success.
 */

export function interpretContactResponse(status, bodyText) {
  const text = typeof bodyText === 'string' ? bodyText : '';
  let parsed = null;
  let json = false;
  const trimmed = text.trim();
  if (trimmed) {
    try {
      parsed = JSON.parse(trimmed);
      json = true;
    } catch {
      parsed = null;
      json = false;
    }
  }
  const accepted =
    Number.isInteger(status) &&
    status >= 200 &&
    status < 300 &&
    json &&
    parsed !== null &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    parsed.success === true;
  return { accepted, json, parsed };
}

export function acceptContactRelaySuccess(status, bodyText) {
  return interpretContactResponse(status, bodyText).accepted;
}
