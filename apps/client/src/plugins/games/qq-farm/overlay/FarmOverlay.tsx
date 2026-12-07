import type { GameOverlayProps } from '@/kernel/sdk.ts'
import { farmOwnerName } from '@/plugins/games/qq-farm/farm-snapshot.helper.ts'
import type { FarmChannel } from '@/plugins/games/qq-farm/channel.types.ts'
import {
  FARM_CANVAS,
  farmCanvasLayout,
} from '@/plugins/games/qq-farm/scene/canvas-layout.helper.ts'
import { FarmProductionPanels } from './FarmProductionPanels.tsx'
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
import './farm-canvas.css'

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
  const canvas = farmCanvasLayout(size.width, size.height)
  return (
    <FarmLocaleContext.Provider value={snapshot.locale}>
      <div
        ref={root}
        className="farm-ui"
        data-layout="landscape"
        data-compact={canvas.compact}
        lang={snapshot.locale === 'tc' ? 'zh-Hant' : 'en'}
      >
        <div
          className="farm-canvas"
          inert={panel.name !== null}
          style={{
            width: FARM_CANVAS.width,
            height: FARM_CANVAS.height,
            left: canvas.left,
            top: canvas.top,
            transform: `scale(${canvas.scale})`,
          }}
        >
          <FarmFieldControls
            key={snapshot.ownerId}
            snapshot={snapshot}
            now={now}
            {...FARM_CANVAS}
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
            onPasture={() => open('pasture')}
            onWorkshop={() => open('workshop')}
            onPond={() => open('pond')}
            onDecorations={() => open('decorations')}
            onDispatch={overlay.dispatch}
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
            onOpenShop={() => open('shop')}
            onOpenWorkshop={() => open('workshop')}
            onReturnHome={() => visit(runtime.me.uid)}
          />
        </div>
        <FarmNotices snapshot={snapshot} notice={notice} viewedFarm={viewedFarm} />
        <FarmActivityPanels runtime={runtime} overlay={overlay} />
        <FarmSocialPanels runtime={runtime} overlay={overlay} />
        <FarmUtilityPanels runtime={runtime} overlay={overlay} />
        <FarmProductionPanels overlay={overlay} />
      </div>
    </FarmLocaleContext.Provider>
  )
}
export { FarmOverlay }
export default FarmOverlay
