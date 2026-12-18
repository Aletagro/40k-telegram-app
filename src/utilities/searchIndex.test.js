import {getSearchIndex, searchIndex} from './searchIndex'
import db from './db'
import database from '../dataBase.json'

db.setDatabase(database, 'en')
const index = getSearchIndex(db.data)
const search = (query, options) => searchIndex(index, query, options)

test.each(['guilliman roboute', 'guillman', 'guilliman UM', 'Гиллиман', 'ultramarines epic hero'])('%s finds Guilliman', query => {
    expect(search(query).Datasheets.map(x => x.title)).toContain('Roboute Guilliman')
})

test('searches full groups in catalog order', () => {
    expect(search('squad').Datasheets.length).toBeGreaterThan(20)
    expect(Object.keys(search('a')).slice(0, 4)).toEqual(['Datasheets', 'Rules', 'Detachments', 'Stratagems'])
    expect(search('charge phase').Rules[0].title).toBe('Charge Phase')
    expect(search('charge phase').Rules.some(x => x.rank === 5)).toBe(true)
    expect(search('DG').Armies[0].title).toBe('Death Guard')
    expect(search('   ')).toEqual({})
})

test('details link to their owner', () => {
    expect(search('author of the codex')['Datasheet Abilities'][0].unit.name).toBe('Roboute Guilliman')
    expect(search('emperors sword').Weapons.map(x => x.unit.name)).toContain('Roboute Guilliman')
    expect(search('Bring it down')['Secondary Missions'][0].kind).toBe('secondary')
})

test('filters exclude related results too', () => {
    const all = Object.values(search('a')).flat()
    expect(all.some(x => x.legend)).toBe(true)
    expect(all.some(x => x.patrol)).toBe(true)
    const filtered = Object.values(search('a', {hideLegends: true, hidePatrol: true})).flat()
    expect(filtered.some(x => x.legend || x.patrol)).toBe(false)
})
