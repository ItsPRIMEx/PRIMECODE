import type { ServerApi } from "@/runtime/server/api"


export const ProcessNameEntryKey = "process name"


export async function syncProcessName(api: ServerApi, sessionID: string, content: string | undefined) {
  const entries = api.experimental.session.instructions.entry

  if (!content?.trim()) {
    await entries.remove({ sessionID, key: ProcessNameEntryKey }).catch((error) => {
      console.warn("[process-name] failed to clear session instructions", error)
    })

    return
  }

  await entries.put({ sessionID, key: ProcessNameEntryKey, value: content }).catch((error) => {
    console.warn("[process-name] failed to write session instructions", error)
  })
}
