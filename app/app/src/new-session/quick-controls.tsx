import { Tooltip } from "@opencode/ui/tooltip"
import { Switch } from "@opencode/ui/switch"
import { Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { useSettings } from "@/settings/model"

/**
 * The home controls, rendered inside the composer tray next to the model and effort pickers rather than
 * in a row of their own. Usage resets automatically, so only the auto process name switch remains here.
 *
 * Never rendered on its own. The composer owns the row, the horizontal overflow and the shell-mode
 * hiding, so this returns bare controls and nothing that could resize the tray.
 */
export function ComposerHomeControls() {
  const language = useLanguage()
  const settings = useSettings()

  const autoProcessName = () => settings.processNames.autoApply()

  return (
    <Show when={settings.general.home().autoProcessName}>
      <div data-component="composer-home-controls" class="flex h-full shrink-0 items-center gap-1">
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
      </div>
    </Show>
  )
}
