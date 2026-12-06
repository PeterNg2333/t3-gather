import type { User } from '@/kernel/sdk.ts'
import { AVATAR_COLORS } from './constants.ts'

const avatarColor = ({ uid, avatar }: Pick<User, 'uid' | 'avatar'>): string => {
  if (avatar.tint) {
    return avatar.tint
  }
  const hash = [...`${avatar.presetId}:${uid}`].reduce(
    (sum, character) => (sum * 31 + character.charCodeAt(0)) >>> 0,
    7,
  )
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]
}

const avatarInitial = (displayName: string): string =>
  displayName.trim().charAt(0).toUpperCase() || '?'

export { avatarColor, avatarInitial }
