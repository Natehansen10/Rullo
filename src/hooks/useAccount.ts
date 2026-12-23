import { useSyncExternalStore } from 'react'
import { account } from '../lib/account'
import { sync } from '../lib/sync'

export function useAccount() {
  return useSyncExternalStore(account.subscribe, account.getSnapshot)
}

export function useSync() {
  return useSyncExternalStore(sync.subscribe, sync.getSnapshot)
}
