import {getMiniatureCounts} from '../utilities/wargearModel'
import {changeCount} from './storage'

// Different miniature IDs can represent one physical model, even within a squad.
export function requirements(catalog, units) {
    const needed = new Map()
    for (const unit of units) {
        for (const [id, amount] of Object.entries(getMiniatureCounts(unit))) {
            const model = catalog.byId[id]
            if (!amount || !model) continue
            needed.set(model.key, (needed.get(model.key) || 0) + amount)
        }
    }
    return needed
}

export function availability(needed, rows, used = new Map()) {
    let required = 0
    let covered = 0
    let owned = 0
    let remaining = 0
    const missing = []
    needed.forEach((amount, key) => {
        const count = rows[key]?.owned || 0
        const free = Math.max(0, count - (used.get(key) || 0))
        owned += count
        remaining += free
        required += amount
        covered += Math.min(amount, free)
        if (free < amount) missing.push({key, amount: amount - free})
    })
    return {required, covered, missing, owned, remaining}
}

export function fillWishlist(catalog, rows, missing) {
    return missing.reduce((next, {key, amount}) => amount > (next[key]?.wishlist || 0)
        ? changeCount(next, catalog.byName[key], 'wishlist', amount)
        : next, rows)
}

// Combine copies before allocating stock. A model printed in multiple codices
// must not satisfy both the main army and an allied detachment.
export function rosterStock(catalog, units, rows) {
    const totals = availability(requirements(catalog, units), rows)
    const shortages = new Map(totals.missing.map(({key, amount}) => [key, amount]))
    const groups = []
    for (const id of new Set(units.map(unit => unit.datasheetId))) {
        const unit = catalog.bySheet[id]
        if (!unit) continue
        const missing = []
        for (const model of unit.members) {
            const amount = shortages.get(model.key)
            if (!amount) continue
            missing.push({model, amount})
            shortages.delete(model.key)
        }
        if (missing.length) groups.push({unit, missing})
    }
    return {...totals, groups}
}
