import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileTypeFromBuffer } from 'file-type'
import sharp from 'sharp'
import { getAppEnv } from './env'

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024 // 5 MB (docs/engineering/04 §3)
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

export interface SanitizedMediaResult {
  filename: string
  publicPath: string
  width: number
  height: number
  bytes: number
  mimeType: string
}

/**
 * Hard-rejects SVG & non-raster files by magic bytes BEFORE passing any bytes to sharp,
 * re-encodes to WebP stripping all EXIF/GPS/polyglot metadata, and saves under a hash filename.
 */
export async function sanitizeAndStoreImage(
  buffer: Buffer,
  opts?: { uploadsDir?: string; originalFilename?: string }
): Promise<SanitizedMediaResult> {
  if (!buffer || buffer.length === 0) {
    throw new Error('EMPTY_FILE')
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('FILE_TOO_LARGE')
  }

  // Defensive early SVG / XML text sniff before magic-byte check
  const headText = buffer.subarray(0, 512).toString('utf8').trimStart().toLowerCase()
  if (headText.startsWith('<svg') || headText.startsWith('<?xml') || headText.includes('<svg')) {
    throw new Error('SVG_FORBIDDEN')
  }

  const detected = await fileTypeFromBuffer(buffer)
  if (!detected || !ALLOWED_MIME_TYPES.has(detected.mime)) {
    if (opts?.originalFilename?.toLowerCase().endsWith('.svg')) {
      throw new Error('SVG_FORBIDDEN')
    }
    throw new Error('UNSUPPORTED_IMAGE_TYPE')
  }

  // Re-encode without .withMetadata() to strip all EXIF, GPS, ICC, and polyglot payloads
  const transformed = await sharp(buffer, {
    limitInputPixels: 25_000_000,
    failOn: 'error',
  })
    .rotate()
    .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 86 })
    .toBuffer({ resolveWithObject: true })

  const hash = createHash('sha256').update(transformed.data).digest('hex').slice(0, 40)
  const filename = `${hash}.webp`
  const uploadsDir = resolve(opts?.uploadsDir || getAppEnv().UPLOADS_DIR)
  mkdirSync(uploadsDir, { recursive: true })
  writeFileSync(join(uploadsDir, filename), transformed.data)

  return {
    filename,
    publicPath: `/uploads/${filename}`,
    width: transformed.info.width,
    height: transformed.info.height,
    bytes: transformed.data.length,
    mimeType: 'image/webp',
  }
}
