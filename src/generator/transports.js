import {groupBy, keyBy, sortBy} from 'lodash'
import {getMiniatureCounts} from '../utilities/wargearModel'
import {profile} from './archetypes'

const db = require('../utilities/db')
const normalize = text => text.toLowerCase().replace(/<[^>]+>|\*|['’]/g, '').trim()
const alternatives = text => text.split(/,\s*|\/| and | or /).map(s => s.replace(/\bmodels?\b|^the /g, '').trim()).filter(Boolean)

// Only plan whole infantry squads. Ignore optional split squads and extra vehicle bays.
function parse(text) {
    const rule = normalize(text)
    const capacity = /transport capacity of (\d+) (.*?) models\b/.exec(rule)
    if (!capacity || !capacity[2].endsWith('infantry') || rule.includes('wounds characteristic of more')) return null
    const allowed = capacity[2].split(' or ').map(s => s.replace(/infantry$/, '').trim())
    const banned = []
    for (const [, list] of rule.matchAll(/(?:cannot transport |excluding )([^.)\n]+)/g)) {
        banned.push(...alternatives(list.split(' (')[0]))
    }
    const weights = new Map()
    for (const [, list, cost] of rule.matchAll(/each ([^.\n]+?) model takes (?:up )?the space of (\d+) models/g)) {
        for (const tag of alternatives(list)) weights.set(tag, Number(cost))
    }
    return {capacity: Number(capacity[1]), allowed, banned, weights}
}

let cache
function index() {
    const d = db.data
    if (cache?.source === d) return cache
    const factions = keyBy(d.faction_keyword, 'id')
    const keywords = keyBy(d.keyword, 'id')
    const rules = new Map()
    for (const row of d.datasheet_rule) {
        if (/^transport$/i.test(row.nameEn) && row.rulesEn) rules.set(row.datasheetId, parse(row.rulesEn))
    }
    cache = {source: d, rules,
        factions: groupBy(d.datasheet_faction_keyword.map(k => ({id: k.datasheetId, tag: normalize(factions[k.factionKeywordId]?.nameEn || '')})), 'id'),
        tags: groupBy(d.miniature_keyword.map(k => ({id: k.miniatureId, tag: normalize(keywords[k.keywordId]?.nameEn || '')})), 'id')}
    return cache
}

function seats(rule, group, vehicle, ix) {
    let used = 0
    for (const unit of group) {
        const faction = ix.factions[unit.datasheetId] || []
        for (const [id, n] of Object.entries(getMiniatureCounts(unit))) {
            if (!n) continue
            const tags = new Set([...faction, ...(ix.tags[id] || [])].map(k => k.tag))
            if (!tags.has('infantry') || rule.banned.some(tag => tags.has(tag))) return 0
            if (!rule.allowed.some(tag => tag ? tags.has(tag) : ix.factions[vehicle]?.some(k => tags.has(k.tag)))) return 0
            used += n * Math.max(1, ...Array.from(tags, tag => rule.weights.get(tag) || 1))
            if (used > rule.capacity) return 0
        }
    }
    return used
}

// Match the most constrained transports first, reserving each squad and its leaders once.
export function embark(units) {
    const ix = index()
    const groups = units.filter(u => !u.attachedToUid && profile(u).infantry)
        .map(u => [u, ...units.filter(l => l.attachedToUid === u.uid)])
    const vehicles = units.filter(u => profile(u).transport).map(unit => {
        const rule = ix.rules.get(unit.datasheetId)
        const choices = rule ? groups.map(group => ({group, used: seats(rule, group, unit.datasheetId, ix)})).filter(c => c.used) : []
        return {unit, choices, capacity: rule?.capacity}
    })
    const plan = new Map()
    const taken = new Set()
    for (const {unit, choices, capacity} of sortBy(vehicles, v => v.choices.length, 'capacity')) {
        const pick = sortBy(choices, c => -c.used).find(c => !taken.has(c.group))
        if (!pick) continue
        taken.add(pick.group)
        plan.set(unit, {...pick, capacity})
    }
    return plan
}
