import {
  ASSET_QUOTA,
  ASSET_SLOT_IDS,
  AssetSlotSchema,
  type AssetLibraryDoc,
  type AssetSlot,
  type AssetSlotId,
} from '@/shared/data/asset-library.dto.ts'

const emptyAssetLibrary = (): AssetLibraryDoc => ({ slots: {}, updatedAt: 0 })
const resolveAsset = (
  library: AssetLibraryDoc | null | undefined,
  assetId: string | undefined,
): AssetSlot | undefined =>
  assetId ? Object.values(library?.slots ?? {}).find((asset) => asset?.id === assetId) : undefined
const assetUsage = (library: AssetLibraryDoc) => ({
  count: Object.keys(library.slots).length,
  bytes: Object.values(library.slots).reduce(
    (total, asset) => total + (asset?.imageUrl.length ?? 0),
    0,
  ),
})
const addAsset = (library: AssetLibraryDoc, asset: AssetSlot, now: number) => {
  const validated = AssetSlotSchema.parse(asset)
  const slotId = ASSET_SLOT_IDS.find((id) => !library.slots[id])
  if (!slotId)
    throw new Error(`Your ${ASSET_QUOTA.count} asset slots are full. Delete an old asset first.`)
  return { slotId, library: { slots: { ...library.slots, [slotId]: validated }, updatedAt: now } }
}
const removeAsset = (
  library: AssetLibraryDoc,
  slotId: AssetSlotId,
  now: number,
): AssetLibraryDoc => {
  const slots = { ...library.slots }
  delete slots[slotId]
  return { slots, updatedAt: now }
}

export { emptyAssetLibrary, assetUsage, addAsset, removeAsset, resolveAsset }
