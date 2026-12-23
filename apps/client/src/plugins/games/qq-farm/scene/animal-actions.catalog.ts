import chicken from '../assets/actor-chicken-actions.webp?url'
import rabbit from '../assets/actor-rabbit-actions.webp?url'
import duck from '../assets/actor-duck-actions.webp?url'
import goose from '../assets/actor-goose-actions.webp?url'
import peacock from '../assets/actor-peacock-actions.webp?url'
import swan from '../assets/actor-swan-actions.webp?url'
import cow from '../assets/actor-cow-actions.webp?url'
import sheep from '../assets/actor-sheep-actions.webp?url'
import pig from '../assets/actor-pig-actions.webp?url'
import goat from '../assets/actor-goat-actions.webp?url'
import alpaca from '../assets/actor-alpaca-actions.webp?url'
import deer from '../assets/actor-deer-actions.webp?url'
import penguin from '../assets/actor-penguin-actions.webp?url'
import turkey from '../assets/actor-turkey-actions.webp?url'
import squirrel from '../assets/actor-squirrel-actions.webp?url'
import flamingo from '../assets/actor-flamingo-actions.webp?url'
import horse from '../assets/actor-horse-actions.webp?url'
import elephant from '../assets/actor-elephant-actions.webp?url'
import fox from '../assets/actor-fox-actions.webp?url'
import raccoon from '../assets/actor-raccoon-actions.webp?url'
import crane from '../assets/actor-crane-actions.webp?url'
import panda from '../assets/actor-panda-actions.webp?url'
import giraffe from '../assets/actor-giraffe-actions.webp?url'
import unicorn from '../assets/actor-unicorn-actions.webp?url'
import type { AnimalId } from '../model/types.ts'

const ANIMAL_ACTION_SHEETS: Readonly<Record<AnimalId, string>> = {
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

export { ANIMAL_ACTION_SHEETS }
