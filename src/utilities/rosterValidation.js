import {t} from './i18n'
import {roster} from './appState'
import {
    getRosterPoints, getUnitTotalPoints, getAvailableDatasheetIds, getDatasheetType, isCharacterDatasheet, getUnitLimit, getUnitCount, getBattleSize, getAvailableEnhancements, getUsedDetachmentPoints, getDetachmentPointsLimit, getForceDispositionOptions, getConditionalKeywordIds, getCompositionBlock, getAllegianceGroups, getAllegianceAbilities, getAllegianceUnits, getDetachmentKeywordConflict
} from './rosterModel'
import {getUnitWargearItems} from './wargearModel'

import find from 'lodash/find'
import filter from 'lodash/filter'
import map from 'lodash/map'
import some from 'lodash/some'
import compact from 'lodash/compact'
import size from 'lodash/size'
import uniq from 'lodash/uniq'
import sumBy from 'lodash/sumBy'
import split from 'lodash/split'
import uniqBy from 'lodash/uniqBy'
import groupBy from 'lodash/groupBy'
import forEach from 'lodash/forEach'
import every from 'lodash/every'

const dataBase = require('./db')

/*
 * Проверка ростера. Возвращает проблемы вида {uid, message}; uid - юнит, к которому относится проблема
 * (пусто, если проблема относится ко всему списку).
 */

const detachmentIds = () => roster.detachmentIds || []

const getName = (datasheetId) => find(dataBase.data.datasheet, ['id', datasheetId])?.name || ''

const getMiniatures = (datasheetId) => filter(dataBase.data.miniature, ['datasheetId', datasheetId])

const keywordCache = {}

// Ключевые слова миниатюры
const getMiniatureKeywords = (miniatureId, datasheetId) => {
    if (!keywordCache[miniatureId]) {
        keywordCache[miniatureId] = new Set(map(filter(dataBase.data.miniature_keyword, ['miniatureId', miniatureId]), 'keywordId'))
    }
    // Условные ключевые слова зависят от ростера, поэтому в кэш не попадают
    return datasheetId ? new Set([...keywordCache[miniatureId], ...getConditionalKeywordIds(datasheetId)]) : keywordCache[miniatureId]
}

// Ключевые слова всех миниатюр даташита
const getDatasheetKeywords = (datasheetId) => {
    const result = new Set()
    forEach(getMiniatures(datasheetId), miniature => getMiniatureKeywords(miniature.id, datasheetId).forEach(id => result.add(id)))
    return result
}

// --- Warlord ---

export const getMandatoryWarlordMiniatureIds = () => {
    const faction = find(dataBase.data.faction_keyword, ['id', roster.factionId])
    const fromDetachment = map(filter(dataBase.data.detachment_mandatory_warlord_miniature, item => detachmentIds().includes(item.detachmentId)), 'miniatureId')
    return uniq([...(faction?.mandatoryWarlordId ? [faction.mandatoryWarlordId] : []), ...fromDetachment])
}

// Может ли юнит быть Warlord: Character (или особая миниатюра), у которой нет запрета
export const canBeWarlord = (unit) => {
    const datasheetId = unit.datasheetId
    const miniatures = getMiniatures(datasheetId)
    const granted = map(filter(dataBase.data.detachment_granted_warlord_miniature, item => detachmentIds().includes(item.detachmentId)), 'miniatureId')
    const isCharacter = isCharacterDatasheet(datasheetId, unit)
    return some(miniatures, miniature => !miniature.cannotBeWarlord
        && (isCharacter || miniature.canBeNonCharacterWarlord || granted.includes(miniature.id)))
}

const getWarlordIssues = () => {
    const issues = []
    const warlord = find(roster.units, 'isWarlord')
    if (!warlord) {
        if (roster.units.length) issues.push({message: t('Warlord is not chosen'), fix: 'warlord'})
        return issues
    }
    const name = getName(warlord.datasheetId)
    if (!canBeWarlord(warlord)) {
        issues.push({uid: warlord.uid, message: t('{{name}} cannot be the Warlord', {name})})
    }
    const mandatory = getMandatoryWarlordMiniatureIds()
    if (mandatory.length && !some(getMiniatures(warlord.datasheetId), miniature => mandatory.includes(miniature.id))) {
        const names = uniq(map(mandatory, id => getName(find(dataBase.data.miniature, ['id', id])?.datasheetId)))
        issues.push({uid: warlord.uid, message: t('Warlord must be: {{names}}', {names: names.join(' or ')})})
    }
    return issues
}

// --- Присоединение лидеров ---

const getGroupDatasheetIds = (groupId, group) => group?.datasheetIds || map(filter(dataBase.data.datasheet_bodyguard_group_datasheet, ['datasheetBodyguardGroupId', groupId]), 'datasheetId')

// Группы присоединения, которые герою даёт энхансмент (реликвия "может возглавить отряд Repentia"): набор отрядов лежит в enhancement_bodyguard_group_datasheet
const getEnhancementGroups = (unit) => map(filter(dataBase.data.enhancement_bodyguard_group, ['enhancementId', unit?.enhancementId]), group => ({
    id: group.id,
    bodyguardType: group.bodyguardType,
    datasheetId: unit.datasheetId,
    isFromEnhancement: true,
    datasheetIds: map(filter(dataBase.data.enhancement_bodyguard_group_datasheet, ['enhancementBodyguardGroupId', group.id]), 'datasheetId')
}))

// Группы лидера, действующие в текущем ростере (детачмент, обязательные и запрещённые юниты)
export const getLeaderGroups = (datasheetId, unit) => [...filter(dataBase.data.datasheet_bodyguard_group, group => {
    if (group.datasheetId !== datasheetId) return false
    if (group.requiredDetachmentId && !detachmentIds().includes(group.requiredDetachmentId)) return false
    if (group.excludedDetachmentId && detachmentIds().includes(group.excludedDetachmentId)) return false
    const required = map(filter(dataBase.data.datasheet_bodyguard_group_required_roster_datasheet, ['datasheetBodyguardGroupId', group.id]), 'datasheetId')
    if (required.length && !some(required, id => getUnitCount(id) > 0)) return false
    const excluded = map(filter(dataBase.data.datasheet_bodyguard_group_excluded_roster_datasheet, ['datasheetBodyguardGroupId', group.id]), 'datasheetId')
    if (excluded.length && some(excluded, id => getUnitCount(id) > 0)) return false
    return true
}), ...getEnhancementGroups(unit)]

// К каким даташитам и в каком качестве может присоединиться лидер: [{datasheetId, type}]
const matchGroup = (group, target) => {
    if (!getGroupDatasheetIds(group.id, group).includes(target.datasheetId)) return false
    // Все модели отряда должны иметь ключевое слово
    if (group.requiresAllUnitsHaveKeywordId
        && some(getMiniatures(target.datasheetId), miniature => !getMiniatureKeywords(miniature.id, target.datasheetId).has(group.requiresAllUnitsHaveKeywordId))) return false
    return true
}

// Группа, по которой лидер может присоединиться к отряду (или undefined)
export const findAttachGroup = (leader, target) => find(getLeaderGroups(leader.datasheetId, leader), group => matchGroup(group, target))

// Отряды Astra Militarum (Cadian, Catachan, Krieg, Tempestus Scions) могут вести двух лидеров, но не двух Command Squad.
// В базе это правило есть только текстом в описании состава
const MULTI_LEADER_PATTERN = /up to two Leader units attached to it, provided no more than one of those units is a\W*COMMAND SQUAD/i

const getCommandSquadKeywordId = () => find(dataBase.data.keyword, item => item.name?.toLowerCase() === 'command squad')?.id

const allowsTwoLeaders = (datasheetId) => MULTI_LEADER_PATTERN.test(find(dataBase.data.datasheet, ['id', datasheetId])?.unitComposition || '')

const isCommandSquad = (datasheetId) => {
    const keywordId = getCommandSquadKeywordId()
    return Boolean(keywordId) && some(getMiniatures(datasheetId), miniature => getMiniatureKeywords(miniature.id, datasheetId).has(keywordId))
}

// Лидеры, уже присоединённые к отряду
const getAttachedLeaders = (target, exceptUid) => filter(roster.units, unit => unit.uid !== exceptUid && unit.attachedToUid === target.uid)

// У Death Guard разрешение записано в тексте Leader, а допустимые отряды — в группах лидера.
const allowsDifferentLeaders = (leaders, target) => {
    return some(leaders, leader => findAttachGroup(leader, target) && some(dataBase.data.datasheet_rule, rule =>
        rule.datasheetId === leader.datasheetId && rule.rulesEn?.includes('cannot attach more than one of the same Leader to the same unit')))
}

const hasSameTypeLeader = (leader, target, type) => {
    const sameType = filter(getAttachedLeaders(target, leader.uid), unit => (findAttachGroup(unit, target)?.bodyguardType || 'leader') === type)
    if (!sameType.length) return false
    if (type !== 'leader' || sameType.length > 1) return true
    if (leader.datasheetId !== sameType[0].datasheetId && allowsDifferentLeaders([leader, sameType[0]], target)) return false
    if (!allowsTwoLeaders(target.datasheetId)) return true
    return isCommandSquad(leader.datasheetId) && isCommandSquad(sameType[0].datasheetId)
}

// Отряды списка, к которым можно присоединить лидера (без отрядов, где такой лидер уже есть)
export const getAttachTargets = (leader) => filter(roster.units, target => {
    if (target.uid === leader.uid) return false
    const group = findAttachGroup(leader, target)
    return Boolean(group) && !hasSameTypeLeader(leader, target, group.bodyguardType || 'leader')
})

// Даташиты, которых пока нет в ростере, но к которым лидер мог бы присоединиться (и которые можно добавить)
export const getPossibleAttachDatasheets = (leader) => {
    const available = getAvailableDatasheetIds()
    const result = []
    forEach(getLeaderGroups(leader.datasheetId, leader), group => {
        forEach(getGroupDatasheetIds(group.id, group), datasheetId => {
            if (!available.has(datasheetId) || result.includes(datasheetId)) return
            if (getUnitCount(datasheetId) >= getUnitLimit(datasheetId)) return
            if (!matchGroup(group, {datasheetId})) return
            result.push(datasheetId)
        })
    })
    return result
}

export const canLead = (datasheetId, unit) => getLeaderGroups(datasheetId, unit).length > 0

// Показывать ли кнопку присоединения: лидер уже присоединён, есть подходящие отряды в списке или их можно добавить
export const canShowAttach = (unit) => canLead(unit.datasheetId, unit)
    && Boolean(unit.attachedToUid || getAttachTargets(unit).length || getPossibleAttachDatasheets(unit).length)

const getAttachIssues = (unit) => {
    if (!unit.attachedToUid) return []
    const name = getName(unit.datasheetId)
    const target = find(roster.units, ['uid', unit.attachedToUid])
    if (!target) return [{uid: unit.uid, message: t('{{name}}: the unit it was attached to is not in the list', {name})}]
    if (!findAttachGroup(unit, target)) {
        return [{uid: unit.uid, message: t('{{name}} cannot be attached to {{target}}', {name, target: getName(target.datasheetId)})}]
    }
    return []
}

// У одного отряда может быть не больше одного лидера и одной поддержки каждого вида
const getBodyguardIssues = () => {
    const issues = []
    const byTarget = groupBy(filter(roster.units, 'attachedToUid'), 'attachedToUid')
    forEach(byTarget, (leaders, targetUid) => {
        const target = find(roster.units, ['uid', targetUid])
        if (!target) return
        const byType = groupBy(leaders, leader => findAttachGroup(leader, target)?.bodyguardType || 'leader')
        forEach(byType, (list, type) => {
            if (list.length < 2) return
            if (type === 'leader' && allowsDifferentLeaders(list, target)) {
                const name = getName(target.datasheetId)
                if (list.length > 2) {
                    issues.push({uid: target.uid, message: t('{{name}} has more than two {{type}} attached', {name, type: t(type)})})
                } else if (list[0].datasheetId === list[1].datasheetId) {
                    issues.push({uid: target.uid, message: t('{{name}} cannot have two copies of {{leader}} attached', {name, leader: getName(list[0].datasheetId)})})
                }
                return
            }
            const isTwoAllowed = type === 'leader' && allowsTwoLeaders(target.datasheetId)
            if (isTwoAllowed) {
                if (list.length > 2) {
                    issues.push({uid: target.uid, message: t('{{name}} has more than two {{type}} attached', {name: getName(target.datasheetId), type: t(type)})})
                } else if (list.length === 2 && every(list, unit => isCommandSquad(unit.datasheetId))) {
                    issues.push({uid: target.uid, message: t('{{name}} cannot have two Command Squads attached', {name: getName(target.datasheetId)})})
                }
            } else if (list.length > 1) {
                issues.push({uid: target.uid, message: t('{{name}} has more than one {{type}} attached', {name: getName(target.datasheetId), type: t(type)})})
            }
        })
    })
    return issues
}

// Отряд с присоединёнными лидерами - один юнит: у него не может быть двух энхансментов, а Upgrade тоже энхансмент (FAQ)
export const getAttachedEnhancementIssues = () => {
    const issues = []
    const byTarget = groupBy(filter(roster.units, 'attachedToUid'), 'attachedToUid')
    forEach(byTarget, (leaders, targetUid) => {
        const target = find(roster.units, ['uid', targetUid])
        if (!target) return
        const enhanced = filter([target, ...leaders], unit => unit.enhancementId && find(dataBase.data.enhancement, ['id', unit.enhancementId]))
        if (enhanced.length > 1) {
            issues.push({uid: target.uid, message: t('{{name}}: an attached unit can have only one enhancement or upgrade, now {{count}}', {name: getName(target.datasheetId), count: enhanced.length})})
        }
    })
    return issues
}

// Поддержка (support) обязательно присоединяется к отряду (Muster Armies). Поддержкой считается юнит, у которого действующие группы присоединения только вида support
export const requiresAttachment = (unit) => {
    const groups = getLeaderGroups(unit.datasheetId, unit)
    return groups.length > 0 && groups.every(group => group.bodyguardType === 'support')
}

const getSupportIssues = (unit) => {
    if (unit.attachedToUid || !requiresAttachment(unit)) return []
    return [{uid: unit.uid, message: t('{{name}}: a support unit must be attached to a unit', {name: getName(unit.datasheetId)})}]
}

// --- Энхансменты ---

export const getEnhancementIssues = (unit) => {
    if (!unit.enhancementId) return []
    const enhancement = find(dataBase.data.enhancement, ['id', unit.enhancementId])
    if (!enhancement) return []
    const name = getName(unit.datasheetId)
    const prefix = `${enhancement.name} (${name})`
    const issues = []
    const add = (message) => issues.push({uid: unit.uid, message: `${prefix}: ${message}`})
    const type = getDatasheetType(unit.datasheetId)
    const miniatures = getMiniatures(unit.datasheetId)

    if (!detachmentIds().includes(enhancement.detachmentId)) add(t('does not belong to the chosen detachment'))
    if (type === 'Epic Hero' && !enhancement.isEquipableByEpicHero) add(t('cannot be taken by an Epic Hero'))
    if (!isCharacterDatasheet(unit.datasheetId, unit) && !enhancement.isEquipableByNonCharacterUnit) add(t('can only be taken by a Character'))
    if (unit.isWarlord && enhancement.cannotBeWarlord) add(t('cannot be taken by the Warlord'))
    if (some(miniatures, 'excludedFromEnhancements')) add(t('this unit cannot take enhancements'))
    const excluded = map(filter(dataBase.data.enhancement_excluded_keyword, ['enhancementId', enhancement.id]), 'keywordId')
    if (excluded.length) {
        const keywords = getDatasheetKeywords(unit.datasheetId)
        const bad = find(excluded, id => keywords.has(id))
        if (bad) add(t('cannot be taken by units with {{keyword}}', {keyword: find(dataBase.data.keyword, ['id', bad])?.name}))
    }
    if (!find(getAvailableEnhancements(unit), ['id', enhancement.id])) add(t('is not available for this unit'))

    const wargear = map(filter(dataBase.data.enhancement_required_wargear_item, ['enhancementId', enhancement.id]), 'wargearItemId')
    if (wargear.length) {
        const items = getUnitWargearItems(unit)
        const missing = find(wargear, id => !items[id])
        if (missing) add(t('requires {{item}}', {item: find(dataBase.data.wargear_item, ['id', missing])?.name}))
    }

    // Support groups (Murdermind) extend the bearer's normal attachment options.
    // getLeaderGroups and the attachment checks already validate the combined list.
    const groups = filter(dataBase.data.enhancement_bodyguard_group, group =>
        group.enhancementId === enhancement.id && group.bodyguardType !== 'support')
    if (groups.length) {
        const target = find(roster.units, ['uid', unit.attachedToUid])
        const allowed = uniq(groups.flatMap(group => map(filter(dataBase.data.enhancement_bodyguard_group_datasheet, ['enhancementBodyguardGroupId', group.id]), 'datasheetId')))
        if (!target || !allowed.includes(target.datasheetId)) {
            add(t('requires leading {{names}}', {names: map(allowed, getName).join(' / ') || t('a specific unit')}))
        }
    }
    return issues
}

export const getEnhancementRosterIssues = () => {
    const issues = []
    const withEnhancement = filter(roster.units, 'enhancementId')
    let count = 0
    const counted = []
    forEach(groupBy(withEnhancement, 'enhancementId'), (units, id) => {
        const enhancement = find(dataBase.data.enhancement, ['id', id])
        if (enhancement?.isIncludedInEnhancementLimit) {
            count += enhancement.enhancementType === 'upgrade' ? 1 : units.length
            counted.push(...units)
        }
        if (enhancement && units.length > (enhancement.limit || 1)) {
            issues.push({uids: map(units, 'uid'), message: t('{{name}} can be taken only {{count}} time|{{name}} can be taken only {{count}} times', {name: enhancement.name, count: enhancement.limit || 1})})
        }
    })
    const limit = getBattleSize()?.enhancementLimit
    if (limit && count > limit) {
        issues.push({uids: map(counted, 'uid'), message: t('Too many enhancements: {{count}} of {{limit}}', {count, limit})})
    }
    return issues
}

// --- Копии юнитов ---

const getDuplicateIssues = () => {
    const issues = []
    forEach(uniq(map(roster.units, 'datasheetId')), datasheetId => {
        const count = getUnitCount(datasheetId)
        const limit = getUnitLimit(datasheetId)
        if (count > limit) issues.push({uids: map(filter(roster.units, ['datasheetId', datasheetId]), 'uid'), message: t('{{name}}: {{count}} of maximum {{limit}}', {name: getName(datasheetId), count, limit})})
    })
    return issues
}

// --- Союзники ---

// Союзная фракция юнита: выбранная при добавлении или та, что привязана к детачменту ростера
export const getUnitAlliedFactionId = (unit) => {
    if (unit.alliedFactionId) return unit.alliedFactionId
    const alliedIds = map(filter(dataBase.data.allied_faction_required_detachment, item => detachmentIds().includes(item.detachmentId)), 'alliedFactionId')
    return find(alliedIds, alliedId => find(dataBase.data.allied_faction_datasheet, {alliedFactionId: alliedId, datasheetId: unit.datasheetId})) || ''
}

// Название союзной фракции: родительская фракция, а если их несколько - название книги
export const getAlliedFactionName = (alliedFactionId) => {
    const parents = filter(dataBase.data.allied_faction_parent_faction_keyword, ['alliedFactionId', alliedFactionId])
    if (parents.length === 1) return find(dataBase.data.faction_keyword, ['id', parents[0].factionKeywordId])?.name || ''
    const link = find(dataBase.data.allied_faction_datasheet, ['alliedFactionId', alliedFactionId])
    const datasheet = find(dataBase.data.datasheet, ['id', link?.datasheetId])
    const publication = find(dataBase.data.publication, ['id', datasheet?.publicationId])
    return split(publication?.name, ':')[1]?.trim() || publication?.name || 'Allies'
}

const getWarlordMiniatureIds = () => map(getMiniatures(find(roster.units, 'isWarlord')?.datasheetId), 'id')

// Лимит очков союзной фракции для текущего размера битвы (или null, если лимита нет)
const getAlliedPointsLimit = (alliedFactionId) => find(dataBase.data.allied_faction_points_limit, {alliedFactionId, battleSizeId: roster.battleSizeId})?.pointsLimit ?? null

// Сколько очков потрачено на каждую союзную фракцию: [{id, name, points, limit}]
export const getAlliedUsage = () => {
    const allied = groupBy(filter(roster.units, unit => getUnitAlliedFactionId(unit)), getUnitAlliedFactionId)
    return map(allied, (units, id) => ({id, name: getAlliedFactionName(id), points: sumBy(units, getUnitTotalPoints), limit: getAlliedPointsLimit(id)}))
}

// Сколько юнитов занимает "слот" ключевого слова. Юниты-получатели из группы slotless не занимают слот,
// если в списке есть столько же юнитов-доноров (например, Inquisitor и его Inquisitorial Agents)
const getKeywordSlotCount = (units, limit) => {
    const keywordId = limit.keywordId
    const withKeyword = filter(units, unit => getDatasheetKeywords(unit.datasheetId).has(keywordId))
    let free = 0
    forEach(filter(dataBase.data.allied_faction_keyword_slotless_keyword_group, ['alliedFactionKeywordId', limit.id]), group => {
        const donors = map(filter(dataBase.data.allied_faction_keyword_slotless_keyword_group_donor_keyword, ['alliedFactionKeywordSlotlessKeywordGroupId', group.id]), 'keywordId')
        const receivers = map(filter(dataBase.data.allied_faction_keyword_slotless_keyword_group_receiver_keyword, ['alliedFactionKeywordSlotlessKeywordGroupId', group.id]), 'keywordId')
        const receiverUnits = filter(withKeyword, unit => some(receivers, id => getDatasheetKeywords(unit.datasheetId).has(id)))
        const donorUnits = filter(units, unit => unit.alliedFactionId && some(donors, id => getDatasheetKeywords(unit.datasheetId).has(id)))
        free += Math.min(receiverUnits.length, donorUnits.length)
    })
    return Math.max(0, withKeyword.length - free)
}

export const getAlliedIssues = () => {
    const issues = []
    const allied = groupBy(filter(roster.units, unit => getUnitAlliedFactionId(unit)), getUnitAlliedFactionId)
    const warlordMiniatureIds = getWarlordMiniatureIds()
    forEach(allied, (units, id) => {
        const faction = find(dataBase.data.allied_faction, ['id', id])
        const name = getAlliedFactionName(id)
        if (!faction) return

        if (faction.requiredWarlordMiniatureId && !warlordMiniatureIds.includes(faction.requiredWarlordMiniatureId)) {
            const warlordName = getName(find(dataBase.data.miniature, ['id', faction.requiredWarlordMiniatureId])?.datasheetId)
            issues.push({fix: 'warlord', message: t('{{name}}: allies require {{warlordName}} as the Warlord', {name, warlordName})})
        }

        const limit = getAlliedPointsLimit(id)
        const points = sumBy(units, getUnitTotalPoints)
        if (limit !== null && points > limit) issues.push({uids: map(units, 'uid'), message: t('{{name}}: {{points}} of {{limit}} pts allowed for allies', {name, points, limit})})

        forEach(units, unit => {
            if (unit.isWarlord) issues.push({uid: unit.uid, message: t('{{name}}: an allied unit cannot be the Warlord', {name: getName(unit.datasheetId)})})
            // Tallyband Summoners: Entropic Knell прямо разрешён Great Unclean One из Codex: Death Guard.
            const isEntropicKnell = unit.datasheetId === '9515922a-ddf1-4503-b48c-a0cfb72db6ca'
                && unit.enhancementId === 'fa2dce92-6a33-4ba4-9401-f3568989a54d'
            if (unit.enhancementId && !faction.canTakeEnhancements && !isEntropicKnell) {
                issues.push({uid: unit.uid, message: t('{{unit}}: {{name}} allies cannot take enhancements', {unit: getName(unit.datasheetId), name})})
            }
        })

        // Лимиты по ключевым словам для текущего размера битвы
        const limits = uniqBy(filter(dataBase.data.allied_faction_keyword, {alliedFactionId: id, battleSizeId: roster.battleSizeId}), 'keywordId')
        const used = []
        forEach(limits, keywordLimit => {
            const allowed = keywordLimit.requiredWarlordMiniatureId && !warlordMiniatureIds.includes(keywordLimit.requiredWarlordMiniatureId)
                ? 0
                : keywordLimit.limitCount
            const count = getKeywordSlotCount(units, keywordLimit)
            const keywordName = find(dataBase.data.keyword, ['id', keywordLimit.keywordId])?.name
            if (count > 0) used.push(keywordName)
            if (count > allowed) issues.push({uids: map(units, 'uid'), message: t('{{name}}: {{keywordName}} {{count}} of {{allowed}} allowed', {name, keywordName, count, allowed})})
        })
        if (faction.isMutuallyExclusiveKeywordLimit && used.length > 1) {
            issues.push({uids: map(units, 'uid'), message: t('{{name}}: only one of {{names}} can be taken', {name, names: used.join(', ')})})
        }
    })
    return issues
}

// --- Ограничения по ключевым словам (keyword_restriction_group) ---

// Лимит юнитов с набором ключевых слов (например, 1 Epic Hero "Sicarius"); детачмент может изменить максимум и задать минимум
const getRestrictionIssues = () => {
    const issues = []
    const warlord = find(roster.units, 'isWarlord')
    forEach(dataBase.data.keyword_restriction_group, group => {
        if (group.factionKeywordId && group.factionKeywordId !== roster.factionId) return
        if (group.excludedFactionKeywordId && group.excludedFactionKeywordId === roster.factionId) return
        if (group.requiresWarlordMiniatureId
            && !(warlord && some(getMiniatures(warlord.datasheetId), ['id', group.requiresWarlordMiniatureId]))) return
        const keywordIds = map(filter(dataBase.data.keyword_restriction_group_keyword, ['keywordRestrictionGroupId', group.id]), 'keywordId')
        if (!keywordIds.length) return
        const units = filter(roster.units, unit => {
            const keywords = getDatasheetKeywords(unit.datasheetId)
            return !some(keywordIds, id => !keywords.has(id))
        })
        const limits = filter(dataBase.data.restriction_group_detachment_limit, item => item.restrictionGroupId === group.id && detachmentIds().includes(item.detachmentId))
        const maxes = [group.limit, ...map(limits, 'maxRosterLimit')].filter(value => value !== null && value !== undefined)
        // Детачмент с собственным максимумом заменяет базовый лимит
        const detachmentMaxes = map(limits, 'maxRosterLimit').filter(value => value !== null && value !== undefined)
        const max = detachmentMaxes.length ? Math.max(...detachmentMaxes) : (maxes.length ? Math.min(...maxes) : null)
        const min = Math.max(0, ...map(limits, item => item.minRosterLimit || 0))
        const name = map(keywordIds, id => find(dataBase.data.keyword, ['id', id])?.name).join(' ')
        if (max !== null && units.length > max) {
            const message = t('{{name}}: no more than {{max}} per list', {name, max})
            issues.push(...(max === 0 ? map(units, unit => ({uid: unit.uid, message: t('{{name}}: cannot be taken in this list', {name})})) : [{uids: map(units, 'uid'), message}]))
        }
        if (min && units.length < min) issues.push({message: t('{{name}}: at least {{min}} required', {name, min})})
    })
    return issues
}

// Способности лояльности: обязательный выбор и количество отмеченных юнитов
const getAllegianceIssues = () => {
    const issues = []
    forEach(getAllegianceGroups(), group => {
        const abilityIds = map(getAllegianceAbilities(group.id), 'id')
        if (group.isMandatory) {
            forEach(getAllegianceUnits(group), unit => {
                if (!abilityIds.includes(unit.allegianceAbilityId)) issues.push({uid: unit.uid, message: t('{{name}}: choose an ability', {name: group.name})})
            })
            return
        }
        const count = filter(roster.units, unit => abilityIds.includes(unit.allegianceAbilityId)).length
        if (group.maxRosterLimit && count > group.maxRosterLimit) issues.push({uids: map(filter(roster.units, unit => abilityIds.includes(unit.allegianceAbilityId)), 'uid'), message: t('{{name}}: no more than {{maxRosterLimit}} units can be selected', {name: group.name, maxRosterLimit: group.maxRosterLimit})})
        if (group.minRosterLimit && count < group.minRosterLimit) issues.push({uids: map(getAllegianceUnits(group), 'uid'), message: t('{{name}}: select {{minRosterLimit}} units ({{count}} selected)', {name: group.name, minRosterLimit: group.minRosterLimit, count})})
    })
    return issues
}

// Составы, требующие детачмента (например, C'tan только в Pantheon of Woe)
const getCompositionIssues = () => compact(map(roster.units, unit => {
    const block = getCompositionBlock(unit.compositionId, Boolean(unit.alliedFactionId))
    if (!block) return null
    return {uid: unit.uid, message: block === 'detachment'
        ? t('{{name}}: requires a specific detachment', {name: getName(unit.datasheetId)})
        : t('{{name}}: this unit option is not available in this army', {name: getName(unit.datasheetId)})}
}))

// Все проблемы ростера
export const getRosterIssues = () => {
    const issues = []
    if (getRosterPoints() > roster.pointsLimit) issues.push({fix: 'size', message: t('More than {{pointsLimit}} points', {pointsLimit: roster.pointsLimit})})
    if (!detachmentIds().length) issues.push({message: t('Detachment is not chosen'), fix: 'detachments'})
    if (getUsedDetachmentPoints() > getDetachmentPointsLimit()) issues.push({message: t('Detachment points: {{used}} / {{limit}} DP', {used: getUsedDetachmentPoints(), limit: getDetachmentPointsLimit()}), fix: 'detachments'})
    forEach(detachmentIds(), id => {
        const conflict = getDetachmentKeywordConflict(id)
        const detachment = find(dataBase.data.detachment, ['id', id])
        if (conflict && detachment.id < conflict.detachment.id) issues.push({message: t('{{first}} and {{second}} cannot be taken together ({{keyword}})', {first: detachment.name, second: conflict.detachment.name, keyword: conflict.keyword}), fix: 'detachments'})
    })
    if (detachmentIds().length && !roster.forceDispositionId && size(getForceDispositionOptions())) issues.push({message: t('Force Disposition is not chosen'), fix: 'forceDisposition'})
    issues.push(...getWarlordIssues(), ...getDuplicateIssues(), ...getEnhancementRosterIssues(), ...getBodyguardIssues(), ...getAttachedEnhancementIssues(), ...getAlliedIssues(), ...getRestrictionIssues(), ...getAllegianceIssues(), ...getCompositionIssues())
    forEach(roster.units, unit => issues.push(...getAttachIssues(unit), ...getSupportIssues(unit), ...getEnhancementIssues(unit)))
    return issues
}

export const getRosterErrors = () => map(getRosterIssues(), 'message')

// Проблемы одного юнита, для показа в его карточке
export const getUnitIssues = (uid, issues = getRosterIssues()) => map(filter(issues, ['uid', uid]), 'message')
