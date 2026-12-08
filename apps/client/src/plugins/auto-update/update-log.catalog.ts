interface UpdateLogEntry {
  kind: 'feature' | 'fix'
  text: string
}

interface UpdateLogRelease {
  id: string
  date: string
  title: string
  entries: readonly UpdateLogEntry[]
}

const UPDATE_LOG: readonly UpdateLogRelease[] = [
  {
    id: 'gather-2026-12-effects-skills',
    date: '2026-12-08',
    title: 'Effects and skills made by your T3',
    entries: [
      {
        kind: 'feature',
        text: 'Type /ai and a short idea in the chat box. Your own T3 Code makes a lobby effect, and everyone online sees it. Link to T3 in Settings first. Each person gets one effect a minute.',
      },
      {
        kind: 'feature',
        text: 'Type /skill and a short idea to design a skill for Arena duels. Preview it, reroll or discard it, then save it. A saved skill starts a 10 minute wait before you can save another. Press 4 to cast it.',
      },
      {
        kind: 'feature',
        text: 'In the Arena you now see damage numbers and status icons above your character. Settings has an Effects panel to hide effects from others or reduce flashing.',
      },
    ],
  },
  {
    id: 'gather-2026-12-landscape',
    date: '2026-12-08',
    title: 'The whole page in landscape',
    entries: [
      {
        kind: 'feature',
        text: 'Choose Preview mode in Settings for extra dark borders in a floating window. Turn it off for Webpage mode; both keep the complete landscape page.',
      },
      {
        kind: 'fix',
        text: 'Gather stays in a centered 16:9 landscape frame on the web and in previews. Extra space becomes a dark border, keeping the map and chat row inside the page.',
      },
      {
        kind: 'fix',
        text: 'Settings, chat history and @ choices fit the available space above the chat input.',
      },
    ],
  },
  {
    id: 'gather-2026-12-lobby-layout',
    date: '2026-12-08',
    title: 'Clearer lobby and chat',
    entries: [
      {
        kind: 'fix',
        text: 'The lobby keeps its original scale on large screens and brings your character closer in compact views.',
      },
      {
        kind: 'fix',
        text: 'Chat now has its own row below the map. The map resizes with the available space, and Farm still hides chat completely.',
      },
    ],
  },
  {
    id: 'gather-2026-12-lobby',
    date: '2026-12-07',
    title: 'More room to play',
    entries: [
      {
        kind: 'feature',
        text: 'A single chat input opens history on focus. Type @ to choose everyone, a teammate, T3 or your agent.',
      },
      {
        kind: 'feature',
        text: 'Settings keeps your profile, themes, games and sign-out in one popup.',
      },
      {
        kind: 'feature',
        text: 'Dress your avatar with built-in actions or an optional custom action sheet. Copy the image prompt from your profile to create matching artwork.',
      },
      {
        kind: 'feature',
        text: 'Decorate My Base with furniture and backgrounds. Upload artwork at a workshop, and manage eight shared asset slots from your library.',
      },
      {
        kind: 'feature',
        text: 'Enter the southern arena for a shooting duel. Set your maximum HP in Settings before joining.',
      },
      {
        kind: 'feature',
        text: 'Farm adds cows, cats, a workshop, fishing collections and decorations. See recent visitors and crop theft when you return.',
      },
      {
        kind: 'feature',
        text: 'Unread feature and fix notes open when you arrive. Find them again in Settings.',
      },
      {
        kind: 'fix',
        text: 'Chat history closes when you move back to the map. Farm hides the Gather chat bar.',
      },
      {
        kind: 'fix',
        text: 'Farm scales its scene and tools together, keeps the barn clear of the status bar, and shows your farming activity in the lobby.',
      },
    ],
  },
]

export { UPDATE_LOG }
export type { UpdateLogEntry, UpdateLogRelease }
