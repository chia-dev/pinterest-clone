export type Person = { id: string; username: string; display_name: string; avatar_path: string | null }

export type Profile = Person & {
  bio: string
  website: string | null
  follower_count: number
  following_count: number
}

export type Pin = {
  id: string
  author_id: string
  title: string
  description: string
  link_url: string | null
  media_type: 'image' | 'video'
  media_path: string
  poster_path: string | null
  width: number
  height: number
  color: string
  tags: string[]
  save_count: number
  like_count: number
  comment_count: number
  created_at: string
  author: Person
  /** where the next page of the list this pin came from starts */
  cursor?: string
}

export type Cover = Pick<Pin, 'id' | 'media_path' | 'poster_path' | 'media_type' | 'color'>

export type Board = {
  id: string
  owner_id: string
  name: string
  description: string
  is_secret: boolean
  pin_count: number
  updated_at: string
  covers: Cover[]
}

export type Comment = { id: string; pin_id: string; author_id: string; body: string; created_at: string; author: Person }

export type Notification = {
  id: string
  type: 'like' | 'save' | 'comment' | 'follow'
  read_at: string | null
  created_at: string
  actor: Person
  pin: (Cover & { title: string }) | null
}
