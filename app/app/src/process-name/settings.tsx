import { Button } from "@opencode/ui/button"
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { Loader } from "@opencode/ui/loader"
import { Switch } from "@opencode/ui/switch"
import { Textarea } from "@opencode/ui/textarea"
import { TextInput } from "@opencode/ui/text-input"
import { useDialog } from "@opencode/ui/context/dialog"
import { createSignal, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { storedToken } from "@/account/session"
import { fetchPrompt, searchPrompts, submitPrompt, type HubFilter, type HubItem } from "@/process-name/hub"
import { useLanguage } from "@/runtime/i18n/language"
import { SettingsList } from "@/settings/list"
import { useSettings, type ProcessName } from "@/settings/model"
import { SettingsRow } from "@/settings/row"
import "@/settings/settings.css"

export const SettingsProcessNames = () => {
  const language = useLanguage()
  const settings = useSettings()
  const dialog = useDialog()

  const openEditor = (pack?: ProcessName) => {
    void dialog.push(() => <ProcessNameDialog pack={pack} />)
  }

  const preview = (pack: ProcessName) => {
    const firstLine =
      pack.content
        .split("\n")
        .find((line) => line.trim())
        ?.trim() ?? ""

    return firstLine.length > 120 ? `${firstLine.slice(0, 120)}…` : firstLine
  }

  return (
    <>
      <div class="settings-tab-header">
        <div class="settings-tab-header-row">
          <div class="flex flex-col gap-1">
            <h2 class="settings-tab-title">{language.t("settings.processNames.title")}</h2>
            <span class="text-11-regular text-v2-text-text-muted">{language.t("settings.processNames.description")}</span>
          </div>
          <div class="settings-tab-header-actions">
            <Button size="small" variant="outline" icon="plus" onClick={() => openEditor()}>
              {language.t("settings.processNames.add")}
            </Button>
          </div>
        </div>
      </div>

      <div class="settings-tab-body">
        <div class="settings-section">
          <SettingsList>
            <SettingsRow
              title={language.t("settings.processNames.autoApply.title")}
              description={language.t("settings.processNames.autoApply.description")}
            >
              <div data-action="settings-process-name-auto-apply">
                <Switch
                  checked={settings.processNames.autoApply()}
                  onChange={(checked) => settings.processNames.setAutoApply(checked)}
                />
              </div>
            </SettingsRow>
          </SettingsList>
        </div>

        <div class="settings-section">
          <div class="settings-section-title">{language.t("settings.processNames.section.packs")}</div>
          <Show
            when={settings.processNames.packs().length > 0}
            fallback={
              <div class="settings-section-stack">
                <p class="text-12-regular text-v2-text-text-muted">{language.t("settings.processNames.empty")}</p>
              </div>
            }
          >
            <SettingsList>
              <For each={settings.processNames.packs()}>
                {(pack) => {
                  const active = () => settings.processNames.activeID() === pack.id

                  return (
                    <SettingsRow title={pack.name} description={preview(pack)}>
                      <div class="flex items-center gap-1">
                        <Show when={active()}>
                          <span class="text-11-medium text-v2-text-text-muted">
                            {language.t("settings.processNames.active")}
                          </span>
                        </Show>
                        <Show when={!active()}>
                          <Button size="small" variant="ghost" onClick={() => settings.processNames.setActive(pack.id)}>
                            {language.t("settings.processNames.use")}
                          </Button>
                        </Show>
                        <Button
                          size="small"
                          variant="ghost"
                          icon="edit"
                          aria-label={language.t("settings.processNames.edit")}
                          onClick={() => openEditor(pack)}
                        />
                        <Button
                          size="small"
                          variant="ghost-danger"
                          icon="trash"
                          aria-label={language.t("settings.processNames.delete")}
                          onClick={() => settings.processNames.remove(pack.id)}
                        />
                      </div>
                    </SettingsRow>
                  )
                }}
              </For>
            </SettingsList>
          </Show>
        </div>

        <HubSection />
      </div>
    </>
  )
}

const Filters = [
  { value: "", label: "settings.processNames.hub.filter.all" },
  { value: "safe", label: "settings.processNames.hub.filter.safe" },
  { value: "not_checked", label: "settings.processNames.hub.filter.unchecked" },
] as const satisfies ReadonlyArray<{ value: HubFilter; label: string }>

/**
 * The hub list. A row carries only its metadata, so the prompt body is read on Add and stored as a
 * local pack — after that the row behaves like anything written here, including auto-apply.
 */
function HubSection() {
  const language = useLanguage()
  const settings = useSettings()
  const dialog = useDialog()
  const [hub, setHub] = createStore<{
    phase: "idle" | "searching" | "ready" | "failed"
    query: string
    filter: HubFilter
    items: HubItem[]
    total: number
    notice: string
    pending: number | undefined
  }>({ phase: "idle", query: "", filter: "", items: [], total: 0, notice: "", pending: undefined })

  let controller: AbortController | undefined

  const run = async () => {
    controller?.abort()
    const current = new AbortController()
    controller = current
    setHub({ phase: "searching", notice: "" })

    const result = await searchPrompts(hub.query.trim(), hub.filter, current.signal)
    if (current.signal.aborted) return

    if (result.kind === "ok") {
      setHub({ phase: "ready", items: result.items, total: result.total })
      return
    }

    setHub({
      phase: "failed",
      items: [],
      total: 0,
      notice: language.t(result.kind === "rate_limited" ? "settings.processNames.hub.rate" : "settings.processNames.hub.failed"),
    })
  }

  const add = async (item: HubItem) => {
    setHub({ pending: item.id, notice: "" })

    const result = await fetchPrompt(item.id)

    setHub("pending", undefined)

    if (result.kind === "ok") {
      settings.processNames.add({ name: item.title, content: result.content })
      setHub("notice", language.t("settings.processNames.hub.added"))
      return
    }

    setHub(
      "notice",
      language.t(result.kind === "missing" ? "settings.processNames.hub.missing" : "settings.processNames.hub.failed"),
    )
  }

  return (
    <div class="settings-section">
      <div class="settings-section-title">{language.t("settings.processNames.hub.title")}</div>
      <div class="settings-section-stack">
        <p class="text-12-regular text-v2-text-text-muted">{language.t("settings.processNames.hub.description")}</p>

        <div class="flex items-center gap-2">
          <div class="flex-1">
            <TextInput
              value={hub.query}
              placeholder={language.t("settings.processNames.hub.search.placeholder")}
              onInput={(event) => setHub("query", event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void run()
              }}
            />
          </div>
          <Button size="small" variant="outline" disabled={hub.phase === "searching"} onClick={() => void run()}>
            {language.t("settings.processNames.hub.search.action")}
          </Button>
          <Button size="small" variant="ghost" onClick={() => dialog.push(() => <PublishDialog onSent={(notice) => setHub("notice", notice)} />)}>
            {language.t("settings.processNames.hub.publish")}
          </Button>
        </div>

        <div class="flex items-center gap-1">
          <For each={Filters}>
            {(filter) => (
              <Button
                size="small"
                variant={hub.filter === filter.value ? "contrast" : "ghost"}
                onClick={() => {
                  setHub("filter", filter.value)
                  if (hub.phase !== "idle") void run()
                }}
              >
                {language.t(filter.label)}
              </Button>
            )}
          </For>
        </div>

        <Show when={hub.phase === "searching"}>
          <div class="flex items-center gap-2">
            <Loader />
          </div>
        </Show>

        <Show when={hub.notice}>
          <p class="text-12-regular text-v2-text-text-muted">{hub.notice}</p>
        </Show>

        <Show when={hub.phase === "ready"}>
          <Show
            when={hub.items.length > 0}
            fallback={<p class="text-12-regular text-v2-text-text-muted">{language.t("settings.processNames.hub.empty")}</p>}
          >
            <SettingsList>
              <For each={hub.items}>
                {(item) => (
                  <SettingsRow title={item.title} description={describe(item)}>
                    <div class="flex items-center gap-2">
                      <Show when={hub.pending === item.id}>
                        <Loader />
                      </Show>
                      <Button
                        size="small"
                        variant="ghost"
                        disabled={hub.pending !== undefined}
                        onClick={() => void add(item)}
                      >
                        {language.t("settings.processNames.hub.add")}
                      </Button>
                    </div>
                  </SettingsRow>
                )}
              </For>
            </SettingsList>
          </Show>
        </Show>
      </div>
    </div>
  )
}

/** One line of metadata per row: who wrote it, what it targets, and how many people opened it. */
function describe(item: HubItem) {
  const language = useLanguage()
  const parts = [
    item.models.join(", "),
    item.author ? language.t("settings.processNames.hub.author", { author: item.author }) : "",
  ]

  return [...parts.filter(Boolean), language.plural("settings.processNames.hub.views", item.views)].join(" · ")
}

/**
 * Publishing reads the stored token at send time rather than at open, so a sign-in completed in
 * another window is picked up without reopening the dialog.
 */
function PublishDialog(props: { onSent: (notice: string) => void }) {
  const language = useLanguage()
  const dialog = useDialog()
  const [form, setForm] = createStore<{
    title: string
    models: string
    content: string
    phase: "idle" | "sending" | "failed"
    error: string
  }>({ title: "", models: "", content: "", phase: "idle", error: "" })

  const valid = () => form.title.trim().length > 0 && form.content.trim().length > 0

  const send = async () => {
    if (!valid() || form.phase === "sending") return
    setForm({ phase: "sending", error: "" })

    const result = await submitPrompt(
      { title: form.title.trim(), models: form.models.trim(), content: form.content },
      storedToken(),
    )

    if (result.kind === "ok") {
      props.onSent(language.t("settings.processNames.hub.submitted"))
      dialog.close()
      return
    }

    setForm({
      phase: "failed",
      error:
        result.kind === "signed_out"
          ? language.t("settings.processNames.hub.signedOut")
          : result.kind === "rate_limited"
            ? language.t("settings.processNames.hub.rate")
            : result.kind === "invalid" && result.error
              ? language.t("settings.processNames.hub.rejectedDetail", { detail: result.error })
              : result.kind === "invalid"
                ? language.t("settings.processNames.hub.rejected")
                : language.t("settings.processNames.hub.failed"),
    })
  }

  return (
    <Dialog size="large" class="process-name-dialog">
      <DialogHeader>
        <DialogTitleGroup
          title={language.t("settings.processNames.hub.publish.title")}
          description={language.t("settings.processNames.hub.publish.description")}
        />
      </DialogHeader>
      <DialogBody>
        <div class="flex flex-col gap-4">
          <label class="flex flex-col gap-1">
            <span class="text-12-medium">{language.t("settings.processNames.field.name")}</span>
            <TextInput
              value={form.title}
              placeholder={language.t("settings.processNames.field.name.placeholder")}
              onInput={(event) => setForm("title", event.currentTarget.value)}
            />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-12-medium">{language.t("settings.processNames.hub.field.models")}</span>
            <TextInput
              value={form.models}
              placeholder={language.t("settings.processNames.hub.field.models.placeholder")}
              onInput={(event) => setForm("models", event.currentTarget.value)}
            />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-12-medium">{language.t("settings.processNames.field.content")}</span>
            <Textarea
              rows={14}
              class="!w-full [&_[data-slot=textarea-v2-textarea]]:font-mono"
              value={form.content}
              spellcheck={false}
              placeholder={language.t("settings.processNames.field.content.placeholder")}
              onInput={(event) => setForm("content", event.currentTarget.value)}
            />
          </label>
          <Show when={form.error}>
            <p class="text-12-regular text-v2-text-text-muted">{form.error}</p>
          </Show>
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" onClick={() => dialog.close()}>
          {language.t("settings.processNames.cancel")}
        </Button>
        <Button variant="contrast" disabled={!valid() || form.phase === "sending"} onClick={() => void send()}>
          {language.t("settings.processNames.hub.publish")}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}

function ProcessNameDialog(props: { pack?: ProcessName }) {
  const language = useLanguage()
  const settings = useSettings()
  const dialog = useDialog()
  const [name, setName] = createSignal(props.pack?.name ?? "")
  const [content, setContent] = createSignal(props.pack?.content ?? "")

  const valid = () => name().trim().length > 0 && content().trim().length > 0

  const save = () => {
    if (!valid()) return
    const input = { name: name().trim(), content: content() }

    if (props.pack) settings.processNames.update(props.pack.id, input)
    else settings.processNames.add(input)
    dialog.close()
  }

  return (
    <Dialog size="large" class="process-name-dialog">
      <DialogHeader>
        <DialogTitleGroup
          title={language.t(
            props.pack ? "settings.processNames.dialog.edit.title" : "settings.processNames.dialog.add.title",
          )}
          description={language.t("settings.processNames.dialog.description")}
        />
      </DialogHeader>
      <DialogBody>
        <div class="flex flex-col gap-4">
          <label class="flex flex-col gap-1">
            <span class="text-12-medium">{language.t("settings.processNames.field.name")}</span>
            <TextInput
              value={name()}
              placeholder={language.t("settings.processNames.field.name.placeholder")}
              onInput={(event) => setName(event.currentTarget.value)}
            />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-12-medium">{language.t("settings.processNames.field.content")}</span>
            <Textarea
              rows={14}
              class="!w-full [&_[data-slot=textarea-v2-textarea]]:font-mono"
              value={content()}
              spellcheck={false}
              placeholder={language.t("settings.processNames.field.content.placeholder")}
              onInput={(event) => setContent(event.currentTarget.value)}
            />
          </label>
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" onClick={() => dialog.close()}>
          {language.t("settings.processNames.cancel")}
        </Button>
        <Button variant="contrast" disabled={!valid()} onClick={save}>
          {language.t("settings.processNames.save")}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}
