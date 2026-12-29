import { supabase } from './supabase/client'

/** Makes a photo smaller before upload. Redrawing it also removes hidden details such as where it was taken. */
async function shrink(file: File, max: number) {
  const picture = await createImageBitmap(file).catch(() => { throw new Error("That picture can't be opened. Try a JPG or PNG.") })
  const scale = Math.min(1, max / Math.max(picture.width, picture.height)), canvas = Object.assign(document.createElement('canvas'), { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) })
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height)
  return new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error("That picture can't be prepared."))), 'image/webp', 0.85))
}

export async function upload(bucket: 'avatars' | 'posts' | 'stories', me: string, file: File, max = 1600) {
  const video = file.type.startsWith('video/')
  if (video && bucket !== 'stories') throw new Error('Only pictures can go here.')
  if (video && file.size > 20 * 1024 * 1024) throw new Error('That video is over 20 MB. Choose a shorter one.')
  if (!video && !file.type.startsWith('image/')) throw new Error(bucket === 'stories' ? 'Choose a picture or a video.' : 'Choose a picture.')
  const body = video ? file : await shrink(file, max), path = `${me}/${crypto.randomUUID()}.${body.type.split('/')[1].replace('quicktime', 'mov')}`
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: body.type })
  if (error) throw new Error("The upload didn't finish. Please try again.")
  return { path, url: supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl, type: video ? ('video' as const) : ('image' as const) }
}
const pathIn = (bucket: string, url: string | null) => { const path = url?.split(`/${bucket}/`)[1]; return path ? decodeURIComponent(path) : null }

/** An address for a private file that stops working at the given time. */
export async function openUntil(bucket: string, url: string, until: string) {
  const path = pathIn(bucket, url), seconds = Math.ceil((Date.parse(until) - Date.now()) / 1000)
  if (!path || seconds < 1) return url
  return (await supabase.storage.from(bucket).createSignedUrl(path, seconds)).data?.signedUrl ?? url
}
/** Deletes an uploaded file, given its saved address. */
export const removeUpload = (bucket: string, url: string | null) => { const path = pathIn(bucket, url); return path ? supabase.storage.from(bucket).remove([path]) : null }
