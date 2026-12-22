const dataBase = require('./db')
dataBase.setDatabase(require('../dataBase.json'), 'en')
import {roster} from './appState'
import {createUnit, getCompositions, resetRoster, getUsedDetachmentPoints} from './rosterModel'
import {getRosterIssues, getAttachTargets, getEnhancementIssues} from './rosterValidation'
import {getFactionDetachments} from './utils'

const byName = (table, name) => dataBase.data[table].find(item => item.name === name)

describe('правила состава ростера', () => {
    beforeEach(() => resetRoster())

    test('Callidus Assassin: в чужой армии как союзник одна цена, в Agents of the Imperium - своя', () => {
        const callidus = byName('datasheet', 'Callidus Assassin')
        const agents = byName('faction_keyword', 'Agents of the Imperium')
        const custodes = byName('faction_keyword', 'Adeptus Custodes')
        roster.factionId = custodes.id
        expect(getCompositions(callidus.id, true).map(item => item.points)).toEqual([100])
        roster.factionId = agents.id
        expect(getCompositions(callidus.id, false).length).toBe(1)
        expect(getCompositions(callidus.id, false)[0].referenceGroupingKeywordId).toBeNull()
    })

    test('боевые патрули не попадают в детачменты обычной армии', () => {
        dataBase.data.faction_keyword.forEach(faction => {
            expect(getFactionDetachments(faction.id).some(detachment => detachment.isCombatPatrol)).toBe(false)
        })
    })

    test('поддержка без присоединения - ошибка, с присоединением - нет', () => {
        const support = dataBase.data.datasheet_bodyguard_group.find(group => group.bodyguardType === 'support' && !group.requiredDetachmentId && !group.excludedDetachmentId)
        const bodyguardLink = dataBase.data.datasheet_bodyguard_group_datasheet.find(link => link.datasheetBodyguardGroupId === support.id)
        const sup = createUnit(support.datasheetId)
        const guard = createUnit(bodyguardLink.datasheetId)
        roster.units = [sup, guard]
        const has = () => getRosterIssues().some(issue => issue.uid === sup.uid && /support unit must be attached/.test(issue.message))
        expect(has()).toBe(true)
        sup.attachedToUid = guard.uid
        expect(has()).toBe(false)
    })
})

describe('два лидера в отряде Astra Militarum', () => {
    beforeEach(() => resetRoster())

    test('Cadian Shock Troops: два лидера можно, два Command Squad - нет', () => {
        const guard = createUnit(byName('datasheet', 'Cadian Shock Troops').id)
        const command = createUnit(byName('datasheet', 'Cadian Command Squad').id)
        const castellan = createUnit(byName('datasheet', 'Cadian Castellan').id)
        const commissar = createUnit(byName('datasheet', 'Commissar').id)
        roster.units = [guard, command, castellan, commissar]
        const bodyguardIssues = () => getRosterIssues().filter(issue => issue.uid === guard.uid && /attached/.test(issue.message))

        command.attachedToUid = guard.uid
        expect(getAttachTargets(castellan).some(unit => unit.uid === guard.uid)).toBe(true)
        castellan.attachedToUid = guard.uid
        expect(bodyguardIssues()).toEqual([])
        // третьего лидера присоединить нельзя
        expect(getAttachTargets(commissar).some(unit => unit.uid === guard.uid)).toBe(false)

        // два Command Squad - ошибка
        const secondCommand = createUnit(byName('datasheet', 'Cadian Command Squad').id)
        roster.units.push(secondCommand)
        castellan.attachedToUid = ''
        expect(getAttachTargets(secondCommand).some(unit => unit.uid === guard.uid)).toBe(false)
        secondCommand.attachedToUid = guard.uid
        expect(bodyguardIssues().some(issue => /two Command Squads/.test(issue.message))).toBe(true)
    })
})

test('Murdermind expands Technomancer support options without excluding Wraiths', () => {
    resetRoster()
    const enhancement = byName('enhancement', 'Murdermind')
    roster.factionId = byName('faction_keyword', 'Necrons').id
    roster.detachmentIds = [enhancement.detachmentId]
    const unit = name => createUnit(byName('datasheet', name).id)
    const bearer = unit('Technomancer')
    const wraiths = unit('Canoptek Wraiths')
    const destroyers = unit('Skorpekh Destroyers')
    const tank = unit('Doomsday Ark')
    roster.units = [bearer, wraiths, destroyers, tank]
    expect(getAttachTargets(bearer)).toContain(wraiths)
    bearer.enhancementId = enhancement.id
    expect(getAttachTargets(bearer)).toEqual(expect.arrayContaining([wraiths, destroyers]))
    expect(getAttachTargets(bearer)).not.toContain(tank)
    bearer.attachedToUid = wraiths.uid
    expect(getEnhancementIssues(bearer)).toEqual([])
    expect(getRosterIssues().filter(issue => issue.uid === bearer.uid && !issue.message.includes('Warlord'))).toEqual([])
    expect(getEnhancementIssues({...tank, enhancementId: enhancement.id}).length).toBeGreaterThan(0)
})

test('Incursion discounts a 3 DP detachment individually and keeps the total cap', () => {
    resetRoster()
    const detachment = cost => dataBase.data.detachment.find(d => d.detachmentPointsCost === cost && !d.isCombatPatrol).id
    const big = detachment(3)
    roster.battleSizeId = dataBase.data.battle_size.find(b => b.pointsLimit === 1000).id
    roster.detachmentIds = [big]
    expect(getUsedDetachmentPoints()).toBe(2)
    expect(getUsedDetachmentPoints([big, detachment(1)])).toBe(3)
    expect(getUsedDetachmentPoints([detachment(2), detachment(1)])).toBe(3)
    for (const limit of [2000, 3000]) {
        roster.battleSizeId = dataBase.data.battle_size.find(b => b.pointsLimit === limit).id
        expect(getUsedDetachmentPoints()).toBe(3)
    }
})
