import { Icon } from "@opencode/ui/icon"
import { Loader } from "@opencode/ui/loader"
import { Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { useSettings } from "@/settings/model"
import { createUsageResetControl } from "./control"

/**
 * The corner control: one press asks the main process to start a reset. On Windows the app closes and a
 * console brings up the bundled relay and reopens Prime Code; a build without the relay, or a failure,
 * opens the dialog instead.
 */
export function UsageResetButton() {
  const language = useLanguage()
  const settings = useSettings()
  const reset = createUsageResetControl()

  return (
    <Show when={reset.available() && settings.general.home().corner}>
      <button
        type="button"
        data-component="usage-reset"
        aria-label={language.t("usageReset.tooltip")}
        title={language.t("usageReset.tooltip")}
        disabled={reset.busy()}
        onClick={() => void reset.submit()}
        class="absolute start-[11px] bottom-[10px] z-30 flex h-7 items-center gap-1.5 rounded-full border border-v2-border-border-base bg-v2-background-bg-base px-2.5 text-[12px] leading-4 font-[440] tracking-[-0.04px] text-v2-text-text-faint shadow-sm transition-colors hover:bg-v2-background-bg-layer-02 hover:text-v2-text-text-muted focus-visible:bg-v2-background-bg-layer-02 focus-visible:outline-none disabled:pointer-events-none"
      >
        <Show when={!reset.busy()} fallback={<Loader width={14} height={14} class="text-v2-text-text-faint" />}>
          <Icon name="refresh" size="small" />
        </Show>
        <span class="truncate">{language.t(reset.labelKey())}</span>
        <span aria-hidden="true" class="text-v2-text-text-faint/40">
          ·
        </span>
        <span class="truncate text-v2-text-text-faint/60">{language.t("usageReset.credit")}</span>
      </button>
    </Show>
  )
}
