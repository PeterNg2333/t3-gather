import type { GameState } from './model/rules.reducer.ts'
import type { BilliardsRuntime } from './model/sync.dto.ts'
import { useBilliards } from './view/billiards.hooks.ts'
import type { CameraView } from './view/camera-3d.helper.ts'
import { OnlineBar } from './view/OnlineBar.tsx'
import { RulesPanel } from './view/RulesPanel.tsx'
import { Scoreboard, type SessionTab } from './view/Scoreboard.tsx'
import { ShotControls } from './view/ShotControls.tsx'
import { VIEW_TEXT } from './view/view-text.catalog.ts'
import './billiards.css'

const hintFor = (
  game: GameState,
  busy: boolean,
  tab: SessionTab,
  myOnlineSeat: 0 | 1 | null,
  mustCall: boolean,
  cameraView: CameraView,
): string | null => {
  if (busy) return VIEW_TEXT.rolling
  if (tab === 'online' && myOnlineSeat === null) return VIEW_TEXT.spectatorHint
  if (tab === 'online' && game.turn !== myOnlineSeat && game.phase !== 'over') {
    return VIEW_TEXT.waitTurnHint
  }
  if (game.phase === 'placing') {
    return game.foulZoneActive === 'kitchen' ? VIEW_TEXT.kitchenHint : VIEW_TEXT.placeHint
  }
  if (mustCall && game.calledPocket === null) return VIEW_TEXT.callHint
  if (game.phase === 'aiming') {
    return cameraView === '2d' ? VIEW_TEXT.aimHint2D : VIEW_TEXT.aimHint3D
  }
  return null
}

const readOnlyMessage = (
  isOnline: boolean,
  rulesEditable: boolean,
  status: string | undefined,
): string | null => {
  if (!isOnline || rulesEditable) return null
  if (status === 'playing') return 'Finish the current match before changing table rules.'
  return 'Only the table host can change online rules.'
}

const Billiards = (runtime: BilliardsRuntime) => {
  const {
    tab,
    roomId,
    setRoomId,
    game,
    activeRules,
    online,
    teammates,
    myOnlineSeat,
    cameraView,
    cycleCamera,
    clearance,
    jumpMeters,
    settings,
    canShoot,
    mustCall,
    rulesOpen,
    setRulesOpen,
    muted,
    toggleMute,
    shoot,
    selectTab,
    newRack,
    advanceRack,
    updateRules,
    invite,
    pointer,
    attachCanvas,
    busy,
  } = useBilliards(runtime)

  const isOnline = tab === 'online'
  const isOnlineHost = isOnline && online.room?.hostUid === runtime.me.uid
  const rulesEditable = !isOnline || (isOnlineHost && online.room?.status !== 'playing')
  const readOnlyReason = readOnlyMessage(isOnline, rulesEditable, online.room?.status)

  return (
    <section className="billiards" aria-label={VIEW_TEXT.title}>
      <Scoreboard
        tab={tab}
        game={game}
        cameraView={cameraView}
        muted={muted}
        onSelectTab={selectTab}
        onCycleCamera={cycleCamera}
        onNewRack={newRack}
        onNextRack={advanceRack}
        onOpenRules={() => setRulesOpen(true)}
        onToggleMute={toggleMute}
      />
      {isOnline && (
        <OnlineBar
          roomId={roomId}
          room={online.room}
          myUid={runtime.me.uid}
          teammates={teammates}
          busy={online.busy}
          error={online.error}
          onSelectRoom={setRoomId}
          onSit={online.sit}
          onLeave={online.leave}
          onStart={online.start}
          onNextRack={advanceRack}
          onReturnLobby={online.returnLobby}
          onInvite={invite}
        />
      )}
      <div className="billiards-body">
        <canvas
          ref={attachCanvas}
          className="billiards-table"
          aria-label="Pool table"
          onContextMenu={(event) => event.preventDefault()}
          onPointerDown={pointer.onPointerDown}
          onPointerMove={pointer.onPointerMove}
          onPointerUp={pointer.onPointerUp}
          onPointerCancel={pointer.onPointerCancel}
        />
        <ShotControls
          power={settings.power}
          pullPower={settings.pullPower}
          spin={settings.spin}
          elevation={settings.elevation}
          clearance={clearance}
          jumpMeters={jumpMeters}
          autoResetSpin={settings.autoResetSpin}
          fineAim={settings.fineAim}
          assist={settings.assist}
          maxAssist={activeRules.maxAssist}
          canShoot={canShoot}
          hint={hintFor(game, busy, tab, myOnlineSeat, mustCall, cameraView)}
          onPower={settings.setPower}
          onSpin={settings.setSpin}
          onElevation={settings.setElevation}
          onToggleJump={settings.toggleJump}
          onToggleAutoResetSpin={settings.toggleAutoResetSpin}
          onToggleFineAim={settings.toggleFineAim}
          onAssist={settings.setAssist}
          onNudge={settings.nudgeAim}
          onShoot={shoot}
        />
      </div>
      {rulesOpen && (
        <RulesPanel
          rules={activeRules}
          editable={rulesEditable}
          readOnlyReason={readOnlyReason}
          onChange={updateRules}
          onClose={() => setRulesOpen(false)}
        />
      )}
    </section>
  )
}

export default Billiards
