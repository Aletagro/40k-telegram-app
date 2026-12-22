import {groupBy, keyBy, sortBy, sumBy, uniqBy} from 'lodash'
import Constants from '../Constants'
import {normalize} from '../utilities/searchIndex'
import {getFactionLabel, getMiniaturesUnitType, unitsSortesByType} from '../utilities/utils'

export const modelKey = normalize

// Collection ownership is independent of the current detachment and roster.
// A shared datasheet can be printed in several codices. Keep its models together,
// but distinguish duties such as the Nob in Kommandos and the Nob in Boyz.
export function createCatalog(data) {
    const books = keyBy(data.publication, 'id')
    const factions = keyBy(data.faction_keyword, 'id')
    const links = groupBy(data.datasheet_faction_keyword, 'datasheetId')
    const miniatures = groupBy(data.miniature, 'datasheetId')
    const compositions = groupBy(data.unit_composition, 'datasheetId')
    const parts = groupBy(data.unit_composition_miniature, 'unitCompositionId')
    const sections = Constants.grandFactions.flatMap(group => group.factions.map(({id, name}) => ({
        id, name: getFactionLabel(id, name), group: group.name,
        image: factions[id]?.armySelectionImage || factions[id]?.rosterHeaderImage, units: []
    })))
    const armies = keyBy(sections, 'id')
    const byName = Object.create(null)
    const byId = Object.create(null)
    const units = []
    for (const sheet of data.datasheet) {
        const book = books[sheet.publicationId]
        if (book?.isCombatPatrol) continue
        // Chapter-specific units in Codex Space Marines belong to their chapter.
        const chapter = links[sheet.id]?.find(link =>
            factions[link.factionKeywordId]?.parentFactionKeywordId === Constants.vanilSpaceMarinesId)
        const army = armies[chapter?.factionKeywordId] || armies[book?.factionKeywordId]
        const variants = sortBy(compositions[sheet.id], [c => !!c.referenceGroupingKeywordId, c => !c.isDefault, 'displayOrder'])
        const standard = variants[0]
        const amounts = keyBy(parts[standard?.id], 'miniatureId')
        const members = new Map()
        const figures = sortBy(miniatures[sheet.id], 'displayOrder')
        for (const figure of figures) {
            const name = sheet.nameEn === figure.nameEn ? sheet.nameEn : sheet.nameEn + ' — ' + figure.nameEn
            const key = modelKey(name)
            if (!byName[key]) byName[key] = {key, name, id: figure.id, label: figure.name, armies: []}
            const model = byName[key]
            byId[figure.id] = model
            if (army && !model.armies.includes(army.id)) model.armies.push(army.id)
            if (!members.has(key)) members.set(key, {...model, label: figure.name, amount: 0})
            members.get(key).amount += standard ? amounts[figure.id]?.min || 0 : 1
        }
        const unit = {sheet, name: sheet.name, members: [...members.values()], points: standard?.points || 0, figures}
        unit.size = sumBy(unit.members, 'amount') || 1
        units.push(unit)
        army?.units.push(unit)
    }
    return {sections: sections.filter(section => section.units.length), byName, byId, units, bySheet: keyBy(units, 'sheet.id')}
}

export function unitSections(units) {
    const typed = units.map(unit => {
        if (!unit.unitType) unit.unitType = getMiniaturesUnitType(unit.figures) || 'Other'
        return unit
    })
    const groups = unitsSortesByType(typed)
    const shown = new Set(groups.flatMap(group => group.units))
    const other = typed.filter(unit => !shown.has(unit))
    if (other.length) groups.push({title: 'Other', units: other})
    return groups
}

export function uniqueModels(units) {
    return uniqBy(units.flatMap(unit => unit.members), 'key')
}

// Estimate partial squads at their standard per-model cost. Count shared models once.
export function armyPoints(units, rows) {
    const seen = new Set()
    let points = 0
    for (const unit of units) {
        for (const {key} of unit.members) {
            if (seen.has(key) || !rows[key]?.owned) continue
            seen.add(key)
            points += rows[key].owned * unit.points / unit.size
        }
    }
    return Math.round(points)
}

const db = require('../utilities/db')
let cachedCatalog
let source

export function getCatalog() {
    if (!cachedCatalog || source !== db.data.datasheet) {
        cachedCatalog = createCatalog(db.data)
        source = db.data.datasheet
    }
    return cachedCatalog
}
