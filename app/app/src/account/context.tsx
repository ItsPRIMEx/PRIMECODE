import { createContext, onCleanup, onMount, useContext, type ParentProps } from "solid-js"
import { createAccountSession, type AccountSession } from "./session"

const AccountContext = createContext<AccountSession>()

export function AccountProvider(props: ParentProps) {
  const session = createAccountSession()
  let stop: (() => void) | undefined

  onMount(() => {
    stop = session.start()
  })

  onCleanup(() => stop?.())

  return <AccountContext.Provider value={session}>{props.children}</AccountContext.Provider>
}

export function useAccount() {
  const session = useContext(AccountContext)
  if (!session) throw new Error("AccountProvider is missing above this component")
  return session
}
