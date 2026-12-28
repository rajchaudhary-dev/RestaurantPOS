export interface DbLikeError {
  message?: string;
  code?: string;
  details?: string;
  hint?: string;
}

export function sanitizeAdminError(
  context: string,
  error: DbLikeError,
  fallback: string
): string {
  console.error(`[${context}]`, error);
  if (error.code === "23505") {
    return "An entry with this name or key already exists.";
  }
  if (error.code === "23503") {
    return "Referenced record was not found or is currently in use.";
  }
  if (error.code === "23514") {
    return "One or more values are outside the allowed range.";
  }
  if (error.code === "42501") {
    return "You do not have permission to perform this action.";
  }
  return fallback;
}
