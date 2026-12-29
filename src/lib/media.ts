import { supabase } from './supabase'
import type { PinMedia } from './api'

export const MAX_BYTES = 50 * 1024 * 1024
export const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime'
const TYPES = ACCEPT.split(',')
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
}

export type Prepared = {
  kind: 'image' | 'video'
  file: Blob
  poster: Blob
  width: number
  height: number
  color: string
  preview: string
}

type Source = ImageBitmap | HTMLVideoElement

/** Redraws at most `max` pixels on the long side. This also drops camera metadata such as location. */
async function redraw(source: Source, width: number, height: number, max: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, max / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')!
  const encode = (type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality))
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  const webp = await encode('image/webp')
  if (webp?.type === 'image/webp') return webp
  // Safari can't write WebP. JPEG has no transparency, so put white behind the picture.
  ctx.globalCompositeOperation = 'destination-over'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const jpeg = await encode('image/jpeg')
  if (!jpeg) throw new Error('Your browser couldn’t process this picture. Try a JPEG.')
  return jpeg
}

function averageColor(source: Source): string {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 8
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, 8, 8)
  ctx.drawImage(source, 0, 0, 8, 8)
  const px = ctx.getImageData(0, 0, 8, 8).data
  return (
    '#' +
    [0, 1, 2]
      .map((c) => {
        let sum = 0
        for (let i = c; i < px.length; i += 4) sum += px[i]
        return Math.round(sum / 64).toString(16).padStart(2, '0')
      })
      .join('')
  )
}

function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((done, fail) => {
    const video = document.createElement('video')
    const refuse = () => fail(new Error('This browser can’t read that video. Try an MP4 (H.264) file.'))
    const timer = setTimeout(refuse, 20000)
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.onerror = () => { clearTimeout(timer); refuse() }
    video.onloadeddata = () => {
      if (!video.videoWidth) return refuse()
      video.onseeked = () => { clearTimeout(timer); done(video) }
      video.currentTime = Math.min(0.5, (video.duration || 1) / 2)
    }
    video.src = url
  })
}

export async function prepare(file: File): Promise<Prepared> {
  if (!TYPES.includes(file.type)) throw new Error('Choose a JPEG, PNG, WebP, GIF, AVIF, MP4, WebM or MOV file.')
  if (file.size > MAX_BYTES) throw new Error('That file is over 50 MB. Choose a smaller one.')
  const preview = URL.createObjectURL(file)
  try {
    if (file.type.startsWith('video/')) {
      const video = await loadVideo(preview)
      const { videoWidth: width, videoHeight: height } = video
      return {
        kind: 'video', file, width, height, preview,
        poster: await redraw(video, width, height, 960, 0.8), color: averageColor(video),
      }
    }
    const bitmap = await createImageBitmap(file).catch(() => {
      throw new Error('That picture couldn’t be opened. It may be damaged.')
    })
    const { width, height } = bitmap
    return {
      kind: 'image', width, height, preview,
      // Redrawing a GIF would stop it moving
      file: file.type === 'image/gif' ? file : await redraw(bitmap, width, height, 2000, 0.86),
      poster: await redraw(bitmap, width, height, 720, 0.8),
      color: averageColor(bitmap),
    }
  } catch (e) {
    URL.revokeObjectURL(preview)
    throw e
  }
}

const cacheControl = '31536000'

export async function uploadMedia(userId: string, m: Prepared): Promise<PinMedia> {
  const base = `${userId}/${crypto.randomUUID()}`
  const media_path = `${base}.${EXT[m.file.type]}`
  const poster_path = `${base}-small.${EXT[m.poster.type]}`
  const bucket = supabase.storage.from('media')
  const results = await Promise.all([
    bucket.upload(media_path, m.file, { contentType: m.file.type, cacheControl }),
    bucket.upload(poster_path, m.poster, { contentType: m.poster.type, cacheControl }),
  ])
  const failed = results.find((r) => r.error)
  if (failed) {
    await bucket.remove([media_path, poster_path])
    throw failed.error
  }
  const scale = Math.min(1, 20000 / Math.max(m.width, m.height))
  return {
    media_type: m.kind, media_path, poster_path, color: m.color,
    width: Math.max(1, Math.round(m.width * scale)), height: Math.max(1, Math.round(m.height * scale)),
  }
}

export const discardMedia = (m: PinMedia) =>
  supabase.storage.from('media').remove([m.media_path, ...(m.poster_path ? [m.poster_path] : [])])

export async function uploadAvatar(userId: string, file: File, previous: string | null) {
  if (!file.type.startsWith('image/')) throw new Error('Choose a picture.')
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('That picture couldn’t be opened. Try a JPEG or PNG.')
  })
  const side = Math.min(bitmap.width, bitmap.height)
  const square = await createImageBitmap(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side)
  const blob = await redraw(square, side, side, 320, 0.85)
  const path = `${userId}/${crypto.randomUUID()}.${EXT[blob.type]}`
  const bucket = supabase.storage.from('avatars')
  const { error } = await bucket.upload(path, blob, { contentType: blob.type, cacheControl })
  if (error) throw error
  return { path, dropPrevious: () => (previous ? bucket.remove([previous]) : Promise.resolve(null)) }
}
