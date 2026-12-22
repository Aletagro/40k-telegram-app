import {sortByName} from './utils'
import map from 'lodash/map'
import find from 'lodash/find'
import size from 'lodash/size'
import split from 'lodash/split'
import filter from 'lodash/filter'
import forEach from 'lodash/forEach'
import difference from 'lodash/difference'

const dataBase = require('./db')

export const getAlliedFactions = factionId => dataBase.data.faction_keyword_allied_faction.filter(link =>
    link.factionKeywordId === factionId &&
    !dataBase.data.allied_faction_required_detachment.some(row => row.alliedFactionId === link.alliedFactionId))

export const getAlliedBlocks = (alliedFactionIds) => {
    let allied = []
    let _alliedFactionIds = filter(alliedFactionIds, item => !find(dataBase.data.allied_faction, ['id', item.alliedFactionId])?.isSiblingFaction)
    const alliedWithParentKeyword = filter(_alliedFactionIds, item => size(filter(dataBase.data.allied_faction_parent_faction_keyword, ['alliedFactionId', item.alliedFactionId])) > 1)
    _alliedFactionIds = difference(_alliedFactionIds, alliedWithParentKeyword)
    forEach(_alliedFactionIds, item => {
        const links = filter(dataBase.data.allied_faction_datasheet, ['alliedFactionId', item.alliedFactionId])
        const datasheets = sortByName(map(links, link => find(dataBase.data.datasheet, ['id', link.datasheetId])))
        const publication = find(dataBase.data.publication, ['id', datasheets[0]?.publicationId])
        if (size(datasheets)) allied.push({title: split(publication?.name, ':')[1]?.trim() || publication?.name, units: datasheets, alliedFactionId: item.alliedFactionId})
    })
    forEach(alliedWithParentKeyword, item => {
        const links = filter(dataBase.data.allied_faction_datasheet, ['alliedFactionId', item.alliedFactionId])
        const datasheets = map(links, link => find(dataBase.data.datasheet, ['id', link.datasheetId]))
        forEach(filter(dataBase.data.allied_faction_parent_faction_keyword, ['alliedFactionId', item.alliedFactionId]), parent => {
            const parentDatasheets = filter(datasheets, datasheet => find(dataBase.data.datasheet_faction_keyword, link => link.datasheetId === datasheet.id && link.factionKeywordId === parent.factionKeywordId))
            const faction = find(dataBase.data.faction_keyword, ['id', parent.factionKeywordId])
            if (size(parentDatasheets)) allied.push({title: faction?.name, units: parentDatasheets, alliedFactionId: item.alliedFactionId})
        })
    })
    return sortByName(allied, 'title')
}
