import {getUnitsSortesByType, getCodexInfo, getParentCodexId} from './utils'
import {createUnit} from './rosterModel'
import {getUnitSlots, getSlotTotal, getChoiceMax, changeBearer, getUnitWargearByModel} from './wargearModel'

const db = require('./db')
db.setDatabase(require('../dataBase.json'), 'en')
const squad = name => createUnit(db.data.datasheet.find(row => row.name === name).id)

test('Guilliman appears only in his own chapter', () => {
    const heroes = name => {
        const faction = db.data.faction_keyword.find(row => row.name === name)
        const groups = getUnitsSortesByType(faction, getCodexInfo(faction.id), undefined, getParentCodexId(faction))
        return groups.find(group => group.title === 'Epic Hero')?.units.map(unit => unit.name)
    }
    expect(heroes('Ultramarines')).toContain('Roboute Guilliman')
    expect(heroes('Blood Angels')).not.toContain('Roboute Guilliman')
})

test('Kommandos have separate squad limits', () => {
    const unit = squad('Kommandos')
    for (const label of ['Kustom Shoota', 'Rokkit Launcha', 'Burna', 'Breacha Ram']) {
        const slot = getUnitSlots(unit).find(s => s.choices.some(c => c.label.includes(label)))
        const choice = slot.choices.find(c => c.label.includes(label))
        expect(getChoiceMax(unit, slot, choice.id)).toBe(label === 'Kustom Shoota' ? 2 : 1)
    }
})

test.each([
    ['Khorne Berzerkers', ['Plasma pistol', 'Khornate eviscerator', 'Icon of Khorne']],
    ['Jakhals', ['Mauler chainblade', 'Icon of Khorne']]
])('%s keeps gear on the selected model', (name, labels) => {
    const unit = squad(name)
    labels.forEach(label => {
        const slot = getUnitSlots(unit).find(s => s.choices.some(c => c.label.includes(label)) && getSlotTotal(unit, s) > 1)
        const choice = slot.choices.find(c => c.label.includes(label))
        unit.loadouts = changeBearer(unit, slot, choice, 1, 1)
    })
    const rows = getUnitWargearByModel(JSON.parse(JSON.stringify(unit)))
    expect(rows.some(row => row.count === 1 && labels.every(label => row.items.some(item => item.name === label)))).toBe(true)
})
