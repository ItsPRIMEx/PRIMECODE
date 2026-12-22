import { Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { SettingsRow } from "@/settings/row"
import { useAccount } from "./context"

/** Desktop only: the lock screen is the only way in, so signing out from settings is the way back. */
export function AccountSetting() {
  const platform = usePlatform()
  const account = useAccount()
  const language = useLanguage()

  const description = () => {
    const state = account.state()
    if (state.type === "active") {
      if (state.user.lifetime) return language.t("account.row.lifetime")
      if (state.user.remainingSeconds !== null)
        return language.t("account.row.remaining", { time: duration(state.user.remainingSeconds) })
      return language.t("account.row.description")
    }
    return language.t("account.row.signedOut")
  }

  return (
    <Show when={platform.platform === "desktop"}>
      <SettingsRow title={language.t("account.row.title")} description={description()}>
        <Show when={account.state().type !== "signed_out"}>
          <button
            type="button"
            class="rounded-sm border border-v2-border-border-strong px-2.5 py-1 text-11-medium text-v2-text-text-base hover:bg-v2-overlay-simple-overlay-hover"
            onClick={() => account.signOut()}
          >
            {language.t("account.signOut")}
          </button>
        </Show>
      </SettingsRow>
    </Show>
  )
}

function duration(seconds: number) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (hours <= 0) return `${minutes}m`
  return `${hours}h ${minutes}m`
}
