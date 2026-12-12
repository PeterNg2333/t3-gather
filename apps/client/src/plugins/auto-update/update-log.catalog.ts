interface UpdateLogEntry {
  kind: 'feature' | 'fix'
  text: string
}

interface UpdateLogRelease {
  id: string
  revision: number
  date: string
  title: string
  entries: readonly UpdateLogEntry[]
}

const UPDATE_LOG: readonly UpdateLogRelease[] = [
  {
    id: 'gather-2026-12-office-shortcuts',
    revision: 9,
    date: '2026-12-12',
    title: 'Office shortcuts',
    entries: [
      {
        kind: 'feature',
        text: 'Open your profile from your avatar. Ride has its own button. Shortcuts shows fire, water and snow. Use the wheel or keys 1–3 to select one. You can turn off wheel selection in the top right. Open Effects for your skill and saved effects. Keys 4–7 still work with the menu closed.',
      },
    ],
  },
  {
    id: 'gather-2026-12-saved-effects',
    revision: 8,
    date: '2026-12-12',
    title: 'Saved effects',
    entries: [
      {
        kind: 'feature',
        text: 'You can now keep up to three /ai effects in slots under the top bar. After an effect plays, pick a slot to save it in, or close the card to skip. If the slot already has an effect, the new one replaces it. Press 5, 6 or 7, or click a slot, to play a saved effect again for everyone. Replays use the same 60 second wait and daily limit as /ai. Saved effects stay on this browser.',
      },
    ],
  },
  {
    id: 'gather-2026-12-skill-button',
    revision: 7,
    date: '2026-12-09',
    title: 'Skill button',
    entries: [
      {
        kind: 'feature',
        text: 'Your saved skill now has a "4 Skill" button in the top bar. Hover over the button to read what the skill does. The button also shows the time until you can cast it again.',
      },
      {
        kind: 'feature',
        text: 'Skills are now fair by design. Every attack deals 15 damage per cast and every debuff deals 5, however you describe them. A bigger area or a longer range gives a longer cooldown, and a longer wind-up gives a shorter one.',
      },
      {
        kind: 'feature',
        text: "Defence and speed now have a cost. A shield or a guard makes you move slower while it lasts, and haste makes you take more damage. One skill cast also takes at most 40% of a player's HP.",
      },
    ],
  },
  {
    id: 'gather-2026-12-effect-shapes',
    revision: 6,
    date: '2026-12-09',
    title: 'New effect shapes',
    entries: [
      {
        kind: 'feature',
        text: 'Effects and skills can now use 37 new shapes, such as ground cracks, blade slashes, tornadoes, meteors, lightning, laser beams, ice spikes, shield domes, confetti, rainbows, rain clouds, music notes and coins. Any idea you type now finds a matching shape, and fewer effects start with a magic circle.',
      },
      {
        kind: 'feature',
        text: 'When you name an object that has no built-in picture, such as a pizza or a cat, your own T3 Code now draws a small pixel-art picture of it for the effect. Effects also show more clearly where they start and where they land.',
      },
    ],
  },
  {
    id: 'gather-2026-12-effects-skills',
    revision: 5,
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
    id: 'gather-2026-12-completion',
    revision: 4,
    date: '2026-12-08',
    title: 'More ways to make Gather yours',
    entries: [
      {
        kind: 'feature',
        text: 'Set a short personal status in your profile and share it with teammates.',
      },
      {
        kind: 'feature',
        text: 'Claim a daily decorating allowance in My Base to keep furnishing your room.',
      },
      { kind: 'feature', text: 'See what friends are doing on their farms from the lobby garden.' },
      {
        kind: 'feature',
        text: 'Enter dedicated Pasture and Workshop scenes to care for animals and manage production.',
      },
      {
        kind: 'fix',
        text: 'Your Farm summary appears once per page visit. Visiting friends hides their logs and owner-only tools.',
      },
      {
        kind: 'fix',
        text: 'Update notes appear automatically once per version for your account. Reopen history from Settings whenever you need it.',
      },
    ],
  },
  {
    id: 'gather-2026-12-landscape',
    revision: 3,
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
    revision: 2,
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
    revision: 1,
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
