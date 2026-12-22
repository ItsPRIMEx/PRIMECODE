import { Tooltip } from "@opencode/ui/tooltip"
import { Switch } from "@opencode/ui/switch"
import { Loader } from "@opencode/ui/loader"
import { Icon } from "@opencode/ui/icon"
import { createSignal, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { useSettings } from "@/settings/model"
import { createUsageResetControl } from "@/shell/usage-reset/control"

/**
 * The home controls, rendered inside the composer tray next to the model and effort pickers rather than
 * in a row of their own: a reset that unblocks you, and the two switches people flip most often. They
 * sit where the prompt is typed because that is where both problems show up.
 *
 * Never rendered on its own. The composer owns the row, the horizontal overflow and the shell-mode
 * hiding, so this returns bare controls and nothing that could resize the tray.
 */
export function ComposerHomeControls() {
  const language = useLanguage()
  const platform = usePlatform()
  const settings = useSettings()
  const reset = createUsageResetControl()
  const autoReset = createAutoReset()

  const autoProcessName = () => settings.processNames.autoApply()

  const home = () => settings.general.home()

  const size = () => (home().density === "compact" ? "h-6" : "h-7")

  const available = () =>
    (home().reset && reset.available()) ||
    (home().autoReset && Boolean(platform.getUsageAutoReset)) ||
    home().autoProcessName

  return (
    <Show when={available()}>
      <div data-component="composer-home-controls" class="flex h-full shrink-0 items-center gap-1">
        <Show when={home().reset && reset.available()}>
          <Tooltip placement="top" openDelay={600} value={language.t("home.quick.reset.tooltip")}>
            <button
              type="button"
              data-action="quick-reset-usage"
              aria-label={language.t("home.quick.reset")}
              disabled={reset.busy()}
              onClick={() => void reset.submit()}
              class={`flex shrink-0 items-center justify-center gap-1 rounded-full border border-v2-border-border-weak bg-v2-background-bg-base px-2.5 text-v2-text-text-base transition-all hover:border-v2-border-border-strong hover:bg-v2-overlay-simple-overlay-hover focus-visible:bg-v2-overlay-simple-overlay-hover focus-visible:text-v2-text-text-base focus-visible:outline-none disabled:pointer-events-none ${size()}`}
            >
              <Show when={!reset.busy()} fallback={<Loader width={12} height={12} />}>
                <Icon name="refresh" size="small" />
              </Show>
            </button>
          </Tooltip>
        </Show>

        <Show when={home().autoReset && Boolean(platform.getUsageAutoReset)}>
          <Tooltip placement="top" openDelay={600} value={language.t("home.quick.autoReset.tooltip")}>
            <Switch
              data-action="quick-auto-reset"
              appearance="compact"
              checked={autoReset.value()}
              onChange={(checked) => autoReset.select(checked)}
            >
              {language.t("home.quick.autoReset")}
            </Switch>
          </Tooltip>
        </Show>

        <Show when={home().autoProcessName}>
          <Tooltip placement="top" openDelay={600} value={language.t("home.quick.autoProcessName.tooltip")}>
            <Switch
              data-action="quick-auto-process-name"
              appearance="compact"
              checked={autoProcessName()}
              onChange={(checked) => settings.processNames.setAutoApply(checked)}
            >
              {language.t("home.quick.autoProcessName")}
            </Switch>
          </Tooltip>
        </Show>
      </div>
    </Show>
  )
}

/**
 * The automatic reset lives in the desktop store, not in the renderer settings file: the main process
 * reads it without a window. It is therefore read and written through the platform bridge, and written
 * optimistically so the switch never lags behind the click.
 */
function createAutoReset() {
  const platform = usePlatform()
  const [value, setValue] = createSignal(false)

  void (async () => {
    const current = await platform.getUsageAutoReset?.().catch(() => undefined)

    if (current === undefined) return

    setValue(current)
  })()

  return {
    value,
    select: (next: boolean) => {
      setValue(next)
      void platform.setUsageAutoReset?.(next)
    },
  }
}
