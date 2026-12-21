import React from 'react'
import {fireEvent, render, screen, within} from '@testing-library/react'
import {MemoryRouter, Routes, Route} from 'react-router-dom'
import Collection from './Collection'
import {createCatalog, armyPoints, unitSections} from './catalog'
import {addSet, changeCount, parseCollection, readCollection, saveCollection, serialize, total} from './storage'
import {spreadsheet} from './CollectionExport'
import Constants from '../Constants'

const db = require('../utilities/db')
db.setDatabase(require('../dataBase.json'))
const catalog = createCatalog(db.data)
const squad = catalog.units.find(u => u.name === 'Intercessor Squad')
const marine = squad.members.find(m => m.label === 'Intercessor')
const faction = catalog.sections.find(s => s.units.includes(squad))
beforeEach(() => localStorage.clear())

function open(state) {
    render(<MemoryRouter initialEntries={[{pathname: '/collection', state}]}>
        <Routes>
            <Route path="/collection" element={<Collection/>}/>
            <Route path="/collection/models" element={<Collection/>}/>
            <Route path="/datasheet" element={<p>Unit details</p>}/>
        </Routes>
    </MemoryRouter>)
}

test('every non-patrol model is accessible and has a stable key', () => {
    const patrol = new Set(db.data.publication.filter(p => p.isCombatPatrol).map(p => p.id))
    const ids = new Set(db.data.datasheet.filter(s => !patrol.has(s.publicationId)).map(s => s.id))
    const all = catalog.sections.flatMap(s => s.units)
    expect(all.length).toBe(ids.size)
    expect(catalog.sections.length).toBe(Constants.grandFactions.flatMap(g => g.factions).length)
    expect(unitSections(all).flatMap(g => g.units).length).toBe(all.length)
    expect(db.data.miniature.filter(m => ids.has(m.datasheetId) && !catalog.byId[m.id])).toEqual([])
    expect(all.filter(u => !u.members.length || !u.members.some(m => m.amount)).map(u => u.name)).toEqual([])
})

test('shared codices count once and different Nob roles stay distinct', () => {
    const copies = catalog.units.filter(u => u.name === 'Rotigus')
    expect(copies.length).toBeGreaterThan(1)
    const rows = addSet({}, copies[0].members, 'owned')
    expect(armyPoints(copies, rows)).toBe(copies[0].points)
    expect(spreadsheet(rows, catalog).split('\r\n')).toHaveLength(2)
    const keys = ['Boyz', 'Kommandos'].map(name => catalog.units.find(u => u.name === name).members.find(m => m.label === 'Nob').key)
    expect(keys[0]).not.toBe(keys[1])
})

test('new IDs, old names and unknown models survive local storage', () => {
    const rows = changeCount({}, marine, 'owned', 8)
    const raw = serialize(rows)
    const replacement = {...marine, id: 'new'}
    expect(parseCollection(raw, {byId: {}, byName: {[marine.key]: replacement}})[marine.key].id).toBe('new')
    expect(parseCollection(raw, {byId: {}, byName: {}})).toEqual(rows)
})

test('add a squad, edit its models, mark painted and visit the datasheet', () => {
    saveCollection(changeCount({}, marine, 'wishlist', 6))
    open({mode: 'army', id: faction.id})
    const section = screen.getByText(squad.name).closest('section')
    fireEvent.click(within(section).getByText('Add Unit'))
    const rows = readCollection(catalog)
    expect(rows[marine.key]).toMatchObject({owned: 4, wishlist: 2})
    expect(total(rows, 'owned')).toBe(5)
    expect(armyPoints(catalog.units, rows)).toBe(squad.points)
    fireEvent.click(within(section).getByLabelText('Edit Intercessor'))
    fireEvent.click(screen.getByText('Mark all as painted'))
    fireEvent.click(screen.getByText('Save'))
    expect(readCollection(catalog)[marine.key]).toMatchObject({assembled: 4, painted: 4})
    fireEvent.click(screen.getByText(squad.name))
    expect(screen.getByText('Unit details')).toBeTruthy()
})

test('home opens the personal army and the army leads straight to adding miniatures', () => {
    saveCollection(addSet({}, squad.members, 'owned'))
    open()
    fireEvent.click(screen.getByText(faction.name))
    expect(screen.getByText(squad.name)).toBeTruthy()
    fireEvent.click(screen.getByText('Add miniatures'))
    expect(screen.getByText(squad.name)).toBeTruthy()
    expect(screen.queryByText('Add miniatures')).toBeNull()
})

test('the tab opens personal collection, exports CSV and navigates to the catalogue', () => {
    const TabShell = require('../navigation/TabShell').default
    const Header = require('../components/Header').default
    window.scrollTo = jest.fn()
    render(<TabShell>
        <Header/>
        <Routes>
            <Route path="/" element={<span>Home</span>}/>
            <Route path="/collection" element={<Collection/>}/>
            <Route path="/collection/models" element={<Collection/>}/>
        </Routes>
    </TabShell>)
    fireEvent.click(screen.getByRole('button', {name: 'Collection'}))
    expect(screen.getByText('Your collection is empty')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Export collection'))
    expect(screen.getByText('CSV (Excel)')).toBeTruthy()
    expect(screen.getByText('Download')).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('dialog'), {key: 'Escape'})
    fireEvent.click(screen.getByText('Add miniatures'))
    expect(screen.queryByLabelText('Export collection')).toBeNull()
    fireEvent.click(screen.getByText(faction.name))
    expect(screen.getByText(squad.name)).toBeTruthy()
})

test('a fulfilled wish remains until leaving the wish list', () => {
    saveCollection(changeCount({}, marine, 'wishlist', 4))
    open({mode: 'wishlist'})
    const section = screen.getByText(squad.name).closest('section')
    fireEvent.click(within(section).getByText('Add Unit'))
    expect(readCollection(catalog)[marine.key].wishlist).toBe(0)
    expect(screen.getByText('Intercessor')).toBeTruthy()
})
