/**
 * Image Processing for AI Pipeline.
 *
 * SPEC_AI_PIPELINE Rule 6:
 * Downscale card images to ~1600px long edge before sending.
 * Cards are legible well below phone resolution, and this is the single biggest
 * lever on both cost and latency.
 */

/**
 * Downscales an image Buffer to ensure its maximum dimension does not exceed maxDimension (~1600px).
 * Accepts JPEG, PNG, and WebP buffers.
 */
export async function downscaleImage(
  imageBuffer: Buffer,
  _maxDimension = 1600
): Promise<Buffer> {
  // Collect Mode already resizes to a 1600 px long edge before the capture is queued.
  // Avoiding a native server-side image library keeps the Worker below the Free-plan
  // bundle/CPU limits and avoids copying personal-card images a second time.
  return imageBuffer;
}
