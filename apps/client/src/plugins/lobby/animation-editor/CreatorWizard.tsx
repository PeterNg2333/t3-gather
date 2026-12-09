import type { KernelContext } from '@/kernel/sdk.ts'
import type { LobbyService } from '../lobby.service.ts'
import { useCreatorWizardController } from './creator-wizard.controller.ts'
import { CreatorWizardView } from './CreatorWizardView.tsx'

const CreatorWizard = ({
  uid,
  ctx,
  lobby,
  onClose,
}: {
  uid: string
  ctx: KernelContext
  lobby: LobbyService
  onClose(): void
}) => {
  const model = useCreatorWizardController({ uid, ctx, lobby, onClose })
  return <CreatorWizardView model={model} />
}

export { CreatorWizard }
