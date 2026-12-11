/** "Sent" only when HTTP is 2xx and the body is JSON with boolean success true. */
export function acceptContactRelaySuccess(status, bodyText) {
  if (!Number.isInteger(status) || status < 200 || status >= 300) return false;
  try {
    const parsed = JSON.parse(typeof bodyText === 'string' ? bodyText : '');
    return Boolean(
      parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        parsed.success === true,
    );
  } catch {
    return false;
  }
}
