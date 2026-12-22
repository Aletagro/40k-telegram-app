import {groupBy, keyBy} from 'lodash'
import {getMiniatureCounts, getUnitWargearItems} from '../utilities/wargearModel'

const db = require('../utilities/db')
export const styles = [
    ['balanced', 'Balanced', 'Mix durable units, mobility, firepower and objective control.'],
    ['horde', 'Horde', 'Bring as many inexpensive models as possible.'],
    ['elite', 'Elite', 'Focus on tough, expensive models in smaller squads.'],
    ['armoured', 'Armoured', 'Build around vehicles with some supporting units.'],
    ['monster', 'Monster Mash', 'Spend most of the army budget on monsters.'],
    ['gunline', 'Gunline', 'Prioritise ranged damage and longer weapon ranges.'],
    ['melee', 'Melee Rush', 'Combine effective melee weapons with fast movement.'],
    ['msu', 'MSU', 'Field many small, mobile units at minimum squad size.'],
    ['fast', 'Fast Attack', 'Favour units that move quickly across the board.'],
    ['mechanised', 'Mechanised', 'Combine transports and infantry. Check passenger capacity in the builder.'],
    ['hero', 'Hero Hammer', 'Focus on characters and their bodyguards.'],
    ['deep', 'Deep Strike', 'Favour units with the Deep Strike ability.'],
    ['castle', 'Castle', 'Combine long-range fire with supporting leaders or auras.'],
    ['control', 'Board Control', 'Prioritise objective control, Scouts and Infiltrators.']
]

let index
function getIndex() {
    const d = db.data
    if (index?.source === d) return index
    const keywords = keyBy(d.keyword, 'id')
    const abilities = keyBy(d.datasheet_ability, 'id')
    const traits = keyBy(d.wargear_ability, 'id')
    const links = groupBy(d.wargear_item_profile_wargear_ability, 'wargearItemProfileId')
    index = {
        source: d, defaults: new Map(), models: keyBy(d.miniature, 'id'),
        tags: groupBy(d.miniature_keyword.map(k => ({id: k.miniatureId, name: keywords[k.keywordId]?.nameEn})), 'id'),
        abilities: groupBy(d.datasheet_datasheet_ability.map(a => ({id: a.datasheetId, rule: abilities[a.datasheetAbilityId]})), 'id'),
        weapons: groupBy(d.wargear_item_profile.map(p => ({...p, traits: (links[p.id] || [])
            .map(l => traits[l.wargearAbilityId]?.nameEn).join(' ')})), 'wargearItemId'),
        sizes: groupBy(d.unit_composition, 'datasheetId')
    }
    return index
}

const number = value => parseInt(value, 10) || 0
function average(value) {
    const die = /^(\d*)D(\d+)(?:\s*\+\s*(\d+))?/i.exec(value)
    return die ? (+die[1] || 1) * (+die[2] + 1) / 2 + number(die[3]) : number(value)
}

// Comparative damage against infantry and armour. Alternative profiles of one weapon compete.
function damage(p, toughness, save, wounds) {
    const skill = number(p.ballisticSkill || p.weaponSkill)
    const hit = /Torrent/i.test(p.traits) ? 1 : skill ? (7 - skill) / 6 : 0
    if (!hit) return 0
    const s = average(p.strength)
    const wound = s >= toughness * 2 ? 5 : s > toughness ? 4 : s === toughness ? 3 : s * 2 <= toughness ? 1 : 2
    const fail = Math.min(1, (save - 1 + Math.abs(number(p.armourPenetration))) / 6)
    const sustained = /Sustained Hits (\d+)/i.exec(p.traits)
    const hits = hit + (sustained ? +sustained[1] / 6 : 0)
    const lethal = /Lethal Hits/i.test(p.traits) ? 1 / 6 : 0
    return average(p.attacks) * ((hits - lethal) * wound / 6 + lethal) * fail * Math.min(wounds, average(p.damage))
}

export function weaponPower(items) {
    const {weapons} = getIndex()
    let ranged = 0, melee = 0, antiTank = 0, antiInfantry = 0
    for (const [id, n] of Object.entries(items)) {
        if (!n) continue
        let shooting = 0, combat = 0, tank = 0, infantry = 0
        for (const p of weapons[id] || []) {
            const light = damage(p, 4, 3, 2)
            const heavy = damage(p, 10, 3, 12)
            const power = light + heavy
            if (p.type === 'melee') combat = Math.max(combat, power)
            else shooting = Math.max(shooting, power * Math.min(1.25, number(p.range) / 24))
            tank = Math.max(tank, heavy)
            infantry = Math.max(infantry, light)
        }
        ranged += shooting * n
        melee += combat * n
        antiTank += tank * n
        antiInfantry += infantry * n
    }
    return {ranged, combat: melee, antiTank, antiInfantry}
}
export function profile(unit) {
    const ix = getIndex()
    const standard = !Object.keys(unit.modelCounts || {}).length && !Object.keys(unit.loadouts || {}).length
    if (standard && ix.defaults.has(unit.compositionId)) return ix.defaults.get(unit.compositionId)
    const tags = new Set()
    let count = 0, move = 0, oc = 0, durability = 0
    for (const [id, n] of Object.entries(getMiniatureCounts(unit))) {
        const m = ix.models[id]
        if (!n || !m) continue
        count += n
        move += n * number(m.movement)
        oc += n * number(m.objectiveControl)
        durability += n * number(m.wounds) * (1 + number(m.toughness) / 10) * (8 - (number(m.save) || 7)) / 4
        for (const tag of ix.tags[id] || []) tags.add(tag.name)
    }
    const rules = (ix.abilities[unit.datasheetId] || []).map(a => a.rule).filter(Boolean)
    const deep = rules.some(r => r.nameEn === 'Deep Strike')
    const scout = rules.some(r => /^(Scouts|Infiltrators)/.test(r.nameEn))
    const aura = rules.some(r => r.isAura)
    const {ranged, combat: melee, antiTank, antiInfantry} = weaponPower(getUnitWargearItems(unit))
    const points = ix.sizes[unit.datasheetId]?.find(c => c.id === unit.compositionId)?.points || 1
    const per = points / Math.max(1, count)
    const speed = move / Math.max(1, count) + (scout ? 3 : 0) + (deep ? 3 : 0)
    const minimum = !ix.sizes[unit.datasheetId]?.some(c => c.points && c.points < points)
    const result = {count, points, oc, speed, durability, antiTank, antiInfantry,
        horde: count >= 5 && per <= 18, elite: per >= 28 && durability >= count * 4,
        armoured: tags.has('Vehicle'), monster: tags.has('Monster'), hero: tags.has('Character'),
        gunline: ranged >= points * 0.027, melee: melee >= points * 0.035 && speed >= 6,
        msu: minimum && points <= 150 && !tags.has('Character'), fast: move >= count * 10 && !!count,
        transport: tags.has('Transport') || tags.has('Dedicated Transport'),
        infantry: tags.has('Infantry') && !tags.has('Character'), deep, aura,
        control: scout || (oc >= points / 14 && speed >= 5),
        ranged, combat: melee}
    if (standard) ix.defaults.set(unit.compositionId, result)
    return result
}

export function affinity(id, p, army) {
    switch (id) {
        case 'balanced': return 0
        case 'horde': return p.horde ? 1 + p.count * 10 / p.points : 0
        case 'gunline': return p.gunline ? 1 + p.ranged * 15 / p.points : 0
        case 'melee': return p.melee ? 1 + p.combat * 10 / p.points + p.speed / 15 : 0
        case 'msu': return p.msu ? 1 + p.speed / 10 + 60 / p.points : 0
        case 'mechanised': {
            const balance = army.reduce((n, u) => n + Number(u.transport) - Number(u.infantry), 0)
            return (balance < 0 ? p.transport : p.infantry) ? 2 : 0
        }
        case 'castle': return !army.some(u => u.aura || u.hero) && (p.aura || p.hero) ? 3 : p.gunline ? 2 : 0
        case 'control': return p.control ? 1 + p.oc / 10 + p.speed / 15 : 0
        default: return p[id] ? 2 : 0
    }
}

// Thresholds scale with the actual list so that small collections still have useful options.
export function matches(id, army, target = 0) {
    if (id === 'balanced') return true
    const total = Math.max(target, army.reduce((n, p) => n + p.points, 0))
    const share = key => army.reduce((n, p) => n + (p[key] ? p.points : 0), 0) / total
    if (id === 'mechanised') return share('transport') >= 0.12 && share('infantry') >= 0.15
    if (id === 'castle') return army.some(p => p.hero || p.aura) && share('gunline') >= 0.45 && army.length >= 3
    if (['hero', 'monster', 'gunline', 'deep'].includes(id) && army.filter(p => p[id]).length < 2) return false
    if (id === 'msu') return army.filter(p => p.msu).length >= Math.max(3, Math.ceil(total / 250))
    if (id === 'horde') return share(id) >= 0.5 && army.reduce((n, p) => n + p.count, 0) >= total / 16
    return share(id) >= (id === 'hero' ? 0.45 : 0.55)
}

export function rating(id, army) {
    const total = army.reduce((n, p) => n + p.points, 0)
    const coverage = (key, factor) => Math.min(1, army.reduce((n, p) => n + p[key], 0) * factor / total)
    const balance = coverage('antiTank', 50) + coverage('antiInfantry', 30) + coverage('oc', 35)
        + coverage('durability', 8) + coverage('speed', 16)
    return balance + (id === 'balanced' ? 0 : army.reduce((n, p) => n + affinity(id, p, army) * p.points, 0) / total)
}
