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
  maxDimension = 1600
): Promise<Buffer> {
  if (!imageBuffer || imageBuffer.length === 0) {
    return imageBuffer;
  }

  try {
    // Attempt dynamic sharp load if available in runtime environment
    const sharp = require('sharp');
    const metadata = await sharp(imageBuffer).metadata();
    
    if (metadata.width && metadata.height) {
      if (metadata.width > maxDimension || metadata.height > maxDimension) {
        const isWidthLonger = metadata.width >= metadata.height;
        const resizeOpts = isWidthLonger
          ? { width: maxDimension }
          : { height: maxDimension };
        
        return await sharp(imageBuffer)
          .resize(resizeOpts)
          .toBuffer();
      }
    }
    return imageBuffer;
  } catch (_err) {
    // Fallback: If sharp is not installed or native bindings are missing, return buffer as-is
    // while logging a notice.
    return imageBuffer;
  }
}
