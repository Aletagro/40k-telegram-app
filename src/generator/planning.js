import {shuffle, sortBy} from 'lodash'
import {roster} from '../utilities/appState'
import {getAlliedBlocks, getAlliedFactions} from '../utilities/allies'
import {getFactionDetachments} from '../utilities/utils'
import {getDetachmentKeywordConflict, getUsedDetachmentPoints, getAvailableEnhancements,
    getModelCount} from '../utilities/rosterModel'
import {getAttachTargets, getAttachedEnhancementIssues, getEnhancementIssues,
    getEnhancementRosterIssues, getAlliedIssues, getUnitAlliedFactionId} from '../utilities/rosterValidation'

const db = require('../utilities/db')

export function alliedSheets(factionId, ids = []) {
    const sheets = new Map()
    for (const block of getAlliedBlocks(getAlliedFactions(factionId))) {
        for (const unit of block.units) sheets.set(unit.id, block.alliedFactionId)
    }
    const unlocked = db.data.allied_faction_required_detachment.filter(link => ids.includes(link.detachmentId))
    for (const link of unlocked) {
        for (const row of db.data.allied_faction_datasheet) {
            if (row.alliedFactionId === link.alliedFactionId) sheets.set(row.datasheetId, row.alliedFactionId)
        }
    }
    return sheets
}

export function canCombine(ids, next, dp) {
    return !ids.includes(next) && !getDetachmentKeywordConflict(next, ids)
        && getUsedDetachmentPoints([...ids, next], dp) <= dp
}

export function detachmentPlans(factionId, ids, dp, wanted) {
    const available = getFactionDetachments(factionId).map(d => d.id)
    if (ids.length) {
        return ids.every(id => available.includes(id) && !getDetachmentKeywordConflict(id, ids))
            && getUsedDetachmentPoints(ids, dp) <= dp ? [ids] : []
    }
    // Try one compatible combination per starting detachment, with singles as fallbacks.
    const plans = new Map()
    const choices = shuffle(available.filter(id => canCombine([], id, dp)))
    for (const id of choices) {
        const combo = [id]
        for (const next of shuffle(choices)) {
            if (getUsedDetachmentPoints(combo, dp) >= dp) break
            if (canCombine(combo, next, dp)) combo.push(next)
        }
        plans.set(combo.slice().sort().join(), combo)
        plans.set(id, [id])
    }
    const excluded = db.data.detachment_excluded_datasheet.filter(link => wanted.has(link.datasheetId))
    const preferred = db.data.allied_faction_required_detachment.filter(link =>
        db.data.allied_faction_datasheet.some(row => row.alliedFactionId === link.alliedFactionId && wanted.has(row.datasheetId)))
    return sortBy([...plans.values()].filter(plan => !excluded.some(link => plan.includes(link.detachmentId))),
        plan => !preferred.some(link => plan.includes(link.detachmentId)), plan => -getUsedDetachmentPoints(plan, dp))
}

// Try targets in order of squad size. A character with an enhancement may not join
// a group that already has an upgrade, even when two leaders are allowed.
export function attachLeader(unit) {
    if (unit.attachedToUid) return true
    for (const target of sortBy(getAttachTargets(unit), u => -getModelCount(u))) {
        unit.attachedToUid = target.uid
        if (!getAttachedEnhancementIssues().length && (!unit.enhancementId || !getEnhancementIssues(unit).length)) return true
        unit.attachedToUid = ''
    }
    return false
}

export function equip(units, budget, autoAttach, maxPicks = Infinity) {
    let spent = 0
    let picks = 0
    for (const unit of shuffle(units)) {
        if (unit.enhancementId) continue
        const remaining = budget - spent
        const choices = shuffle(getAvailableEnhancements(unit).filter(e => (e.basePointsCost || 0) <= remaining))
        const original = unit.attachedToUid
        for (const enhancement of sortBy(choices, e => e.basePointsCost !== remaining)) {
            unit.enhancementId = enhancement.id
            if (autoAttach && !original && db.data.enhancement_bodyguard_group.some(g => g.enhancementId === enhancement.id)) {
                attachLeader(unit)
            }
            if (!getEnhancementIssues(unit).length && !getEnhancementRosterIssues().length &&
                !getAttachedEnhancementIssues().length && (!getUnitAlliedFactionId(unit) || !getAlliedIssues().length)) {
                spent += enhancement.basePointsCost || 0
                picks++
                break
            }
            unit.enhancementId = ''
            unit.attachedToUid = original
        }
        if (picks >= maxPicks || spent >= budget) break
    }
    return spent
}

export function quality() {
    return roster.units.reduce((score, unit) =>
        score + (unit.attachedToUid ? 1 : 0) + (unit.enhancementId ? 1 : 0), 0)
}
