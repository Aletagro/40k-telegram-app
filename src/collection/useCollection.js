import {useMemo, useSyncExternalStore} from 'react'
import {getCatalog} from './catalog'
import {collectionSnapshot, parseCollection, subscribeCollection} from './storage'

export default function useCollection() {
    const catalog = getCatalog()
    const raw = useSyncExternalStore(subscribeCollection, collectionSnapshot)
    const rows = useMemo(() => {
        try {
            return raw === null ? {} : parseCollection(raw, catalog)
        } catch {
            return null
        }
    }, [raw, catalog])
    return {catalog, rows}
}
