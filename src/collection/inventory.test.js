import React from 'react'
import {fireEvent, render, screen, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {TabContext, createTabUiState} from '../navigation/TabContext'
import {roster} from '../utilities/appState'
import {createUnit, resetRoster} from '../utilities/rosterModel'
import AddUnit from '../builder/AddUnit'
import CollectionCheck from './CollectionCheck'
import {createCatalog} from './catalog'
import {addSet, changeCount, saveCollection, readCollection} from './storage'
import {requirements, rosterStock, fillWishlist} from './inventory'

const db = require('../utilities/db')
db.setDatabase(require('../dataBase.json'))
const catalog = createCatalog(db.data)
const squad = catalog.units.find(u => u.name === 'Intercessor Squad')
const regular = squad.members.find(m => m.label === 'Intercessor')
const sergeant = squad.members.find(m => m.label === 'Intercessor Sergeant')
const other = catalog.units.find(u => u.name === 'Cadian Command Squad')
const toggle = 'Only from my collection'

beforeEach(() => {
    localStorage.clear()
    resetRoster()
    roster.factionId = squad.members[0].armies[0]
})

function openPicker() {
    const state = {unitsType: {units: [other.sheet, squad.sheet]}}
    render(<TabContext.Provider value={{active: true, ui: createTabUiState()}}>
        <MemoryRouter initialEntries={[{pathname: '/addUnit', state}]}><AddUnit/></MemoryRouter>
    </TabContext.Provider>)
}

test('extra regulars cannot replace sergeants and wishlist keeps larger amounts', () => {
    const units = [createUnit(squad.sheet.id), createUnit(squad.sheet.id)]
    const rows = changeCount({}, regular, 'owned', 10)
    const stock = rosterStock(catalog, units, rows)
    expect(stock).toMatchObject({required: 10, covered: 8, missing: [{key: sergeant.key, amount: 2}]})
    const wished = fillWishlist(catalog, rows, stock.missing)
    expect(wished[sergeant.key].wishlist).toBe(2)
    const extra = changeCount(wished, sergeant, 'wishlist', 3)
    expect(fillWishlist(catalog, extra, stock.missing)).toEqual(extra)
})

test('alternate squad sizes and variable counts use the selected composition', () => {
    const unit = catalog.units.find(u => u.name === 'Plague Marines')
    const marine = unit.members.find(m => m.label === 'Plague Marine')
    const {unitCompositionId: compositionId} = db.data.unit_composition_miniature.find(part => part.miniatureId === marine.id && part.max === 9)
    const units = [createUnit(unit.sheet.id, {compositionId, modelCounts: {[marine.id]: 8}})]
    expect(rosterStock(catalog, units, {}).required).toBe(9)
    expect(requirements(catalog, units).get(marine.key)).toBe(8)
})

test('duplicate roles and the same model from allied codices share one stock', () => {
    const command = catalog.units.find(u => u.name === 'Cadian Command Squad')
    const troops = requirements(catalog, [createUnit(command.sheet.id)])
    expect([...troops.values()].sort()).toEqual([1, 4])
    const copies = catalog.units.filter(u => u.name === 'Rotigus')
    const units = copies.map((u, i) => createUnit(u.sheet.id, {alliedFactionId: i ? 'ally' : ''}))
    const stock = rosterStock(catalog, units, addSet({}, copies[0].members, 'owned'))
    expect(stock.required).toBe(2)
    expect(stock.covered).toBe(1)
    expect(stock.groups).toHaveLength(1)
})

test('picker hides the filter for unrelated or wishlist-only models', () => {
    saveCollection(changeCount({}, regular, 'wishlist', 5))
    openPicker()
    expect(screen.queryByText(toggle)).toBeNull()
})

test('filter shows actual stock and missing roles and can be turned off', () => {
    saveCollection(changeCount({}, regular, 'owned', 7))
    openPicker()
    expect(screen.queryByText(/7 owned/)).toBeNull()
    fireEvent.click(screen.getByText(toggle))
    expect(screen.queryByText(other.name)).toBeNull()
    expect(screen.getByText(/7 owned/)).toBeTruthy()
    expect(screen.getByText(/Intercessor Sergeant ×1/)).toBeTruthy()
    fireEvent.click(screen.getByText(toggle))
    expect(screen.getByText(other.name)).toBeTruthy()
})

test('fully used squads stay visible', () => {
    roster.units = [createUnit(squad.sheet.id)]
    saveCollection(addSet({}, squad.members, 'owned'))
    openPicker()
    fireEvent.click(screen.getByText(toggle))
    expect(screen.getByText(/All used/)).toBeTruthy()
    expect(screen.getByText(squad.name)).toBeTruthy()
})

test('edit missing roles from the roster, consuming the wishlist and updating coverage', () => {
    roster.units = [createUnit(squad.sheet.id)]
    saveCollection(changeCount({}, regular, 'owned', 4))
    render(<CollectionCheck roster={roster}/>)
    fireEvent.click(screen.getByText('4 / 5'))
    expect(screen.getByText(squad.name)).toBeTruthy()
    fireEvent.click(screen.getByText('Add missing models to Wishlist'))
    expect(screen.getByText(/Already on Wishlist/)).toBeTruthy()
    expect(readCollection(catalog)[sergeant.key].wishlist).toBe(1)
    fireEvent.click(screen.getByText(sergeant.label))
    const modal = within(screen.getByRole('dialog'))
    fireEvent.click(modal.getByLabelText('+ Owned'))
    fireEvent.click(modal.getByText('Save'))
    expect(screen.getByText('5 / 5')).toBeTruthy()
    expect(readCollection(catalog)[sergeant.key].wishlist).toBe(0)
})
