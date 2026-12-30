import type { FarmRuntime } from '../farm.sync.ts'
import type { CSSProperties } from 'react'
import { FARM_CHROME } from '../scene/production-layout.catalog.ts'
import { farmOwnerName } from '@/plugins/games/qq-farm/farm-snapshot.helper.ts'
import { farmText } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import { currentWeather } from '@/plugins/games/qq-farm/model/weather.helper.ts'
import {
  FARM_CANVAS,
  farmCanvasLayout,
} from '@/plugins/games/qq-farm/scene/canvas-layout.helper.ts'
import { FarmProductionPanels } from './FarmProductionPanels.tsx'
import { FarmProductionScene } from './FarmProductionScene.tsx'
import { FarmLocaleContext } from './locale.context.ts'
import { FarmFieldControls } from './FarmFieldControls.tsx'
import { FarmHudBar } from './FarmHudBar.tsx'
import { FarmToolDock } from './FarmToolDock.tsx'
import { FarmFriendRail } from './FarmFriendRail.tsx'
import { FarmHomeButton } from './FarmHomeButton.tsx'
import { FarmBuildings } from './FarmBuildings.tsx'
import { useFarmOverlay } from './farm-overlay.hooks.ts'
import { FarmNotices } from './FarmNotices.tsx'
import { FarmActivityPanels } from './FarmActivityPanels.tsx'
import { FarmSocialPanels } from './FarmSocialPanels.tsx'
import { FarmUtilityPanels } from './FarmUtilityPanels.tsx'
import './farm.css'
import './farm-canvas.css'
import './farm-production.css'

const isFarmOverlayBusy = (
  snapshot: {
    ready: boolean
    fieldReady: boolean
    entryReady: boolean
    busy: boolean
    statusTone: string
    statusMessage: string
  },
  loading: boolean,
): boolean => {
  if (loading && snapshot.statusTone === 'error' && snapshot.statusMessage.length > 0) return false
  return loading || !snapshot.entryReady || snapshot.busy
}

const resolveHudDomain = (name: string | null): 'farm' | 'pasture' | 'workshop' => {
  if (name === 'pasture') return 'pasture'
  if (name === 'workshop') return 'workshop'
  return 'farm'
}

const FarmOverlay = ({ runtime }: { runtime: FarmRuntime }) => {
  const overlay = useFarmOverlay(runtime)
  const { snapshot, teammates, panel, now, size, notice, root, myFarm, viewedFarm, own, open } =
    overlay
  const canvas = farmCanvasLayout(size.width, size.height)
  const chrome = FARM_CHROME[canvas.compact ? 'compact' : 'desktop']
  const production = panel.name === 'pasture' || panel.name === 'workshop'
  const loading = !snapshot.ready || !snapshot.fieldReady || size.width === 0
  const weather = currentWeather(now)
  return (
    <FarmLocaleContext.Provider value={snapshot.locale}>
      <div
        ref={root}
        className="farm-ui"
        role="group"
        aria-label={farmText(snapshot.locale, 'farmInterface')}
        aria-busy={isFarmOverlayBusy(snapshot, loading)}
        data-layout="landscape"
        data-compact={canvas.compact}
        data-small={FARM_CANVAS.width * canvas.scale < 520}
        style={
          {
            '--farm-inverse': 1 / canvas.scale,
            '--farm-hud-width': `${chrome.hudWidth}px`,
            '--farm-hud-height': `${chrome.hudHeight}px`,
            '--farm-tools-width': `${chrome.toolsWidth}px`,
            '--farm-tools-height': `${chrome.toolsHeight}px`,
          } as CSSProperties
        }
        lang={snapshot.locale === 'tc' ? 'zh-Hant' : 'en'}
      >
        <FarmNotices snapshot={snapshot} notice={notice} viewedFarm={viewedFarm} loading={loading}>
          {!loading && (
            <>
              <div
                className="farm-canvas"
                data-weather={weather.id}
                style={{
                  width: FARM_CANVAS.width,
                  height: FARM_CANVAS.height,
                  left: canvas.left,
                  top: canvas.top,
                  transform: `scale(${canvas.scale})`,
                }}
              >
                <i className="farm-weather-overlay" data-weather={weather.id} aria-hidden="true" />
                {production ? (
                  <FarmProductionScene
                    key={`${snapshot.ownerId}-${panel.name}`}
                    overlay={overlay}
                  />
                ) : (
                  <>
                    <FarmFieldControls
                      key={snapshot.ownerId}
                      snapshot={snapshot}
                      own={own}
                      now={now}
                      {...FARM_CANVAS}
                      displayScale={canvas.scale}
                      onInteract={(plotIndex) =>
                        runtime.channel.emit('farm:interact', { plotIndex })
                      }
                    />
                    <FarmBuildings
                      farm={viewedFarm}
                      own={own}
                      now={now}
                      scale={canvas.scale}
                      onMarket={() => open('shop')}
                      onBarn={() => open('barn')}
                      onDog={() => open('dog')}
                      onPasture={() => open('pasture')}
                      onWorkshop={() => open('workshop')}
                      onPond={() => open('pond')}
                      onDecorations={() => open('decorations')}
                      onBank={() => open('bank')}
                      onDispatch={overlay.dispatch}
                    />
                  </>
                )}
              </div>
              <div
                className="farm-chrome"
                style={{
                  left: canvas.left,
                  top: canvas.top,
                  right: 'auto',
                  bottom: 'auto',
                  width: FARM_CANVAS.width * canvas.scale,
                  height: FARM_CANVAS.height * canvas.scale,
                }}
              >
                <FarmHudBar
                  myFarm={myFarm}
                  viewedFarm={viewedFarm}
                  domain={resolveHudDomain(panel.name)}
                  ownerName={farmOwnerName(snapshot, teammates, runtime.me)}
                  isOwnFarm={own}
                  viewHasFarm={
                    snapshot.farmSeats === null
                      ? null
                      : Object.hasOwn(snapshot.farmSeats, snapshot.ownerId)
                  }
                  now={now}
                  onOpenMenu={() => open('menu')}
                  onOpenWeather={() => open('rat-shop')}
                  onOpenSanctuary={() => open('sanctuary')}
                />
                {!production && <FarmToolDock overlay={overlay} />}
              </div>
              <FarmFriendRail overlay={overlay} me={runtime.me.uid} />
              <FarmHomeButton overlay={overlay} me={runtime.me.uid} />
              <FarmActivityPanels runtime={runtime} overlay={overlay} />
              <FarmSocialPanels runtime={runtime} overlay={overlay} />
              <FarmUtilityPanels runtime={runtime} overlay={overlay} />
              <FarmProductionPanels overlay={overlay} />
            </>
          )}
        </FarmNotices>
      </div>
    </FarmLocaleContext.Provider>
  )
}
export { FarmOverlay }
export default FarmOverlay
