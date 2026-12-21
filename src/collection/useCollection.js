import {useMemo, useSyncExternalStore} from 'react'
import {createCatalog} from './catalog'
import {collectionSnapshot, parseCollection, subscribeCollection} from './storage'

const db = require('../utilities/db')
let catalog

export default function useCollection() {
    if (!catalog) catalog = createCatalog(db.data)
    const raw = useSyncExternalStore(subscribeCollection, collectionSnapshot)
    const rows = useMemo(() => {
        try {
            return raw === null ? {} : parseCollection(raw, catalog)
        } catch {
            return null
        }
    }, [raw])
    return {catalog, rows}
}
