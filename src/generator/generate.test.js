import {embark} from './transports'
import {arm} from './weapons'
import {getUnitWargearPoints, sanitizeLoadouts} from '../utilities/wargearModel'
import React from 'react'
import {act} from 'react'
import {addSet, saveCollection} from '../collection/storage'
import {fireEvent, render, screen} from '@testing-library/react'
import {MemoryRouter, Route, Routes} from 'react-router-dom'
import {roster} from '../utilities/appState'
import {generatedNote} from './origin'
import GeneratedBadge from './GeneratedBadge'
import {createUnit, resetRoster, getRosterPoints, serializeRoster, hydrateRoster} from '../utilities/rosterModel'
import {getRosterIssues} from '../utilities/rosterValidation'
import {getFactionDetachments} from '../utilities/utils'
import {createCatalog} from '../collection/catalog'
import {requirements} from '../collection/inventory'
import {matches, profile, styles} from './archetypes'
import {stylePool, availableStyles, battleSize, generate} from './generate'
import Generator from './Generator'

const db = require('../utilities/db')
db.setDatabase(require('../dataBase.json'))
const catalog = createCatalog(db.data)
const army = catalog.sections.find(a => a.name === 'Space Marines')
const sheet = name => army.units.find(u => u.name === name)
const squad = sheet('Intercessor Squad')
const captain = sheet('Captain')
const faction = {id: army.id, name: army.name}
const detachment = getFactionDetachments(army.id).find(d => d.name === 'Gladius Task Force') || getFactionDetachments(army.id)[0]
const options = {base: {units: [], factionId: army.id}, catalog, limit: 1500,
    detachmentIds: [detachment.id], excluded: [], required: []}

beforeEach(() => {
    resetRoster()
    localStorage.clear()
})

test('distinct legal variants honour size, mandatory and excluded sheets without touching the active list', async () => {
    roster.name = 'Untouched'
    const original = roster.units
    const result = await generate({...options, required: [squad.sheet.id], excluded: [captain.sheet.id]})
    expect(roster.name).toBe('Untouched')
    expect(roster.units).toBe(original)
    expect(result.results).toHaveLength(3)
    expect(new Set(result.results.map(r => r.draft.units.map(u => u.compositionId).sort().join())).size).toBe(3)
    for (const {draft, points} of result.results) {
        Object.assign(roster, draft)
        expect(roster.detachmentIds).toEqual(options.detachmentIds)
        expect(roster.units.some(u => u.datasheetId === squad.sheet.id)).toBe(true)
        expect(roster.units.some(u => u.datasheetId === captain.sheet.id)).toBe(false)
        expect(roster.units.filter(u => u.isWarlord)).toHaveLength(1)
        expect(getRosterIssues()).toEqual([])
        expect(points).toBe(getRosterPoints())
        expect(points).toBeLessThanOrEqual(1500)
        expect(battleSize(1500).pointsLimit).toBe(2000)
    }
})

test.each(['owned', 'assembled', 'painted'])('complete uses only remaining %s miniatures and preserves existing selections', async field => {
    const leader = createUnit(captain.sheet.id, {isWarlord: true, loadouts: {saved: {}}})
    const base = {...options.base, units: [leader], id: 41, name: 'My army'}
    const rows = Object.fromEntries([...captain.members, ...squad.members].map(m => [m.key, {[field]: m.amount}]))
    const result = await generate({...options, base, field, rows})
    expect(result.results).toHaveLength(1)
    const {draft} = result.results[0]
    expect(draft.units).toHaveLength(2)
    expect(draft.units[0]).toEqual({...leader, attachedToUid: draft.units[1].uid})
    expect(leader.attachedToUid).toBe('')
    expect(draft.units[0]).not.toBe(leader)
    expect(draft.id).toBe(41)
    expect(draft.units[1].datasheetId).toBe(squad.sheet.id)
    for (const [key, amount] of requirements(catalog, draft.units)) expect(amount).toBeLessThanOrEqual(rows[key][field])
})

test('missing role in locked units is reported even with extra regular models', async () => {
    const base = {...options.base, units: [createUnit(squad.sheet.id)]}
    const regular = squad.members.find(m => m.label === 'Intercessor')
    const rows = {[regular.key]: {painted: 12}}
    const result = await generate({...options, base, field: 'painted', rows})
    expect(result.missing).toEqual([{name: expect.stringContaining('Sergeant'), count: 1}])
})

test('does not silently relax an impossible requirement', async () => {
    const result = await generate({...options, detachmentIds: [], limit: 1, required: [squad.sheet.id]})
    expect(result.error).toContain(squad.name)
    expect(result.results).toBeUndefined()
})

test('opening a generated list asks before replacing a draft', async () => {
    const scroll = jest.spyOn(window, 'scrollTo').mockImplementation(() => {})
    roster.units = [createUnit(captain.sheet.id)]
    const original = roster.units
    render(<MemoryRouter initialEntries={[{pathname: '/generator', state: {faction, grandFaction: army.group}}]}>
        <Routes>
            <Route path="/generator" element={<Generator/>}/>
            <Route path="/builder" element={<span>Builder opened</span>}/>
        </Routes>
    </MemoryRouter>)
    fireEvent.click(screen.getByText('Generate army list'))
    fireEvent.click(await screen.findByText('Open in Builder', {}, {timeout: 8000}))
    expect(roster.units).toBe(original)
    fireEvent.click(screen.getByText('Confirm'))
    expect(screen.getByText('Builder opened')).toBeTruthy()
    expect(roster.units).not.toBe(original)
    expect(roster.note).toBe(generatedNote('balanced', roster.units))
    expect(getRosterIssues()).toEqual([])
    scroll.mockRestore()
}, 10000)

test('collection entry checks updated stock again when the user opens the preview', async () => {
    const scroll = jest.spyOn(window, 'scrollTo').mockImplementation(() => {})
    saveCollection(addSet({}, [...captain.members, ...squad.members], 'owned'))
    render(<MemoryRouter initialEntries={[{pathname: '/generator', state: {faction, field: 'owned', grandFaction: army.group}}]}>
        <Generator/>
    </MemoryRouter>)
    fireEvent.click(screen.getByText('Generate army list'))
    const open = await screen.findByText('Open in Builder', {}, {timeout: 10000})
    expect(screen.getByText('ATTACHED UNITS')).toBeTruthy()
    expect(screen.getByText('5 × Intercessor Squad')).toBeTruthy()
    expect(screen.getByText('Warlord')).toBeTruthy()
    expect(roster.units).toEqual([])
    act(() => saveCollection({}))
    fireEvent.click(open)
    expect(screen.getByRole('dialog').textContent).toContain('Missing models')
    expect(roster.units).toEqual([])
    scroll.mockRestore()
}, 15000)

test('disabling leaders and enhancements leaves ordinary characters alone', async () => {
    const rows = addSet({}, [...captain.members, ...squad.members], 'owned')
    const {results} = await generate({...options, rows, field: 'owned', autoAttach: false, enhancements: false})
    expect(results[0].draft.units).toHaveLength(2)
    expect(results[0].draft.units.every(u => !u.attachedToUid && !u.enhancementId)).toBe(true)
})

test('Gladius gives only one enhancement to the combined squad', async () => {
    const rows = addSet({}, [...captain.members, ...squad.members], 'owned')
    const {results} = await generate({...options, rows, field: 'owned'})
    Object.assign(roster, results[0].draft)
    expect(roster.units.filter(u => u.enhancementId)).toHaveLength(1)
    expect(roster.units.find(u => u.attachedToUid).datasheetId).toBe(captain.sheet.id)
    expect(getRosterIssues()).toEqual([])
})

test('a required allied assassin uses allied pricing and never becomes Warlord', async () => {
    const assassin = catalog.units.find(u => u.name === 'Callidus Assassin')
    const rows = addSet({}, [...captain.members, ...assassin.members], 'owned')
    const args = {...options, required: [assassin.sheet.id], rows, field: 'owned'}
    expect((await generate(args)).results).toBeUndefined()
    const {results} = await generate({...args, allowAllies: true})
    Object.assign(roster, results[0].draft)
    const ally = roster.units.find(u => u.datasheetId === assassin.sheet.id)
    expect(ally.alliedFactionId).toBeTruthy()
    expect(ally.isWarlord).toBe(false)
    expect(db.data.unit_composition.find(c => c.id === ally.compositionId).points).toBe(100)
    expect(getRosterIssues()).toEqual([])
})

test('Death Guard keeps existing attachments and pairs a different second leader across two detachments', async () => {
    const army = catalog.sections.find(a => a.name === 'Death Guard')
    const detachments = getFactionDetachments(army.id)
    const ids = ['Paragons of Putrescence', 'Champions of Contagion'].map(name => detachments.find(d => d.name === name).id)
    const [troops, first, second] = ['Plague Marines', 'Tallyman', 'Lord of Poxes'].map(name => army.units.find(u => u.name === name))
    const target = createUnit(troops.sheet.id)
    const leader = createUnit(first.sheet.id, {attachedToUid: target.uid, isWarlord: true})
    const base = {units: [target, leader], factionId: army.id, detachmentIds: ids}
    const args = {...options, base, required: [second.sheet.id], detachmentIds: ids}
    const {results} = await generate(args)
    Object.assign(roster, results[0].draft)
    expect(roster.detachmentIds).toEqual(ids)
    expect(roster.units[1]).toEqual(leader)
    expect(roster.units[2].attachedToUid).toBe(target.uid)
    expect(getRosterIssues()).toEqual([])
    expect((await generate({...args, limit: 1000})).results).toBeUndefined()
})

test('advanced options start with optional allies off and can be changed independently', () => {
    render(<MemoryRouter initialEntries={[{pathname: '/generator', state: {faction, grandFaction: army.group}}]}>
        <Generator/>
    </MemoryRouter>)
    fireEvent.click(screen.getByText('More options'))
    const leaders = screen.getByRole('switch', {name: 'Auto-attach leaders'})
    const enhancements = screen.getByRole('switch', {name: 'Auto-select enhancements'})
    const allies = screen.getByRole('switch', {name: 'Allow allies'})
    expect(leaders.getAttribute('aria-checked')).toBe('true')
    expect(allies.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(allies)
    fireEvent.click(leaders)
    expect(allies.getAttribute('aria-checked')).toBe('true')
    expect(leaders.getAttribute('aria-checked')).toBe('false')
    expect(enhancements.getAttribute('aria-checked')).toBe('true')
})

test('archetypes respect the model pool, excluded sheets and faction', () => {
    const candidates = stylePool({...options, battleSizeId: battleSize(options.limit).id})
    const marines = availableStyles({...options, candidates})
    expect(marines).toContain('mechanised')
    expect(marines).toContain('armoured')
    expect(marines).toContain('gunline')
    expect(marines).not.toContain('monster')
    const rows = addSet({}, [...captain.members, ...squad.members], 'owned')
    expect(availableStyles({...options, candidates, field: 'owned', rows})).not.toContain('armoured')
    expect(availableStyles({...options, candidates, field: 'owned', rows, excluded: [captain.sheet.id]})).toEqual(['balanced'])
    expect(styles).toHaveLength(14)
})

test('armoured results satisfy the style, points and rules while retaining the mandatory squad', async () => {
    const {results} = await generate({...options, style: 'armoured', required: [squad.sheet.id]})
    expect(results.length).toBeGreaterThan(0)
    for (const {draft, style} of results) {
        Object.assign(roster, draft)
        expect(style).toBe('armoured')
        expect(matches(style, draft.units.map(profile))).toBe(true)
        expect(roster.units.some(u => u.datasheetId === squad.sheet.id)).toBe(true)
        expect(getRosterIssues()).toEqual([])
    }
})

test('ranged output depends on actual weapon stats and deep strike on the datasheet abilities', () => {
    const stats = name => profile(createUnit(sheet(name).sheet.id))
    expect(stats('Terminator Squad').deep).toBe(true)
    expect(stats('Intercessor Squad').deep).toBe(false)
    expect(stats('Gladiator Lancer').antiTank).toBeGreaterThan(stats('Intercessor Squad').antiTank)
    expect(stats('Gladiator Lancer').gunline).toBe(true)
})

test('playstyle help never selects a style', () => {
    render(<MemoryRouter initialEntries={[{pathname: '/generator', state: {faction, grandFaction: army.group}}]}>
        <Generator/>
    </MemoryRouter>)
    const balanced = screen.getByRole('button', {name: 'Balanced'})
    expect(balanced.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', {name: 'Info — Armoured'}))
    expect(screen.getByRole('dialog').textContent).toContain('vehicles')
    expect(balanced.getAttribute('aria-pressed')).toBe('true')
})

test('transports reserve whole squads including leaders and respect bulky armour', () => {
    const unit = name => createUnit(sheet(name).sheet.id)
    const vehicle = unit('Impulsor')
    const troops = unit('Intercessor Squad')
    const leader = createUnit(captain.sheet.id, {attachedToUid: troops.uid})
    const plan = embark([vehicle, unit('Impulsor'), troops, leader])
    expect(plan.size).toBe(1)
    expect(plan.get(vehicle)).toMatchObject({used: 6, group: [troops, leader]})
    const terminators = unit('Terminator Squad')
    expect(embark([vehicle, terminators]).size).toBe(0)
    const tank = unit('Land Raider')
    expect(embark([tank, terminators]).get(tank)?.used).toBe(10)
    const large = db.data.unit_composition.find(c => c.datasheetId === troops.datasheetId && c.points > profile(troops).points)
    expect(embark([vehicle, {...troops, compositionId: large.id}]).size).toBe(0)
})

test('special weapons respect builder limits and remaining points', () => {
    const troops = createUnit(squad.sheet.id)
    arm([troops], [troops], 'gunline', 0)
    expect(Object.keys(troops.loadouts).length).toBeGreaterThan(0)
    expect(getUnitWargearPoints(troops)).toBe(0)
    expect(sanitizeLoadouts(troops)).toEqual(troops.loadouts)
})

test('mechanised variants have real passengers and legal totals', async () => {
    const {results} = await generate({...options, required: [squad.sheet.id], style: 'mechanised'})
    expect(results?.length).toBeGreaterThan(0)
    for (const {draft, passengers, points} of results) {
        expect(passengers.length).toBeGreaterThan(0)
        expect(passengers.length).toBe(draft.units.filter(u => profile(u).transport).length)
        Object.assign(roster, draft)
        expect(getRosterPoints()).toBe(points)
        expect(points).toBeLessThanOrEqual(options.limit)
        expect(getRosterIssues()).toEqual([])
    }
})

test('generated style survives save, reorder and gear edits but tracks the squad composition', () => {
    roster.units = [createUnit(squad.sheet.id), createUnit(captain.sheet.id)]
    roster.note = generatedNote('gunline', roster.units)
    const saved = serializeRoster()
    const badge = render(<GeneratedBadge list={saved}/>)
    expect(screen.getByText(/Generated.*Gunline/)).toBeTruthy()
    hydrateRoster(saved)
    roster.units.reverse()
    roster.units[0].attachedToUid = roster.units[1].uid
    roster.units[0].loadouts = {saved: {}}
    roster.units[0].isWarlord = true
    expect(serializeRoster().note).toBe(saved.note)
    roster.units.pop()
    badge.rerender(<GeneratedBadge list={roster}/>)
    expect(screen.queryByText(/Generated/)).toBeNull()
    expect(serializeRoster().note).toBe('')
    hydrateRoster(saved)
    roster.units[0].compositionId = db.data.unit_composition.find(c =>
        c.datasheetId === squad.sheet.id && c.id !== roster.units[0].compositionId).id
    expect(serializeRoster().note).toBe('')
    roster.note = 'Player note'
    expect(serializeRoster().note).toBe('Player note')
})

test('1000 point generator accepts a 3 DP detachment independently of the open roster', async () => {
    const large = getFactionDetachments(army.id).find(d => d.detachmentPointsCost === 3)
    const {results} = await generate({...options, limit: 1000, detachmentIds: [large.id]})
    expect(results?.length).toBeGreaterThan(0)
    for (const {draft} of results) {
        expect(draft.detachmentIds).toEqual([large.id])
        Object.assign(roster, draft)
        expect(getRosterIssues()).toEqual([])
    }
})
