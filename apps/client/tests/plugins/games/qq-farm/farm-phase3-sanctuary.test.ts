import { createElement } from 'react'
import { describe, expect, test } from 'vitest'
import { toPartKey, type RoomView } from '@/kernel/sdk.ts'
import { applyFarmTransition } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import {
  farmActionUids,
  partitionFarmTransition,
} from '@/plugins/games/qq-farm/model/partition-transition.helper.ts'
import {
  APIARY_LEVELS,
  EXPEDITION_SATCHEL_CATALOG,
  EXPEDITION_ZONE_CATALOG,
  RELIC_IDS,
  SANCTUARY_LIMITS,
} from '@/plugins/games/qq-farm/model/sanctuary.catalog.ts'
import {
  activeFlowerPlotCount,
  apiaryStatus,
  canBlessWishingTree,
  crystalResonance,
  grantRelicToGallery,
  readSanctuaryState,
  relicStarsForDuplicates,
  resolveExpeditionLoot,
  rollRelicDrop,
  unlockedCompanions,
  wishRewardQuantity,
  wishStatus,
} from '@/plugins/games/qq-farm/model/sanctuary.helper.ts'
import { normalizeRoomState } from '@/plugins/games/qq-farm/model/save-migration.helper.ts'
import { FarmRoomStateSchema } from '@/plugins/games/qq-farm/model/state.dto.ts'
import {
  FarmPartSchema,
  type FarmBoard,
  type FarmPart,
} from '@/plugins/games/qq-farm/model/sync.dto.ts'
import { splitFarmPart } from '@/plugins/games/qq-farm/model/sync.helper.ts'
import { FARM_TOKEN_IDS } from '@/plugins/games/qq-farm/model/tokens.catalog.ts'
import { FarmHudBar } from '@/plugins/games/qq-farm/overlay/FarmHudBar.tsx'
import { FarmSanctuaryModal } from '@/plugins/games/qq-farm/overlay/FarmSanctuaryModal.tsx'
import { maxedPlayer } from './farm-capacity.fixture.ts'
import { act, dave, establishedRoom, stockOf } from './farm-overhaul.fixture.ts'
import { alice, BASE_TIME, bob, carol } from './farm.fixture.ts'
import { overlayFor, renderFarm } from './farm-ui.fixture.ts'

describe('pet expedition', () => {
  test('starter companion runs immediately, resolves deterministically and caps postcards at 12', () => {
    let room = establishedRoom()
    expect(unlockedCompanions(room.players[alice.uid])).toContain('starter-pup')

    const coinsBefore = room.players[alice.uid].coins
    room = act(
      room,
      {
        type: 'start-expedition',
        zoneId: 'meadow-trail',
        companion: 'starter-pup',
        satchelId: 'coin-pouch',
      },
      BASE_TIME,
      alice,
    )
    expect(room.players[alice.uid].coins).toBe(
      coinsBefore - EXPEDITION_SATCHEL_CATALOG['coin-pouch'].coinCost,
    )
    expect(() =>
      act(
        room,
        {
          type: 'start-expedition',
          zoneId: 'meadow-trail',
          companion: 'starter-pup',
          satchelId: 'coin-pouch',
        },
        BASE_TIME + 1000,
        alice,
      ),
    ).toThrow(/already out/)

    expect(() => act(room, { type: 'claim-expedition' }, BASE_TIME + 60_000, alice)).toThrow(
      /still traveling/,
    )

    const readyNow = BASE_TIME + EXPEDITION_ZONE_CATALOG['meadow-trail'].durationMs
    const first = applyFarmTransition(
      room,
      { type: 'claim-expedition' },
      { player: alice, now: readyNow },
    )
    const second = applyFarmTransition(
      room,
      { type: 'claim-expedition' },
      { player: alice, now: readyNow },
    )
    expect(first.state).toEqual(second.state)
    expect(first.feedback).toEqual(second.feedback)

    room = first.state
    expect(readSanctuaryState(room.players[alice.uid]).expedition.active).toBeNull()
    expect(readSanctuaryState(room.players[alice.uid]).expedition.postcards).toHaveLength(1)
    expect(() => act(room, { type: 'claim-expedition' }, readyNow + 1000, alice)).toThrow(
      /No pet expedition/,
    )

    let cursor = readyNow + 10_000
    for (let index = 0; index < 14; index += 1) {
      room = act(
        room,
        {
          type: 'start-expedition',
          zoneId: 'meadow-trail',
          companion: 'starter-pup',
          satchelId: 'coin-pouch',
        },
        cursor,
        alice,
      )
      cursor += EXPEDITION_ZONE_CATALOG['meadow-trail'].durationMs
      room = act(room, { type: 'claim-expedition' }, cursor, alice)
      cursor += 10_000
    }
    const after = readSanctuaryState(room.players[alice.uid]).expedition
    expect(after.completedCount).toBe(15)
    expect(after.postcards).toHaveLength(SANCTUARY_LIMITS.maxPostcards)
  })

  test('validates satchel stock, companion unlock and higher companion yield scaling', () => {
    let room = establishedRoom()
    room.players[alice.uid].coins = 50
    expect(() =>
      act(
        room,
        {
          type: 'start-expedition',
          zoneId: 'meadow-trail',
          companion: 'starter-pup',
          satchelId: 'coin-pouch',
        },
        BASE_TIME,
        alice,
      ),
    ).toThrow(/Need 150 coins/)

    expect(() =>
      act(
        room,
        {
          type: 'start-expedition',
          zoneId: 'meadow-trail',
          companion: 'panda-guard',
          satchelId: 'coin-pouch',
        },
        BASE_TIME,
        alice,
      ),
    ).toThrow(/Unlock this pet companion/)

    room.players[alice.uid].barn.radish = 3
    expect(() =>
      act(
        room,
        {
          type: 'start-expedition',
          zoneId: 'meadow-trail',
          companion: 'starter-pup',
          satchelId: 'crop-bento',
          cropId: 'radish',
        },
        BASE_TIME,
        alice,
      ),
    ).toThrow(/Need 5 harvested crops/)

    room.players[alice.uid].barn.radish = 10
    room = act(
      room,
      {
        type: 'start-expedition',
        zoneId: 'whispering-woods',
        companion: 'starter-pup',
        satchelId: 'crop-bento',
        cropId: 'radish',
      },
      BASE_TIME,
      alice,
    )
    expect(room.players[alice.uid].barn.radish).toBe(5)

    const pupLoot = resolveExpeditionLoot(
      room.players[alice.uid],
      {
        zoneId: 'starlight-ridge',
        companion: 'starter-pup',
        satchelId: 'honey-pack',
        startedAt: BASE_TIME,
        returnsAt: BASE_TIME + EXPEDITION_ZONE_CATALOG['starlight-ridge'].durationMs,
      },
      0,
    )
    const pandaLoot = resolveExpeditionLoot(
      room.players[alice.uid],
      {
        zoneId: 'starlight-ridge',
        companion: 'panda-guard',
        satchelId: 'honey-pack',
        startedAt: BASE_TIME,
        returnsAt: BASE_TIME + EXPEDITION_ZONE_CATALOG['starlight-ridge'].durationMs,
      },
      0,
    )
    expect(pandaLoot.pinecones).toBeGreaterThan(pupLoot.pinecones)
    expect(pandaLoot.seedId).toBeDefined()
  })
})

describe('wishing tree', () => {
  test('owner sets wish, teammate blessings accelerate & boost payout, and caps enforce cleanly', () => {
    let room = establishedRoom()
    room = act(room, { type: 'set-wish', wishId: 'pinecone-bundle' }, BASE_TIME, alice)
    expect(() =>
      act(room, { type: 'set-wish', wishId: 'fast-fertilizer' }, BASE_TIME + 1000, alice),
    ).toThrow(/already hanging/)
    expect(() => act(room, { type: 'claim-wish' }, BASE_TIME + 1000, alice)).toThrow(
      /still ripening/,
    )
    expect(() =>
      act(room, { type: 'bless-wishing-tree', ownerId: alice.uid }, BASE_TIME + 1000, alice),
    ).toThrow(/teammate/)

    expect(canBlessWishingTree(room.players[alice.uid], room.players[bob.uid], BASE_TIME)).toBe(
      true,
    )
    const bobCoinsBefore = room.players[bob.uid].coins
    room = act(room, { type: 'bless-wishing-tree', ownerId: alice.uid }, BASE_TIME + 2000, bob)
    expect(room.players[bob.uid].coins).toBe(
      bobCoinsBefore + SANCTUARY_LIMITS.wishBlessVisitorCoins,
    )
    expect(() =>
      act(room, { type: 'bless-wishing-tree', ownerId: alice.uid }, BASE_TIME + 3000, bob),
    ).toThrow(/already blessed/)

    room = act(room, { type: 'bless-wishing-tree', ownerId: alice.uid }, BASE_TIME + 4000, carol)
    room = act(room, { type: 'bless-wishing-tree', ownerId: alice.uid }, BASE_TIME + 5000, dave)

    const status = wishStatus(
      readSanctuaryState(room.players[alice.uid]).wishingTree,
      BASE_TIME + 6000,
    )
    expect(status.blessCount).toBe(3)
    expect(status.ready).toBe(true)
    expect(wishRewardQuantity('pinecone-bundle', 3)).toBe(11)

    const pineconesBefore = stockOf(room, alice.uid).mutation?.pinecones ?? 0
    room = act(room, { type: 'claim-wish' }, BASE_TIME + 7000, alice)
    expect(
      (stockOf(room, alice.uid).mutation?.pinecones ?? 0) - pineconesBefore,
    ).toBeGreaterThanOrEqual(11)
    expect(() => act(room, { type: 'claim-wish' }, BASE_TIME + 8000, alice)).toThrow(
      /already claimed/,
    )

    const nextDay = BASE_TIME + 86_400_000
    room = act(room, { type: 'set-wish', wishId: 'fast-fertilizer' }, nextDay, alice)
    expect(readSanctuaryState(room.players[alice.uid]).wishingTree.wishId).toBe('fast-fertilizer')
  })

  test('partitions visitor wish blessing across both player parts atomically', () => {
    let room = establishedRoom()
    room = act(room, { type: 'set-wish', wishId: 'mutation-catalyst' }, BASE_TIME, alice)
    const action = { type: 'bless-wishing-tree', ownerId: alice.uid } as const
    expect(farmActionUids(bob.uid, action)).toEqual([bob.uid, alice.uid])

    const parts = new Map<string, FarmPart>([
      [toPartKey(alice.uid), splitFarmPart(room.players[alice.uid]).state],
      [toPartKey(bob.uid), splitFarmPart(room.players[bob.uid]).state],
    ])
    const board: FarmBoard = { seats: { [alice.uid]: 0, [bob.uid]: 1 }, nextSeat: 2 }
    const view: RoomView<FarmBoard, FarmPart> = {
      board,
      part: (key) => parts.get(key) ?? null,
      balance: (uid, tokenId) => (tokenId === FARM_TOKEN_IDS.coins ? room.players[uid].coins : 0),
    }
    const { patch } = partitionFarmTransition(view, action, { player: bob, now: BASE_TIME + 1000 })
    expect(patch.parts?.has(toPartKey(alice.uid))).toBe(true)
    expect(patch.parts?.has(toPartKey(bob.uid))).toBe(true)
  })
})

describe('relic gallery and crystal resonance', () => {
  test('upgrades stars cleanly up to 5★, caps resonance bonuses, and boosts harvest + soil relic drops', () => {
    expect(relicStarsForDuplicates(0)).toBe(1)
    expect(relicStarsForDuplicates(1)).toBe(2)
    expect(relicStarsForDuplicates(3)).toBe(3)
    expect(relicStarsForDuplicates(6)).toBe(4)
    expect(relicStarsForDuplicates(10)).toBe(5)
    expect(relicStarsForDuplicates(50)).toBe(5)

    let room = establishedRoom()
    const stock = stockOf(room, alice.uid)
    stock.sanctuary = {
      gallery: { relics: {}, showcase: [] },
    }
    for (const id of RELIC_IDS) {
      for (let copy = 0; copy < 12; copy += 1) {
        grantRelicToGallery(stock.sanctuary.gallery!, id, BASE_TIME + copy)
      }
    }
    const maxedGrant = grantRelicToGallery(stock.sanctuary.gallery!, 'aurora-heart', BASE_TIME + 99)
    expect(maxedGrant.stars).toBe(5)
    expect(maxedGrant.maxedPinecones).toBeGreaterThan(0)

    for (let slot = 0; slot < 5; slot += 1) {
      room = act(
        room,
        { type: 'set-relic-showcase', slot, relicId: RELIC_IDS[RELIC_IDS.length - 1 - slot] },
        BASE_TIME + slot,
        alice,
      )
    }
    expect(readSanctuaryState(room.players[alice.uid]).gallery.showcase).toHaveLength(5)

    const resonance = crystalResonance(room.players[alice.uid])
    expect(resonance.xpBonus).toBeLessThanOrEqual(SANCTUARY_LIMITS.resonanceXpCap)
    expect(resonance.yieldBonus).toBeLessThanOrEqual(SANCTUARY_LIMITS.resonanceYieldCap)
    expect(resonance.mutationBonus).toBeLessThanOrEqual(SANCTUARY_LIMITS.resonanceMutationCap)
    expect(resonance.xpBonus).toBeGreaterThan(0)
    expect(resonance.yieldBonus).toBeGreaterThan(0)

    room = act(room, { type: 'set-relic-showcase', slot: 0, relicId: null }, BASE_TIME + 20, alice)
    expect(readSanctuaryState(room.players[alice.uid]).gallery.showcase).toHaveLength(4)

    expect(() =>
      act(room, { type: 'set-relic-showcase', slot: 9, relicId: 'aurora-heart' }, BASE_TIME, alice),
    ).toThrow(/valid relic showcase/)

    room.players[alice.uid].plots[0].soil = 'sapphire'
    room = act(room, { type: 'plant', plotIndex: 0, cropId: 'radish' }, BASE_TIME, alice)
    let relicHarvestNow = BASE_TIME + 12 * 3_600_000
    for (let step = 0; step < 40; step += 1) {
      const candidate = relicHarvestNow + step * 1000
      if (
        rollRelicDrop(
          SANCTUARY_LIMITS.sapphireRelicChance,
          `soil:${alice.uid}:${room.players[alice.uid].plots[0].id}:radish:1:${candidate}`,
          12,
        )
      ) {
        relicHarvestNow = candidate
        break
      }
    }
    const harvested = applyFarmTransition(
      room,
      { type: 'harvest', plotIndex: 0 },
      { player: alice, now: relicHarvestNow },
    )
    expect(harvested.feedback.relicId).toBeDefined()
    expect(harvested.feedback.harvests?.[0]?.quantity).toBeGreaterThan(10)
  })
})

describe('apiary / beehive', () => {
  test('builds with coins, scales with flower plots, collects honey/jelly within 999 cap and supports all sinks', () => {
    let room = establishedRoom()
    room.players[alice.uid].level = 60
    room.players[alice.uid].coins = 200_000

    expect(() => act(room, { type: 'collect-apiary' }, BASE_TIME, alice)).toThrow(
      /Build the Apiary/,
    )

    room = act(room, { type: 'upgrade-apiary' }, BASE_TIME, alice)
    expect(readSanctuaryState(room.players[alice.uid]).apiary.level).toBe(1)
    expect(room.players[alice.uid].coins).toBe(200_000 - APIARY_LEVELS[0].cost)

    const baseStatus = apiaryStatus(room.players[alice.uid], BASE_TIME)
    expect(baseStatus.activeFlowers).toBe(0)

    for (let index = 0; index < 3; index += 1) {
      room = act(
        room,
        { type: 'plant', plotIndex: index, cropId: 'daisy' },
        BASE_TIME + index,
        alice,
      )
    }
    expect(activeFlowerPlotCount(room.players[alice.uid])).toBe(3)
    const flowerStatus = apiaryStatus(room.players[alice.uid], BASE_TIME + 10)
    expect(flowerStatus.cycleMs).toBeLessThan(baseStatus.cycleMs)
    expect(flowerStatus.expectedHoney).toBe(baseStatus.expectedHoney + 1)
    expect(flowerStatus.royalJellyChance).toBeGreaterThan(baseStatus.royalJellyChance)

    expect(() => act(room, { type: 'collect-apiary' }, BASE_TIME + 60_000, alice)).toThrow(
      /still gathering/,
    )

    const readyNow = BASE_TIME + flowerStatus.cycleMs
    room = act(room, { type: 'collect-apiary' }, readyNow, alice)
    const collectedHoney = readSanctuaryState(room.players[alice.uid]).apiary.honey
    expect(collectedHoney).toBe(flowerStatus.expectedHoney)

    room = act(
      room,
      {
        type: 'start-expedition',
        zoneId: 'meadow-trail',
        companion: 'starter-pup',
        satchelId: 'honey-pack',
      },
      readyNow + 1000,
      alice,
    )
    expect(readSanctuaryState(room.players[alice.uid]).apiary.honey).toBe(collectedHoney - 2)

    stockOf(room, alice.uid).sanctuary!.apiary!.royalJelly = 2
    expect(() => act(room, { type: 'use-royal-jelly' }, readyNow + 1500, alice)).toThrow(
      /Plant a growing crop/,
    )
    room = act(room, { type: 'plant', plotIndex: 3, cropId: 'radish' }, readyNow + 1800, alice)
    const reducedBefore = room.players[alice.uid].plots[3].reducedMs
    room = act(room, { type: 'use-royal-jelly' }, readyNow + 2000, alice)
    expect(readSanctuaryState(room.players[alice.uid]).apiary.royalJelly).toBe(1)
    expect(room.players[alice.uid].plots[3].reducedMs).toBe(
      reducedBefore + SANCTUARY_LIMITS.royalJellyTrimMs,
    )

    const coinsBeforeSell = room.players[alice.uid].coins
    room = act(
      room,
      { type: 'sell-apiary-goods', item: 'royal-jelly', quantity: 1 },
      readyNow + 3000,
      alice,
    )
    expect(room.players[alice.uid].coins).toBe(
      coinsBeforeSell + SANCTUARY_LIMITS.royalJellySellPrice,
    )

    stockOf(room, alice.uid).sanctuary!.apiary!.honey = 999
    stockOf(room, alice.uid).sanctuary!.apiary!.royalJelly = 999
    expect(() =>
      act(room, { type: 'collect-apiary' }, readyNow + flowerStatus.cycleMs + 5000, alice),
    ).toThrow(/storage is full/)
  })
})

describe('legacy saves, schema bounds, partition size and UI rendering', () => {
  test('maxed Phase 3 player partition passes schema validation well under 65,536 bytes', () => {
    const farm = maxedPlayer(0)
    farm.production!.mutation = {
      pinecones: 9_999,
      catalysts: 999,
      giantCharms: 999,
      cropMutatedTotal: 1_000_000,
      variantCounts: { dewy: 999, giant: 999, golden: 999, rainbow: 999 },
      giantRecord: { species: 'unicorn', weightTenths: 500_000, at: BASE_TIME },
      dailyBlessDayKey: 20_000,
      dailyBlessCount: 10,
    }
    farm.production!.sanctuary = {
      expedition: {
        active: {
          zoneId: 'starlight-ridge',
          companion: 'panda-guard',
          satchelId: 'workshop-crate',
          startedAt: BASE_TIME,
          returnsAt: BASE_TIME + 12 * 3_600_000,
          productId: 'celestial-banquet',
        },
        completedCount: 1_000_000,
        postcards: Array.from({ length: SANCTUARY_LIMITS.maxPostcards }, (_, index) => ({
          id: `p-max-${index}`,
          at: BASE_TIME + index,
          zoneId: 'starlight-ridge' as const,
          companion: 'panda-guard' as const,
          satchelId: 'honey-pack' as const,
          pinecones: 99,
          coins: 9999,
          relicId: RELIC_IDS[index],
          seedId: 'treasure-bowl' as const,
          bonusItem: 'giant-charm' as const,
        })),
      },
      wishingTree: {
        dayKey: 20_000,
        wishId: 'mystery-seed-bag',
        wishSetAt: BASE_TIME,
        blessCount: 5,
        blessedBySeats: 2 ** 50 - 1,
        claimed: true,
        dailyBlessGivenDayKey: 20_000,
        dailyBlessGivenCount: 10,
      },
      gallery: {
        relics: Object.fromEntries(
          RELIC_IDS.map((id) => [id, { stars: 5, duplicates: 999, foundAt: BASE_TIME }]),
        ),
        showcase: [...RELIC_IDS.slice(0, 5)],
      },
      apiary: {
        level: 5,
        lastCollectedAt: BASE_TIME,
        honey: 999,
        royalJelly: 999,
      },
    }
    const part = splitFarmPart(farm).state
    expect(FarmPartSchema.safeParse(part).success).toBe(true)
    const serializedBytes = new TextEncoder().encode(JSON.stringify(part)).length
    expect(serializedBytes).toBeLessThan(35_000)
    expect(serializedBytes).toBeLessThan(65_536)
  })

  test('preserves legacy saves without sanctuary and rejects out-of-bounds sanctuary saves', () => {
    const room = establishedRoom()
    delete room.players[alice.uid].production?.sanctuary
    const normalized = normalizeRoomState(room, alice.uid, BASE_TIME)
    expect(FarmRoomStateSchema.safeParse(normalized).success).toBe(true)

    const invalid = structuredClone(room)
    invalid.players[alice.uid].production!.sanctuary = {
      apiary: { level: 6, lastCollectedAt: BASE_TIME, honey: 0, royalJelly: 0 },
    }
    expect(FarmRoomStateSchema.safeParse(invalid).success).toBe(false)

    const duplicateShowcase = structuredClone(room)
    duplicateShowcase.players[alice.uid].production!.sanctuary = {
      gallery: {
        relics: { 'aurora-heart': { stars: 1, duplicates: 0, foundAt: BASE_TIME } },
        showcase: ['aurora-heart', 'aurora-heart'],
      },
    }
    expect(FarmRoomStateSchema.safeParse(duplicateShowcase).success).toBe(false)
  })

  test('renders Sanctuary modal (own & visitor) and HUD pill cleanly in EN and TC', () => {
    let room = establishedRoom()
    room = act(room, { type: 'set-wish', wishId: 'pinecone-bundle' }, BASE_TIME, alice)
    for (const locale of ['en', 'tc'] as const) {
      const ownOverlay = overlayFor(room, { panel: 'sanctuary', locale, now: BASE_TIME })
      const ownModal = renderFarm(
        locale,
        createElement(FarmSanctuaryModal, { overlay: ownOverlay }),
      )
      expect(ownModal.html).not.toMatch(/NaN|undefined/)
      expect(ownModal.html).toContain('farm-sanctuary-section')

      const visitorOverlay = overlayFor(room, {
        panel: 'sanctuary',
        ownerId: alice.uid,
        actorId: bob.uid,
        locale,
        now: BASE_TIME,
      })
      const visitorModal = renderFarm(
        locale,
        createElement(FarmSanctuaryModal, { overlay: visitorOverlay }),
      )
      expect(visitorModal.html).not.toMatch(/NaN|undefined/)
      expect(visitorModal.html).toContain('data-wish="pinecone-bundle"')

      const hud = renderFarm(
        locale,
        createElement(FarmHudBar, {
          myFarm: ownOverlay.myFarm,
          viewedFarm: ownOverlay.viewedFarm,
          ownerName: alice.displayName,
          isOwnFarm: true,
          now: BASE_TIME,
          onOpenMenu: () => {},
          onOpenWeather: () => {},
          onOpenSanctuary: () => {},
        }),
      )
      expect(hud.html).toContain('farm-sanctuary-pill')
      expect(hud.html).not.toMatch(/NaN|undefined/)
    }
  })
})
