import {pick, sumBy} from 'lodash'
import {modelKey} from './catalog'
import {main} from '../utilities/appState'

// The platform identity is available even before the profile request finishes.
export const storageKey = () => main.tgId ? 'wh40kCollection:tg:' + main.tgId
    : main.vkId ? 'wh40kCollection:vk:' + main.vkId : 'wh40kCollection'
let sessionKey
let sessionVersion

export const counters = ['owned', 'assembled', 'painted', 'wishlist']
export const empty = {owned: 0, assembled: 0, painted: 0, wishlist: 0}

export function readCollection(catalog) {
    const raw = localStorage.getItem(storageKey())
    if (!raw) return {}
    return parseCollection(raw, catalog)
}

export function collectionData(raw) {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!Number.isSafeInteger(data.version) || data.version < 1 || typeof data.updatedAt !== 'string' ||
        !Number.isFinite(Date.parse(data.updatedAt)) || !Array.isArray(data.models)) throw new Error('Invalid collection')
    data.models.forEach(item => {
        if (typeof item.name !== 'string' || !item.name || typeof item.id !== 'string' || !item.id ||
            !counters.every(field => Number.isSafeInteger(item[field]) && item[field] >= 0) ||
            item.painted > item.assembled || item.assembled > item.owned) throw new Error('Invalid model')
    })
    return data
}

export function parseCollection(raw, catalog) {
    const result = {}
    collectionData(raw).models.forEach(item => {
        const match = catalog.byId[item.id] || catalog.byName[modelKey(item.name)]
        const key = match?.key || modelKey(item.name)
        const previous = result[key] || empty
        const row = {id: match?.id || item.id, name: match?.name || item.name}
        counters.forEach(field => { row[field] = previous[field] + item[field] })
        result[key] = row
    })
    return result
}

export const serialize = (rows, version = 1, updatedAt = new Date().toISOString()) =>
    JSON.stringify({version, updatedAt, models: Object.values(rows)})

export function collectionSnapshot() {
    try {
        return localStorage.getItem(storageKey())
    } catch {
        return undefined
    }
}

export function subscribeCollection(refresh) {
    window.addEventListener('storage', refresh)
    window.addEventListener('collectionChanged', refresh)
    return () => {
        window.removeEventListener('storage', refresh)
        window.removeEventListener('collectionChanged', refresh)
    }
}

export function storeCollection(raw) {
    localStorage.setItem(storageKey(), raw)
    window.dispatchEvent(new Event('collectionChanged'))
}

export function saveCollection(rows) {
    const raw = collectionSnapshot()
    const previous = raw === null ? null : collectionData(raw)
    const key = storageKey()
    const version = previous && sessionKey === key && sessionVersion === previous.version
        ? sessionVersion : (previous?.version || 0) + 1
    const time = Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0)
    storeCollection(serialize(rows, version, new Date(time).toISOString()))
    sessionKey = key
    sessionVersion = version
}

function remainingWishlist(previous, owned) {
    return Math.max(0, previous.wishlist - Math.max(0, owned - previous.owned))
}

export function changeCount(rows, model, field, count, baseline = rows[model.key] || empty) {
    const next = {...rows}
    const row = {...empty, ...rows[model.key], ...pick(model, ['id', 'name']), [field]: count}
    if (field === 'owned') row.assembled = Math.min(row.assembled, count)
    if (field === 'painted') row.assembled = Math.max(row.assembled, count)
    row.owned = Math.max(row.owned, row.assembled)
    row.painted = Math.min(row.painted, row.assembled)
    if (field !== 'wishlist') row.wishlist = remainingWishlist(baseline, row.owned)
    if (row.owned || row.wishlist) next[model.key] = row
    else delete next[model.key]
    return next
}

export const total = (rows, field) => sumBy(Object.values(rows), field)

export function addSet(rows, members, field) {
    const next = {...rows}
    members.forEach(({key, id, name, amount}) => {
        const row = next[key] || {...empty, id, name}
        const count = row[field] + amount
        next[key] = {...row, [field]: count}
        if (field === 'owned') next[key].wishlist = remainingWishlist(row, count)
    })
    return next
}
