interface ModularPartOption {
  readonly id: number
  readonly label: string
}

interface ModularColorOption {
  readonly id: number
  readonly label: string
  readonly hex: string
}

interface ModularAvatarConfig {
  readonly hair: number
  readonly hairColor: number
  readonly face: number
  readonly skin: number
  readonly top: number
  readonly topColor: number
  readonly bottom: number
  readonly bottomColor: number
  readonly accessory: number
}

interface ModularTemplate {
  readonly id: string
  readonly label: string
  readonly config: ModularAvatarConfig
}

const MODULAR_HAIRS: readonly ModularPartOption[] = [
  { id: 0, label: 'Short Messy' },
  { id: 1, label: 'Side Part' },
  { id: 2, label: 'Buzz Cut' },
  { id: 3, label: 'Spiky' },
  { id: 4, label: 'Fluffy Bob' },
  { id: 5, label: 'Long Straight' },
  { id: 6, label: 'Shoulder Wave' },
  { id: 7, label: 'High Bun' },
  { id: 8, label: 'Space Buns' },
  { id: 9, label: 'Twin Tails' },
  { id: 10, label: 'High Ponytail' },
  { id: 11, label: 'Half-Up Long' },
  { id: 12, label: 'Curly Afro' },
  { id: 13, label: 'Ahoge Crop' },
] as const

const MODULAR_HAIR_COLORS: readonly ModularColorOption[] = [
  { id: 0, label: 'Espresso', hex: '#2a211d' },
  { id: 1, label: 'Chestnut', hex: '#5c3826' },
  { id: 2, label: 'Cocoa', hex: '#7a4c32' },
  { id: 3, label: 'Caramel', hex: '#b57a45' },
  { id: 4, label: 'Honey', hex: '#e5b963' },
  { id: 5, label: 'Silver', hex: '#d4dae6' },
  { id: 6, label: 'Sakura', hex: '#e79db8' },
  { id: 7, label: 'Periwinkle', hex: '#6c88d8' },
  { id: 8, label: 'Crimson', hex: '#a83c36' },
  { id: 9, label: 'Teal', hex: '#2f6f68' },
] as const

const MODULAR_FACES: readonly ModularPartOption[] = [
  { id: 0, label: 'Classic' },
  { id: 1, label: 'Bright Smile' },
  { id: 2, label: 'Rosy Blush' },
  { id: 3, label: 'Cool Calm' },
  { id: 4, label: 'Wink' },
  { id: 5, label: 'Happy Arcs' },
  { id: 6, label: 'Starry' },
  { id: 7, label: 'Sleepy' },
] as const

const MODULAR_SKIN_TONES: readonly ModularColorOption[] = [
  { id: 0, label: 'Porcelain', hex: '#fce0cc' },
  { id: 1, label: 'Peach', hex: '#f2c4a2' },
  { id: 2, label: 'Warm Sand', hex: '#e0a882' },
  { id: 3, label: 'Honey Tan', hex: '#c88a62' },
  { id: 4, label: 'Chestnut', hex: '#9d6442' },
  { id: 5, label: 'Deep Cocoa', hex: '#6f432c' },
] as const

const MODULAR_TOPS: readonly ModularPartOption[] = [
  { id: 0, label: 'Cozy Hoodie' },
  { id: 1, label: 'Knit Sweater' },
  { id: 2, label: 'Cardigan' },
  { id: 3, label: 'Jacket' },
  { id: 4, label: 'Striped Tee' },
  { id: 5, label: 'Shirt & Tie' },
  { id: 6, label: 'Overalls' },
  { id: 7, label: 'Dress' },
] as const

const MODULAR_CLOTHING_COLORS: readonly ModularColorOption[] = [
  { id: 0, label: 'Cloud', hex: '#e7ebf2' },
  { id: 1, label: 'Charcoal', hex: '#434a59' },
  { id: 2, label: 'Sage', hex: '#6ea684' },
  { id: 3, label: 'Sky Blue', hex: '#5f98d8' },
  { id: 4, label: 'Coral', hex: '#e67f6e' },
  { id: 5, label: 'Mustard', hex: '#e8b84b' },
  { id: 6, label: 'Lavender', hex: '#9e8fe0' },
  { id: 7, label: 'Navy', hex: '#384e7d' },
  { id: 8, label: 'Rose', hex: '#cc5b7b' },
  { id: 9, label: 'Mint', hex: '#4ea8a1' },
] as const

const MODULAR_BOTTOMS: readonly ModularPartOption[] = [
  { id: 0, label: 'Pants' },
  { id: 1, label: 'Jeans' },
  { id: 2, label: 'Shorts' },
  { id: 3, label: 'Pleated Skirt' },
  { id: 4, label: 'Long Skirt' },
] as const

const MODULAR_BOTTOM_COLORS: readonly ModularColorOption[] = [
  { id: 0, label: 'Slate Navy', hex: '#333d54' },
  { id: 1, label: 'Denim', hex: '#4c6b9c' },
  { id: 2, label: 'Khaki', hex: '#a89070' },
  { id: 3, label: 'Espresso', hex: '#473934' },
  { id: 4, label: 'Soft Gray', hex: '#8a92a1' },
  { id: 5, label: 'Charcoal', hex: '#2c2d34' },
  { id: 6, label: 'Cream', hex: '#ddd3be' },
  { id: 7, label: 'Plum', hex: '#5e4163' },
] as const

const MODULAR_ACCESSORIES: readonly ModularPartOption[] = [
  { id: 0, label: 'None' },
  { id: 1, label: 'Glasses' },
  { id: 2, label: 'Round Shades' },
  { id: 3, label: 'Cap' },
  { id: 4, label: 'Ribbon Bow' },
  { id: 5, label: 'Headphones' },
  { id: 6, label: 'Cat Ears' },
  { id: 7, label: 'Mini Crown' },
  { id: 8, label: 'Cozy Scarf' },
] as const

const DEFAULT_MODULAR_AVATAR: ModularAvatarConfig = {
  hair: 1,
  hairColor: 1,
  face: 0,
  skin: 1,
  top: 1,
  topColor: 0,
  bottom: 0,
  bottomColor: 4,
  accessory: 0,
}

const MODULAR_TEMPLATES: readonly ModularTemplate[] = [
  {
    id: 'campus-boy',
    label: 'Cozy Hoodie',
    config: {
      hair: 0,
      hairColor: 0,
      face: 0,
      skin: 1,
      top: 0,
      topColor: 0,
      bottom: 0,
      bottomColor: 0,
      accessory: 0,
    },
  },
  {
    id: 'forest-girl',
    label: 'Forest Long',
    config: {
      hair: 5,
      hairColor: 2,
      face: 1,
      skin: 1,
      top: 1,
      topColor: 2,
      bottom: 0,
      bottomColor: 3,
      accessory: 0,
    },
  },
  {
    id: 'sunny-scholar',
    label: 'Sunny Glasses',
    config: {
      hair: 12,
      hairColor: 0,
      face: 1,
      skin: 4,
      top: 0,
      topColor: 5,
      bottom: 1,
      bottomColor: 0,
      accessory: 1,
    },
  },
  {
    id: 'cap-runner',
    label: 'Cap Explorer',
    config: {
      hair: 1,
      hairColor: 0,
      face: 3,
      skin: 2,
      top: 0,
      topColor: 9,
      bottom: 0,
      bottomColor: 2,
      accessory: 3,
    },
  },
  {
    id: 'coral-bob',
    label: 'Coral Bob',
    config: {
      hair: 4,
      hairColor: 4,
      face: 2,
      skin: 0,
      top: 1,
      topColor: 4,
      bottom: 3,
      bottomColor: 1,
      accessory: 4,
    },
  },
  {
    id: 'lavender-buns',
    label: 'Lavender Buns',
    config: {
      hair: 8,
      hairColor: 0,
      face: 2,
      skin: 4,
      top: 0,
      topColor: 6,
      bottom: 0,
      bottomColor: 5,
      accessory: 0,
    },
  },
  {
    id: 'sky-cardigan',
    label: 'Sky Bun',
    config: {
      hair: 7,
      hairColor: 8,
      face: 1,
      skin: 1,
      top: 2,
      topColor: 3,
      bottom: 4,
      bottomColor: 3,
      accessory: 8,
    },
  },
  {
    id: 'silver-jacket',
    label: 'Silver Jacket',
    config: {
      hair: 1,
      hairColor: 5,
      face: 3,
      skin: 2,
      top: 5,
      topColor: 7,
      bottom: 0,
      bottomColor: 5,
      accessory: 5,
    },
  },
] as const

export {
  DEFAULT_MODULAR_AVATAR,
  MODULAR_ACCESSORIES,
  MODULAR_BOTTOMS,
  MODULAR_BOTTOM_COLORS,
  MODULAR_CLOTHING_COLORS,
  MODULAR_FACES,
  MODULAR_HAIRS,
  MODULAR_HAIR_COLORS,
  MODULAR_SKIN_TONES,
  MODULAR_TEMPLATES,
  MODULAR_TOPS,
}
export type { ModularAvatarConfig, ModularColorOption, ModularPartOption, ModularTemplate }
