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
}

export { ANIMAL_WALK_SHEETS, ANIMAL_VISUAL_SIZES }
