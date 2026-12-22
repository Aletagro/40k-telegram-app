import {embark} from './transports'
import {arm} from './weapons'
import {cloneDeep, shuffle, sortBy} from 'lodash'
import {affinity, matches, profile, rating, styles} from './archetypes'
import {roster} from '../utilities/appState'
import {t} from '../utilities/i18n'
import {alliedSheets, attachLeader, detachmentPlans, equip, quality} from './planning'
import {getAvailableDatasheetIds, getCompositions, getCompositionModels, isCompositionAvailable,
    createUnit, getUnitLimit, getUnitPoints, getRosterPoints, getForceDispositionOptions,
    getUnitAllegianceSelect, resetRoster} from '../utilities/rosterModel'
import {canBeWarlord, getAttachTargets, getLeaderGroups, getUnitAlliedFactionId, getAlliedIssues, findAttachGroup, requiresAttachment, getMandatoryWarlordMiniatureIds, getRosterIssues} from '../utilities/rosterValidation'
import {requirements} from '../collection/inventory'

const db = require('../utilities/db')

// Builder queries read the shared roster. Never yield or mutate the original objects inside this scope.
export function inDraft(draft, read) {
    const original = {...roster}
    try {
        resetRoster()
        Object.assign(roster, cloneDeep(draft))
        return read()
    } finally {
        Object.keys(roster).forEach(key => delete roster[key])
        Object.assign(roster, original)
    }
}

export function battleSize(limit) {
    const sizes = sortBy(db.data.battle_size, 'pointsLimit')
    return sizes.find(size => size.pointsLimit >= limit) || sizes[sizes.length - 1]
}

export function sheetOptions(factionId, detachmentIds, catalog, allies) {
    return inDraft({factionId, detachmentIds}, () => {
        const ids = getAvailableDatasheetIds()
        if (allies) {
            for (const id of allies.keys()) ids.add(id)
        } else {
            for (const id of ids) if (getUnitAlliedFactionId({datasheetId: id})) ids.delete(id)
        }
        return sortBy([...ids].map(id => catalog.bySheet[id]).filter(Boolean), 'name')
    })
}

function stockFor(rows, field) {
    return field ? Object.fromEntries(Object.entries(rows || {}).map(([key, row]) => [key, row[field] || 0])) : null
}

function missingModels(catalog, units, stock) {
    if (!stock) return []
    const missing = []
    requirements(catalog, units).forEach((amount, key) => {
        const count = amount - (stock[key] || 0)
        if (count > 0) missing.push({name: catalog.byName[key].name, count})
    })
    return missing
}

export function checkSelection(catalog, units, rows, field) {
    if (!field) return null
    if (!rows) return {error: t('Collection storage unavailable')}
    const missing = missingModels(catalog, units, stockFor(rows, field))
    return missing.length ? {missing} : null
}

function buildPool(ids, catalog, excluded, stock, allies) {
    const pool = []
    const mandatory = getMandatoryWarlordMiniatureIds()
    const candidates = new Set([...ids, ...(allies?.keys() || [])])
    for (const id of candidates) {
        const alliedFactionId = ids.has(id) ? '' : allies.get(id)
        const allied = !!getUnitAlliedFactionId({datasheetId: id, alliedFactionId})
        if (allied && !allies) continue
        const entry = catalog.bySheet[id]
        if (!entry || excluded.includes(id)) continue
        if (stock && !entry.members.some(m => stock[m.key])) continue
        const stepped = db.data.datasheet_points_step.some(step => step.datasheetId === id)
        const support = requiresAttachment({datasheetId: id})
        const limit = getUnitLimit(id)
        const leader = !allied && canBeWarlord({datasheetId: id}) &&
            (!mandatory.length || entry.figures.some(m => mandatory.includes(m.id)))
        for (const composition of getCompositions(id, !!alliedFactionId)) {
            if (!(composition.points > 0) || !isCompositionAvailable(composition.id, !!alliedFactionId)) continue
            const parts = getCompositionModels(composition.id)
            if (!parts.length || parts.some(p => !catalog.byId[p.miniature.id])) continue
            const needed = requirements(catalog, [{compositionId: composition.id}])
            const stats = profile({datasheetId: id, compositionId: composition.id})
            pool.push({id, stats, alliedFactionId, allied, support, stepped, composition, parts, needed, leader, limit})
        }
    }
    return pool
}

// Only rebuild the candidate pool when the army or battle size changes.
export function stylePool({base, battleSizeId, detachmentIds, allowAllies, catalog}) {
    return inDraft({...base, battleSizeId, detachmentIds}, () =>
        buildPool(getAvailableDatasheetIds(), catalog, [], null, allowAllies ? alliedSheets(base.factionId) : null))
}

// A quick feasibility pass uses the same inventory, duplicate and points checks as generation.
export function availableStyles({base, limit, detachmentIds, required, excluded, catalog, field, rows, candidates}) {
    const available = ['balanced']
    if (!Number.isSafeInteger(limit) || limit <= 0 || checkSelection(catalog, base.units, rows, field)) return available
    const draft = {...base, pointsLimit: limit, battleSizeId: battleSize(limit).id, detachmentIds}
    const stock = stockFor(rows, field)
    const pool = candidates.filter(item => !excluded.includes(item.id) &&
        (!stock || [...item.needed].every(([key, count]) => (stock[key] || 0) >= count)))
    for (const [id] of styles.slice(1)) {
        inDraft(draft, () => {
            const error = fill(pool, required, stock, catalog, true, false, false, id, true)
            if (id === 'mechanised' && !embark(roster.units).size) return
            if (!error && roster.units.length > base.units.length && matches(id, roster.units.map(profile), stock ? 0 : limit * 0.95)) available.push(id)
        })
    }
    return available
}

function fill(pool, required, stock, catalog, minimal, autoAttach, enhancements, style, probe = false) {
    const army = roster.units.map(profile)
    const weight = item => {
        const score = affinity(style, item.stats, army)
        return style === 'mechanised' && item.stats.infantry && !score ? 1 : score
    }
    const initialCount = roster.units.length
    const free = stock && {...stock}
    const consume = (amount, key) => { if (free) free[key] = (free[key] || 0) - amount }
    requirements(catalog, roster.units).forEach(consume)
    const counts = {}
    for (const unit of roster.units) counts[unit.datasheetId] = (counts[unit.datasheetId] || 0) + 1
    let left = roster.pointsLimit - getRosterPoints()
    const price = item => item.stepped
        ? getUnitPoints({datasheetId: item.id, compositionId: item.composition.id}, (counts[item.id] || 0) + 1)
        : item.composition.points
    const fits = item => {
        if ((counts[item.id] || 0) >= item.limit || price(item) > left) return false
        if (free) for (const [key, amount] of item.needed) if ((free[key] || 0) < amount) return false
        return true
    }
    const canCarry = item => {
        if (!item.stats.transport) return true
        const vehicle = {datasheetId: item.id, compositionId: item.composition.id}
        const plan = embark([...roster.units, vehicle])
        return plan.has(vehicle) && roster.units.slice(initialCount).every(u => !profile(u).transport || plan.has(u))
    }
    const add = item => {
        const fields = {compositionId: item.composition.id, alliedFactionId: item.alliedFactionId}
        const unit = probe ? {uid: roster.units.length + 1, datasheetId: item.id, ...fields} : createUnit(item.id, fields)
        army.push(item.stats)
        left -= price(item)
        counts[item.id] = (counts[item.id] || 0) + 1
        item.needed.forEach(consume)
        roster.units.push(unit)
        return unit
    }
    const pick = choices => {
        if (minimal) return sortBy(choices, price)[0]
        return sortBy(shuffle(choices), item => -weight(item))[0]
    }
    for (const id of required) {
        if (counts[id]) continue
        const choice = pick(pool.filter(item => item.id === id && fits(item)))
        if (!choice) return t('Required unit unavailable') + ' — ' + catalog.bySheet[id]?.name
        add(choice)
    }
    if (!roster.units.some(unit => unit.isWarlord)) {
        const leaders = new Set(pool.filter(item => item.leader).map(item => item.id))
        let warlord = roster.units.find(unit => !getUnitAlliedFactionId(unit) && leaders.has(unit.datasheetId) && canBeWarlord(unit))
        if (!warlord) {
            const choice = pick(pool.filter(item => item.leader && fits(item)))
            if (!choice) return t('No eligible Warlord fits these settings.')
            add(choice)
            warlord = roster.units[roster.units.length - 1]
        }
        warlord.isWarlord = true
    }
    if (probe) {
        while (left > 0) {
            const candidates = pool.filter(item => fits(item) && weight(item) > 0 && canCarry(item))
            const choice = sortBy(candidates, item => style === 'msu' ? price(item) : -price(item))[0]
            if (!choice) {
                const filler = pool.find(item => fits(item) && canCarry(item))
                if (!filler) break
                add(filler)
            } else add(choice)
        }
        return null
    }
    const pair = unit => {
        if (unit.attachedToUid || !getLeaderGroups(unit.datasheetId, unit).length || attachLeader(unit)) return
        const target = pick(pool.filter(item => !item.support && !item.allied && fits(item) &&
            (style === 'balanced' || requiresAttachment(unit) || weight(item) > 0) &&
            findAttachGroup(unit, {datasheetId: item.id})))
        if (target) {
            add(target)
            attachLeader(unit)
        }
    }
    for (const unit of [...roster.units]) if (requiresAttachment(unit)) pair(unit)
    if (autoAttach) {
        for (const unit of [...roster.units]) if (!requiresAttachment(unit)) pair(unit)
    }
    // Leave one attempt free of early spending for small collections.
    if (enhancements && !minimal && roster.units.length > initialCount) {
        left -= equip(roster.units.slice(initialCount), left, autoAttach, 1)
    }
    const available = item => {
        if (!canCarry(item)) return false
        if (item.support && !getAttachTargets({datasheetId: item.id}).length) return false
        if (!item.allied) return true
        const unit = createUnit(item.id, {compositionId: item.composition.id, alliedFactionId: item.alliedFactionId})
        roster.units.push(unit)
        const legal = !getAlliedIssues().length
        roster.units.pop()
        return legal
    }
    let equippedCore = minimal || !enhancements
    while (left > 0) {
        if (!equippedCore && left <= roster.pointsLimit / 2 && roster.units.length > initialCount) {
            left -= equip(roster.units.slice(initialCount), left, autoAttach, 2)
            equippedCore = true
        }
        const remaining = left
        const choices = shuffle(pool.filter(fits))
        const preferNew = Math.random() < 0.75
        const preferCore = Math.random() < 0.85
        const themed = style !== 'balanced' && sortBy(choices.filter(item => weight(item) > 0), item =>
            -weight(item) * (0.7 + Math.random() * 0.6) + (preferCore && item.allied ? 1 : 0)
            + (preferNew && counts[item.id] ? 0.5 : 0)).find(available)
        const item = themed || choices.find(item => price(item) === remaining && available(item))
            || (preferCore && choices.find(item => !item.allied && (!preferNew || !counts[item.id]) && available(item)))
            || (preferNew && choices.find(item => !counts[item.id] && available(item)))
            || choices.find(available)
        if (!item) break
        const unit = add(item)
        if (item.support || autoAttach) pair(unit)
    }
    // Allocate optional models only after reserving the minimum for every copy.
    const parts = new Map(pool.map(item => [item.composition.id, item.parts]))
    for (const unit of roster.units.slice(initialCount)) {
        for (const {miniature, min, max} of parts.get(unit.compositionId)) {
            if (min === max) continue
            const key = catalog.byId[miniature.id].key
            const extra = free ? Math.min(max - min, free[key] || 0) : max - min
            unit.modelCounts[miniature.id] = min + extra
            consume(extra, key)
        }
    }
    for (const unit of roster.units) {
        if (unit.allegianceAbilityId) continue
        const choice = getUnitAllegianceSelect(unit)
        if (choice?.isChoice) unit.allegianceAbilityId = choice.abilities[0].id
    }
    if (autoAttach) {
        for (const unit of roster.units) if (!unit.attachedToUid && getLeaderGroups(unit.datasheetId, unit).length) attachLeader(unit)
    }
    if (enhancements && left >= 0) equip(roster.units.slice(initialCount), left, autoAttach)
    return null
}

export async function generate({base, limit, detachmentIds, required, excluded, field, catalog, rows, signal,
    autoAttach = true, enhancements = true, allowAllies = false, style = 'balanced'}) {
    const size = battleSize(limit)
    const initialCount = base.units.length
    const problem = checkSelection(catalog, base.units, rows, field)
    if (problem) return problem
    const stock = stockFor(rows, field)
    const allies = allowAllies ? alliedSheets(base.factionId) : null
    const wanted = new Set([...required, ...base.units.filter(u => !u.alliedFactionId).map(u => u.datasheetId)])
    const options = detachmentPlans(base.factionId, detachmentIds, size.detachmentPointsLimit, wanted)
    if (!options.length) return {error: t('No compatible detachments.')}
    if (stock && !Object.values(stock).some(Boolean)) return {error: t('No units fit the remaining points and model limits.')}
    const results = new Map()
    let error
    let attempts = 0
    search: for (const ids of options) {
        await new Promise(resolve => setTimeout(resolve, 0))
        if (signal?.aborted) return {}
        const draft = {...base, pointsLimit: limit, battleSizeId: size.id, detachmentIds: ids}
        const pool = inDraft(draft, () => {
            const available = getAvailableDatasheetIds()
            if (base.units.some(unit => !unit.alliedFactionId && !available.has(unit.datasheetId))) return []
            return buildPool(available, catalog, excluded, stock, allies)
        })
        if (!pool.length) continue
        const unavailable = required.find(id => !pool.some(item => item.id === id))
        if (unavailable) {
            error = t('Required unit unavailable') + ' — ' + catalog.bySheet[unavailable]?.name
            continue
        }
        for (let i = 0; i < (options.length === 1 ? 12 : 3); i++) {
            await new Promise(resolve => setTimeout(resolve, 0))
            if (signal?.aborted) return {}
            attempts++
            const failure = inDraft(draft, () => {
                if (!roster.forceDispositionId) roster.forceDispositionId = shuffle(getForceDispositionOptions())[0]?.id || ''
                const problem = fill(pool, required, stock, catalog, i === 0, autoAttach, enhancements, style)
                if (problem) return problem
                if (roster.units.length === initialCount) return null
                let issues = getRosterIssues()
                // Drop optional picks that break a roster-wide cap, never a locked selection.
                for (let pass = 0; issues.length && pass < 3; pass++) {
                    const affected = new Set(issues.flatMap(issue => issue.uids || [issue.uid]))
                    const drop = roster.units.slice(initialCount).reverse().find(unit =>
                        affected.has(unit.uid) && !unit.isWarlord && !required.includes(unit.datasheetId)
                        && !roster.units.some(other => other.attachedToUid === unit.uid))
                    if (!drop) break
                    roster.units.splice(roster.units.indexOf(drop), 1)
                    issues = getRosterIssues()
                }
                if (roster.units.length === initialCount) return null
                if (issues.length) return issues[0].message
                if (missingModels(catalog, roster.units, stock).length) return null
                const added = roster.units.slice(initialCount)
                const plan = embark(roster.units)
                if (added.some(u => profile(u).transport && !plan.has(u)) || (style === 'mechanised' && !plan.size)) return null
                const original = added.map(u => u.loadouts)
                arm(roster.units, added, style, limit - getRosterPoints())
                if (getRosterPoints() > limit || getRosterIssues().length || !matches(style, roster.units.map(profile))) {
                    added.forEach((u, i) => { u.loadouts = original[i] })
                }
                const passengers = Array.from(plan, ([vehicle, {group, used, capacity}]) => ({
                    uid: vehicle.uid,
                    names: group.map(u => catalog.bySheet[u.datasheetId].name), used, capacity
                }))
                const key = roster.units.map(u => u.compositionId).sort().join(',')
                const army = roster.units.map(profile)
                if (!matches(style, army)) return t('Try another archetype or loosen the unit restrictions.')
                const score = rating(style, army) + Math.min(quality(), 8) * 0.1
                const points = getRosterPoints()
                const previous = results.get(key)
                if (!previous || points > previous.points || (points === previous.points && score > previous.score)) {
                    results.set(key, {draft: {...roster}, points, score, style, passengers})
                }
                return null
            })
            if (failure) error = failure
            if ([...results.values()].filter(item => item.points === limit).length >= 3) break search
        }
        if (results.size >= 6 || (results.size >= 3 && attempts >= 9)) break
    }
    if (!results.size) return {error: error || t('No units fit the remaining points and model limits.')}
    // One quality point can outweigh at most 0.5% of the points budget.
    return {results: sortBy([...results.values()], item => -(item.points / limit * 200 + item.score)).slice(0, 3)}
}
