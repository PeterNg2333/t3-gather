import type { GameOverlayProps } from '@/kernel/sdk.ts'
import { farmOwnerName } from '@/plugins/games/qq-farm/farm-snapshot.helper.ts'
import type { FarmChannel } from '@/plugins/games/qq-farm/channel.types.ts'
import { isLandscapeFarm } from '@/plugins/games/qq-farm/scene/field-layout.helper.ts'
import { FarmLocaleContext } from './locale.context.ts'
import { FarmFieldControls } from './FarmFieldControls.tsx'
import { FarmHudBar } from './FarmHudBar.tsx'
import { FarmToolDock } from './FarmToolDock.tsx'
import { FarmBuildings } from './FarmBuildings.tsx'
import { useFarmOverlay } from './farm-overlay.hooks.ts'
import { FarmNotices } from './FarmNotices.tsx'
import { FarmActivityPanels } from './FarmActivityPanels.tsx'
import { FarmSocialPanels } from './FarmSocialPanels.tsx'
import { FarmUtilityPanels } from './FarmUtilityPanels.tsx'
import './farm.css'

const FarmOverlay = ({ runtime }: GameOverlayProps<FarmChannel>) => {
  const overlay = useFarmOverlay(runtime)
  const {
    snapshot,
    teammates,
    panel,
    now,
    size,
    notice,
    root,
    myFarm,
    viewedFarm,
    own,
    open,
    selectTool,
    visit,
  } = overlay
  return (
    <FarmLocaleContext.Provider value={snapshot.locale}>
      <div
        ref={root}
        className="farm-ui"
        data-layout={isLandscapeFarm(size.width, size.height) ? 'landscape' : 'stacked'}
        lang={snapshot.locale === 'tc' ? 'zh-Hant' : 'en'}
      >
        <div inert={panel.name !== null}>
          <FarmFieldControls
            key={snapshot.ownerId}
            snapshot={snapshot}
            now={now}
            {...size}
            onInteract={(plotIndex) => runtime.channel.emit('farm:interact', { plotIndex })}
          />
          <FarmHudBar
            myFarm={myFarm}
            viewedFarm={viewedFarm}
            ownerName={farmOwnerName(snapshot, teammates, runtime.me)}
            isOwnFarm={own}
            onOpenMenu={() => open('menu')}
            onOpenRewards={() => open('rewards')}
          />
          <FarmBuildings
            farm={viewedFarm}
            own={own}
            now={now}
            onMarket={() => open('shop')}
            onBarn={() => open('barn')}
            onDog={() => open('dog')}
          />
          <FarmToolDock
            myFarm={myFarm}
            isOwnFarm={own}
            selectedTool={snapshot.selectedTool}
            selectedSeed={snapshot.selectedSeed}
            onSelectTool={selectTool}
            onOpenSeeds={() => open('seeds')}
            onOpenTools={() => open('tools')}
            onOpenFriends={() => open('friends')}
            onReturnHome={() => visit(runtime.me.uid)}
          />
        </div>
        <FarmNotices snapshot={snapshot} notice={notice} viewedFarm={viewedFarm} />
        <FarmActivityPanels runtime={runtime} overlay={overlay} />
        <FarmSocialPanels runtime={runtime} overlay={overlay} />
        <FarmUtilityPanels runtime={runtime} overlay={overlay} />
      </div>
    </FarmLocaleContext.Provider>
  )
}
export { FarmOverlay }
export default FarmOverlay
