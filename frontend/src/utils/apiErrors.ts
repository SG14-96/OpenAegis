// Turns an axios error from the backend into a sentence for the UI.
//
// FastAPI reports errors in a few shapes under `detail`:
//   - a plain string:                    "No alarm configured."
//   - a plugin load failure object:      { error, plugin, reason }
//   - a list of validation problems:     [{ loc, msg }, ...]
// Anything else falls back to the error's own message, then `fallback`.
export function getApiErrorMessage(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;

  if (typeof detail === "string") return detail;

  if (detail && typeof detail === "object" && "reason" in detail) {
    const { plugin, reason } = detail as { plugin?: string; reason?: string };
    return plugin ? `${plugin} failed to load: ${reason}` : String(reason);
  }

  if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg);

  if (err instanceof Error) return err.message;
  return fallback;
}

// The HTTP status of a failed backend request, if there was a response.
export function getApiErrorStatus(err: unknown): number | undefined {
  return (err as { response?: { status?: number } })?.response?.status;
}
