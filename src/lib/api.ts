import { supabase } from './supabase'
import type { Board, Comment, Notification, Person, Pin, Profile } from './types'

export const PAGE = 24
export type PageParam = { skip: number; before: string | null }

const PERSON = 'id,username,display_name,avatar_path'
const PIN = `id,author_id,title,description,link_url,media_type,media_path,poster_path,width,height,color,tags,save_count,like_count,comment_count,created_at,author:profiles!pins_author_id_fkey(${PERSON})`
const COVER = 'id,media_path,poster_path,media_type,color'
const PROFILE = `${PERSON},bio,website,follower_count,following_count`

function take<T>({ data, error }: { data: unknown; error: unknown }): T {
  if (error) throw error
  return data as T
}

const dated = (pins: Pin[]) => pins.map((p) => ({ ...p, cursor: p.created_at }))

// Pins -----------------------------------------------------------------------

export async function freshPins({ before }: PageParam, authorId?: string) {
  let q = supabase.from('pins').select(PIN)
  if (authorId) q = q.eq('author_id', authorId)
  if (before) q = q.lt('created_at', before)
  return dated(take<Pin[]>(await q.order('created_at', { ascending: false }).limit(PAGE)))
}

export async function followingPins({ before }: PageParam) {
  return dated(take<Pin[]>(await supabase.rpc('following_feed', { before, max_rows: PAGE }).select(PIN)))
}

export async function searchPins(q: string, { skip }: PageParam) {
  return take<Pin[]>(await supabase.rpc('search_pins', { q, skip, max_rows: PAGE }).select(PIN))
}

export async function relatedPins(target: string) {
  return take<Pin[]>(await supabase.rpc('related_pins', { target, max_rows: PAGE }).select(PIN))
}

export async function boardPins(boardId: string, { before }: PageParam) {
  let q = supabase.from('board_pins').select(`created_at,pin:pins(${PIN})`).eq('board_id', boardId)
  if (before) q = q.lt('created_at', before)
  const rows = take<{ created_at: string; pin: Pin }[]>(
    await q.order('created_at', { ascending: false }).limit(PAGE),
  )
  return rows.map((r) => ({ ...r.pin, cursor: r.created_at }))
}

export const getPin = async (id: string) =>
  take<Pin | null>(await supabase.from('pins').select(PIN).eq('id', id).maybeSingle())

export const popularTags = async () => take<{ tag: string; uses: number }[]>(await supabase.rpc('popular_tags'))

export type PinDetails = { title: string; description: string; link_url: string | null; tags: string[] }
export type PinMedia = Pick<Pin, 'media_type' | 'media_path' | 'poster_path' | 'width' | 'height' | 'color'>

export const createPin = async (pin: PinDetails & PinMedia) =>
  take<{ id: string }>(await supabase.from('pins').insert(pin).select('id').single())

export const updatePin = async (id: string, pin: PinDetails) =>
  take(await supabase.from('pins').update(pin).eq('id', id))

export async function deletePin(pin: Pin) {
  take(await supabase.from('pins').delete().eq('id', pin.id))
  await supabase.storage.from('media').remove([pin.media_path, ...(pin.poster_path ? [pin.poster_path] : [])])
}

// Boards ---------------------------------------------------------------------

type RawBoard = Omit<Board, 'covers'> & { board_pins: { pin: Board['covers'][number] }[] }

export async function boardsOf(ownerId: string): Promise<Board[]> {
  const rows = take<RawBoard[]>(
    await supabase
      .from('boards')
      .select(`id,owner_id,name,description,is_secret,pin_count,updated_at,board_pins(created_at,pin:pins(${COVER}))`)
      .eq('owner_id', ownerId)
      .order('updated_at', { ascending: false })
      .order('created_at', { referencedTable: 'board_pins', ascending: false })
      .limit(3, { referencedTable: 'board_pins' }),
  )
  return rows.map(({ board_pins, ...b }) => ({ ...b, covers: board_pins.map((r) => r.pin) }))
}

export const getBoard = async (id: string) =>
  take<(Omit<Board, 'covers'> & { owner: Person }) | null>(
    await supabase
      .from('boards')
      .select(`id,owner_id,name,description,is_secret,pin_count,updated_at,owner:profiles!boards_owner_id_fkey(${PERSON})`)
      .eq('id', id)
      .maybeSingle(),
  )

export type BoardDetails = { name: string; description: string; is_secret: boolean }
export const createBoard = async (b: BoardDetails) =>
  take<{ id: string }>(await supabase.from('boards').insert(b).select('id').single())
export const updateBoard = async (id: string, b: BoardDetails) =>
  take(await supabase.from('boards').update(b).eq('id', id))
export const deleteBoard = async (id: string) => take(await supabase.from('boards').delete().eq('id', id))

/** Which of these boards hold which pins. */
export const savesIn = async (boardIds: string[]) =>
  boardIds.length
    ? take<{ board_id: string; pin_id: string }[]>(
        await supabase.from('board_pins').select('board_id,pin_id').in('board_id', boardIds),
      )
    : []
export const savePin = async (board_id: string, pin_id: string) =>
  take(await supabase.from('board_pins').insert({ board_id, pin_id }))
export const unsavePin = async (board_id: string, pin_id: string) =>
  take(await supabase.from('board_pins').delete().eq('board_id', board_id).eq('pin_id', pin_id))

// People ---------------------------------------------------------------------

export const profileById = async (id: string) =>
  take<Profile | null>(await supabase.from('profiles').select(PROFILE).eq('id', id).maybeSingle())
export const profileByName = async (username: string) =>
  take<Profile | null>(await supabase.from('profiles').select(PROFILE).eq('username', username).maybeSingle())

export async function searchPeople(q: string) {
  const word = q.trim().toLowerCase().replace(/^@/, '').replace(/[^\p{L}\p{N}_ ]/gu, '')
  if (!word) return []
  const like = `%${word.replace(/_/g, '\\_')}%`
  const [byName, byUsername] = await Promise.all([
    supabase.from('profiles').select(PERSON).ilike('display_name', like).limit(8),
    supabase.from('profiles').select(PERSON).ilike('username', like).limit(8),
  ])
  const all = [...take<Person[]>(byUsername), ...take<Person[]>(byName)]
  return [...new Map(all.map((p) => [p.id, p])).values()].slice(0, 8)
}

export const updateProfile = async (
  id: string,
  p: Partial<Pick<Profile, 'username' | 'display_name' | 'bio' | 'website' | 'avatar_path'>>,
) => take(await supabase.from('profiles').update(p).eq('id', id))

export const isFollowing = async (me: string, them: string) =>
  !!take(
    await supabase.from('follows').select('followee_id').eq('follower_id', me).eq('followee_id', them).maybeSingle(),
  )
export const setFollowing = async (me: string, them: string, on: boolean) =>
  take(
    on
      ? await supabase.from('follows').insert({ followee_id: them })
      : await supabase.from('follows').delete().eq('follower_id', me).eq('followee_id', them),
  )

// Likes, comments, notifications ----------------------------------------------

export const isLiked = async (pin: string) =>
  !!take(await supabase.from('likes').select('pin_id').eq('pin_id', pin).maybeSingle())
export const setLiked = async (pin_id: string, on: boolean) =>
  take(
    on
      ? await supabase.from('likes').insert({ pin_id })
      : await supabase.from('likes').delete().eq('pin_id', pin_id),
  )

export const commentsOn = async (pin: string) =>
  take<Comment[]>(
    await supabase
      .from('comments')
      .select(`id,pin_id,author_id,body,created_at,author:profiles!comments_author_id_fkey(${PERSON})`)
      .eq('pin_id', pin)
      .order('created_at', { ascending: true })
      .limit(200),
  )
export const addComment = async (pin_id: string, body: string) =>
  take(await supabase.from('comments').insert({ pin_id, body }))
export const deleteComment = async (id: string) => take(await supabase.from('comments').delete().eq('id', id))

export const notifications = async () =>
  take<Notification[]>(
    await supabase
      .from('notifications')
      .select(`id,type,read_at,created_at,actor:profiles!notifications_actor_id_fkey(${PERSON}),pin:pins(${COVER},title)`)
      .order('created_at', { ascending: false })
      .limit(60),
  )
export async function unreadCount() {
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null)
  if (error) throw error
  return count ?? 0
}
export const markAllRead = async () =>
  take(await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null))

// Errors ---------------------------------------------------------------------

const MESSAGES: Record<string, string> = {
  email_address_not_authorized: 'Oddment can’t email this address yet, so the account wasn’t created.',
  over_email_send_rate_limit: 'Too many emails were sent in the last hour. Try again later.',
  over_request_rate_limit: 'Too many tries. Wait a minute, then try again.',
  invalid_credentials: 'That email and password don’t match.',
  email_not_confirmed: 'Confirm your email first. Look for the message we sent when you signed up.',
  user_already_exists: 'There’s already an account with this email. Sign in instead.',
  email_address_invalid: 'Enter a working email address.',
  signup_disabled: 'New accounts are closed right now.',
  same_password: 'Choose a password you haven’t used here before.',
  '23505': 'That name is already taken. Choose another.',
}

export function explain(error: unknown): string {
  if (!navigator.onLine) return 'You’re offline. Reconnect, then try again.'
  const e = error as { code?: string; message?: string }
  return (e?.code && MESSAGES[e.code]) || e?.message || 'That didn’t work. Try again.'
}
