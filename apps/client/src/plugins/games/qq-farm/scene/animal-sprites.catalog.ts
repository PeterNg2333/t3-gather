import chicken from '../assets/actor-chicken-walk.webp?url'
import rabbit from '../assets/actor-rabbit-walk.webp?url'
import duck from '../assets/actor-duck-walk.webp?url'
import goose from '../assets/actor-goose-walk.webp?url'
import peacock from '../assets/actor-peacock-walk.webp?url'
import swan from '../assets/actor-swan-walk.webp?url'
import cow from '../assets/actor-cow-walk.webp?url'
import sheep from '../assets/actor-sheep-walk.webp?url'
import pig from '../assets/actor-pig-walk.webp?url'
import goat from '../assets/actor-goat-walk.webp?url'
import alpaca from '../assets/actor-alpaca-walk.webp?url'
import deer from '../assets/actor-deer-walk.webp?url'
import penguin from '../assets/actor-penguin-walk.webp?url'
import turkey from '../assets/actor-turkey-walk.webp?url'
import squirrel from '../assets/actor-squirrel-walk.webp?url'
import flamingo from '../assets/actor-flamingo-walk.webp?url'
import horse from '../assets/actor-horse-walk.webp?url'
import elephant from '../assets/actor-elephant-walk.webp?url'
import fox from '../assets/actor-fox-walk.webp?url'
import raccoon from '../assets/actor-raccoon-walk.webp?url'
import crane from '../assets/actor-crane-walk.webp?url'
import panda from '../assets/actor-panda-walk.webp?url'
import giraffe from '../assets/actor-giraffe-walk.webp?url'
import unicorn from '../assets/actor-unicorn-walk.webp?url'
import type { AnimalId } from '../model/types.ts'

const ANIMAL_WALK_SHEETS: Readonly<Record<AnimalId, string>> = {
  chicken,
  rabbit,
  duck,
  goose,
  peacock,
  swan,
  cow,
  sheep,
  pig,
  goat,
  alpaca,
  deer,
  penguin,
  turkey,
  squirrel,
  flamingo,
  horse,
  elephant,
  fox,
  raccoon,
  crane,
  panda,
  giraffe,
  unicorn,
}

const ANIMAL_VISUAL_SIZES: Readonly<Record<AnimalId, number>> = {
  chicken: 58,
  rabbit: 54,
  duck: 62,
  goose: 76,
  peacock: 92,
  swan: 82,
  cow: 110,
  sheep: 88,
  pig: 84,
  goat: 92,
  alpaca: 104,
  deer: 106,
  penguin: 64,
  turkey: 76,
  squirrel: 54,
  flamingo: 92,
  horse: 116,
  elephant: 128,
  fox: 66,
  raccoon: 62,
  crane: 90,
  panda: 108,
  giraffe: 122,
  unicorn: 118,
}

interface AnimalGrounding {
  walkFoot: number
  actionFeet: readonly [number, number, number, number]
  shadowWidth: number
}

const ANIMAL_GROUNDING: Readonly<Record<AnimalId, AnimalGrounding>> = {
  chicken: { walkFoot: 0.078, actionFeet: [0.113, 0.129, 0.121, 0.109], shadowWidth: 0.52 },
  rabbit: { walkFoot: 0.078, actionFeet: [0.129, 0.129, 0.129, 0.125], shadowWidth: 0.62 },
  duck: { walkFoot: 0.078, actionFeet: [0.172, 0.191, 0.168, 0.156], shadowWidth: 0.56 },
  goose: { walkFoot: 0.078, actionFeet: [0.148, 0.176, 0.172, 0.148], shadowWidth: 0.52 },
  peacock: { walkFoot: 0.078, actionFeet: [0.219, 0.234, 0.207, 0.191], shadowWidth: 0.66 },
  swan: { walkFoot: 0.078, actionFeet: [0.199, 0.23, 0.191, 0.16], shadowWidth: 0.58 },
  cow: { walkFoot: 0.078, actionFeet: [0.113, 0.129, 0.117, 0.113], shadowWidth: 0.72 },
  sheep: { walkFoot: 0.078, actionFeet: [0.148, 0.176, 0.148, 0.141], shadowWidth: 0.72 },
  pig: { walkFoot: 0.078, actionFeet: [0.18, 0.195, 0.184, 0.184], shadowWidth: 0.74 },
  goat: { walkFoot: 0.078, actionFeet: [0.164, 0.176, 0.164, 0.152], shadowWidth: 0.7 },
  alpaca: { walkFoot: 0.078, actionFeet: [0.172, 0.188, 0.168, 0.156], shadowWidth: 0.64 },
  deer: { walkFoot: 0.078, actionFeet: [0.18, 0.195, 0.184, 0.168], shadowWidth: 0.62 },
  penguin: { walkFoot: 0.137, actionFeet: [0.113, 0.09, 0.098, 0.098], shadowWidth: 0.5 },
  turkey: { walkFoot: 0.172, actionFeet: [0.102, 0.129, 0.094, 0.09], shadowWidth: 0.62 },
  squirrel: { walkFoot: 0.199, actionFeet: [0.137, 0.133, 0.141, 0.137], shadowWidth: 0.6 },
  flamingo: { walkFoot: 0.188, actionFeet: [0.121, 0.121, 0.113, 0.109], shadowWidth: 0.46 },
  horse: { walkFoot: 0.227, actionFeet: [0.145, 0.16, 0.148, 0.148], shadowWidth: 0.64 },
  elephant: { walkFoot: 0.27, actionFeet: [0.184, 0.195, 0.168, 0.191], shadowWidth: 0.76 },
  fox: { walkFoot: 0.086, actionFeet: [0.086, 0.086, 0.086, 0.086], shadowWidth: 0.62 },
  raccoon: { walkFoot: 0.086, actionFeet: [0.086, 0.086, 0.086, 0.086], shadowWidth: 0.62 },
  crane: { walkFoot: 0.086, actionFeet: [0.086, 0.086, 0.086, 0.086], shadowWidth: 0.48 },
  panda: { walkFoot: 0.086, actionFeet: [0.086, 0.086, 0.086, 0.086], shadowWidth: 0.72 },
  giraffe: { walkFoot: 0.086, actionFeet: [0.086, 0.086, 0.086, 0.086], shadowWidth: 0.56 },
  unicorn: { walkFoot: 0.086, actionFeet: [0.086, 0.086, 0.086, 0.086], shadowWidth: 0.66 },
}

export { ANIMAL_WALK_SHEETS, ANIMAL_VISUAL_SIZES, ANIMAL_GROUNDING }
export type { AnimalGrounding }
