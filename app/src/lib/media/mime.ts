/** Browsers append codec parameters that are valid HTTP but not part of our allowlist. */
export function baseMediaMimeType(mimeType: string): string {
  return mimeType.split(';', 1)[0].trim().toLowerCase();
}
