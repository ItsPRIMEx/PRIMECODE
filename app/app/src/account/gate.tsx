import { Show, type JSX, type ParentProps } from "solid-js"
import { Loader } from "@opencode/ui/loader"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { useAccount } from "./context"

/**
 * The desktop window stays locked until the service answers `valid: true` for the stored token.
 * Every branch below is a state the machine can actually reach; nothing here decides access on its
 * own, and no branch trusts a local clock.
 */
export function AccountGate(props: ParentProps) {
  const platform = usePlatform()
  const account = useAccount()

  return (
    <Show when={platform.platform === "desktop"} fallback={props.children}>
      <Show when={account.state().type === "active"} fallback={<Lock />}>
        {props.children}
      </Show>
    </Show>
  )
}

function Lock() {
  const platform = usePlatform()
  const account = useAccount()
  const language = useLanguage()

  const open = (url: string) => {
    const fallback = () => {
      try {
        platform.openExternal(url)
      } catch {}
    }
    if (!platform.openBrowser) return fallback()
    void platform.openBrowser(url).then((ok) => {
      if (!ok) fallback()
    }, fallback)
  }

  const copy = (url: string) => {
    if (platform.writeClipboardText) return void platform.writeClipboardText(url)
    void navigator.clipboard?.writeText(url)
  }

  const signIn = () => button(language.t("account.signIn"), () => void account.signIn(open))
  const renew = () => button(language.t("account.renew"), () => void account.signIn(open, "portal"))
  const signOut = () => quiet(language.t("account.signOut"), () => account.signOut())
  const cancel = () => quiet(language.t("account.cancel"), () => account.cancel())

  const content = (): JSX.Element => {
    const state = account.state()
    switch (state.type) {
      case "checking":
        return <Notice title={language.t("account.checking")} busy />
      case "starting":
        return <Notice title={language.t("account.starting")} busy action={cancel()} />
      case "signed_out":
        return (
          <Notice
            title={language.t("account.signedOut.title")}
            description={language.t("account.signedOut.description")}
            action={signIn()}
          />
        )
      case "signing_in": {
        const url = state.phase === "checkpoint" ? state.portalUrl : state.device.loginUrl
        return (
          <Notice
            title={
              state.phase === "checkpoint" ? language.t("account.checkpoint.title") : language.t("account.pending.title")
            }
            description={
              state.phase === "checkpoint"
                ? language.t("account.checkpoint.description", { username: state.username ?? "" })
                : language.t("account.pending.description")
            }
            busy
            link={url}
            onCopy={url ? () => copy(url) : undefined}
            action={cancel()}
          />
        )
      }
      case "sign_in_failed":
        return (
          <Notice
            title={language.t("account.failed.title")}
            description={
              state.message ||
              language.t(
                state.reason === "consumed"
                  ? "account.failed.consumed"
                  : state.reason === "expired"
                    ? "account.failed.expired"
                    : "account.failed.unknown",
              )
            }
            action={signIn()}
          />
        )
      case "expired":
        return (
          <Notice
            title={language.t("account.expired.title")}
            description={language.t("account.expired.description")}
            user={state.user}
            action={renew()}
            secondary={signOut()}
          />
        )
      case "blocked":
        return (
          <Notice
            title={language.t(`account.blocked.${state.reason}.title`)}
            description={state.error || language.t(`account.blocked.${state.reason}.description`)}
            action={signIn()}
            secondary={signOut()}
          />
        )
      case "unreachable":
        return (
          <Notice
            title={language.t("account.unreachable.title")}
            description={language.t("account.unreachable.description")}
            action={button(language.t("account.retry"), () => account.retry())}
          />
        )
      case "active":
        return null
    }
  }

  return (
    <div
      data-component="account-lock"
      class="flex h-dvh w-full items-center justify-center bg-v2-background-bg-deep px-6 text-v2-text-text-base"
    >
      <div class="flex w-full max-w-[420px] flex-col items-center gap-4 rounded-md border border-v2-border-border-weak bg-v2-background-bg-base px-6 py-8 text-center">
        <div class="flex size-9 items-center justify-center rounded-sm border border-v2-border-border-weak text-14-medium">
          PC
        </div>
        {content()}
        <div class="text-11-regular text-v2-text-text-faint">
          By signing in, you agree to our{" "}
          <button type="button" class="underline hover:text-v2-text-text-base" onClick={() => open("https://getprimecode.pages.dev/terms")}>
            Terms &amp; Conditions
          </button>{" "}
          and{" "}
          <button type="button" class="underline hover:text-v2-text-text-base" onClick={() => open("https://getprimecode.pages.dev/privacy")}>
            Privacy Policy
          </button>
          .{" "}
          <button type="button" class="underline hover:text-v2-text-text-base" onClick={() => open("https://getprimecode.pages.dev/faq")}>
            FAQ
          </button>
        </div>
      </div>
    </div>
  )
}

function Notice(props: {
  title: string
  description?: string
  busy?: boolean
  user?: { username: string; avatarUrl?: string }
  link?: string
  onCopy?: () => void
  action?: JSX.Element
  secondary?: JSX.Element
}) {
  return (
    <>
      <Show when={props.user}>
        {(user) => (
          <div class="flex items-center gap-2">
            <Show when={user().avatarUrl?.startsWith("https://")}>
              <img src={user().avatarUrl} alt="" class="size-8 rounded-full" />
            </Show>
            <span class="text-12-regular text-v2-text-text-muted">@{user().username}</span>
          </div>
        )}
      </Show>
      <div class="flex flex-col gap-1">
        <span class="flex items-center justify-center gap-2 text-14-medium">
          <Show when={props.busy}>
            <Loader class="size-4 text-v2-text-text-muted" />
          </Show>
          {props.title}
        </span>
        <Show when={props.description}>
          <span class="text-12-regular text-v2-text-text-muted">{props.description}</span>
        </Show>
      </div>
      <Show when={props.link}>
        {(link) => (
          <button
            type="button"
            class="w-full truncate rounded-sm border border-v2-border-border-weak px-2 py-1.5 text-11-regular text-v2-text-text-faint hover:text-v2-text-text-base"
            title={link()}
            onClick={props.onCopy}
          >
            {link()}
          </button>
        )}
      </Show>
      <div class="flex flex-col items-stretch gap-2 pt-1">
        {props.action}
        {props.secondary}
      </div>
    </>
  )
}

function button(label: string, onClick: () => void) {
  return (
    <button
      type="button"
      class="rounded-sm border border-v2-border-border-strong px-3 py-1.5 text-12-medium text-v2-text-text-base hover:bg-v2-overlay-simple-overlay-hover"
      onClick={onClick}
    >
      {label}
    </button>
  )
}

function quiet(label: string, onClick: () => void) {
  return (
    <button
      type="button"
      class="rounded-sm px-3 py-1 text-11-regular text-v2-text-text-faint hover:text-v2-text-text-base"
      onClick={onClick}
    >
      {label}
    </button>
  )
}
