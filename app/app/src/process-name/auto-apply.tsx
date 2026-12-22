import { createEffect } from "solid-js"
import { useServer } from "@/runtime/server/current"
import { useSettings } from "@/settings/model"
import { syncProcessName } from "./sync"

export function ProcessNameAutoApply(props: { sessionID: string }) {
  const settings = useSettings()
  const server = useServer()

  createEffect(() => {
    const autoApply = settings.processNames.autoApply()
    const pack = settings.processNames.active()
    const content = autoApply ? pack?.content : undefined

    void syncProcessName(server.ctx.sdk.api, props.sessionID, content)
  })

  return null
}
