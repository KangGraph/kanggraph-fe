import { ApiError } from "@/lib/api";
import {
  documentLimitMessage,
  effectiveDocumentLimits,
  formatMiB,
  type DocumentConfig,
} from "@/lib/document-chat";

export * from "@/lib/document-chat";

export function documentErrorMessage(
  error: unknown,
  config: DocumentConfig | null = null,
  now = Date.now(),
) {
  if (error instanceof ApiError) {
    const limitMessage = documentLimitMessage(error.code, config, now);
    if (limitMessage) return limitMessage;
    if (error.status === 401)
      return "Your session has expired. Sign in again.";
    if (error.status === 429)
      return "PDF limit reached. Delete an active PDF or wait for the daily reset at 00:00 UTC.";
    if (error.status === 413) {
      const limits = effectiveDocumentLimits(config);
      return `This PDF is too large or exceeds the ${limits.maxPages}-page limit (${formatMiB(limits.maxUploadBytes)} max).`;
    }
    if (error.status === 404) return "This PDF is no longer available.";
    if (error.status === 400 || error.status === 422)
      return "The PDF could not be accepted. Choose a single PDF within the limits and try again.";
    return "The PDF request failed. Try again.";
  }
  return "Could not reach the PDF service. Try again.";
}
