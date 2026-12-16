import {roster} from './appState'
import {createUnit, getAvailableEnhancements, getUnitTotalPoints, resetRoster} from './rosterModel'
import {getAttachTargets, getRosterErrors} from './rosterValidation'

const db = require('./db')
db.setDatabase(require('../dataBase.json'), 'en')
const book = db.data.publication.find(item => item.name === 'Codex: Death Guard')
const unit = name => createUnit(db.data.datasheet.find(row => row.publicationId === book.id && row.name === name).id)
const enhancement = name => db.data.enhancement.find(row => row.name === name)

beforeEach(() => {
    resetRoster()
    roster.factionId = book.factionKeywordId
    roster.battleSizeId = db.data.battle_size.find(row => row.enhancementLimit === 2).id
})

test('Plague Marines accept a different second leader in either order, never a third', () => {
    const squad = unit('Plague Marines')
    const first = unit('Tallyman')
    const second = unit('Lord of Poxes')
    const duplicate = unit('Tallyman')
    const third = unit('Biologus Putrifier')
    roster.units = [squad, first, second, duplicate, third]
    first.attachedToUid = squad.uid
    expect(getAttachTargets(duplicate)).not.toContain(squad)
    expect(getAttachTargets(second)).toContain(squad)
    second.attachedToUid = squad.uid
    expect(getAttachTargets(first)).toContain(squad)
    expect(getAttachTargets(third)).not.toContain(squad)
    expect(getRosterErrors().join()).not.toMatch(/more than .*leader|two copies/i)
    third.attachedToUid = squad.uid
    expect(getRosterErrors().join()).toMatch(/more than two leader/i)
})

test('Tallyband Summoners allow Entropic Knell on Great Unclean One', () => {
    const daemon = unit('Great Unclean One')
    const item = enhancement('Entropic Knell')
    roster.detachmentIds = [item.detachmentId]
    roster.units = [daemon]
    expect(getAvailableEnhancements(daemon)).toContain(item)
    daemon.enhancementId = item.id
    expect(getRosterErrors().filter(message => /Entropic Knell|allies cannot/i.test(message))).toEqual([])
    daemon.enhancementId = enhancement('Fell Harvester').id
    expect(getRosterErrors().join()).toMatch(/allies cannot/i)
})

test('three copies cost points each and use one enhancement slot', () => {
    const item = enhancement('Plagueveil (Upgrade)')
    roster.detachmentIds = [item.detachmentId]
    roster.units = Array.from({length: 3}, () => unit('Plague Marines'))
    const base = getUnitTotalPoints(roster.units[0])
    roster.units.forEach(model => {
        model.enhancementId = item.id
        expect(getUnitTotalPoints(model)).toBe(base + item.basePointsCost)
    })
    expect(getRosterErrors().join()).not.toMatch(/Too many enhancements|only 3 times/i)
    roster.units.push({...unit('Plague Marines'), enhancementId: item.id})
    expect(getRosterErrors().join()).toMatch(/only 3 times/i)
})
