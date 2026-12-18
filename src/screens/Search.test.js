import React from 'react'
import {fireEvent, render, screen} from '@testing-library/react'
import {MemoryRouter, Route, Routes, useLocation} from 'react-router-dom'
import Search from './Search'
import {TabContext, createTabUiState} from '../navigation/TabContext'
import db from '../utilities/db'
import database from '../dataBase.json'

db.setDatabase(database, 'en')

function Target() {
    const {state} = useLocation()
    return <div>{state.unit.name} {state.focusId}</div>
}

function openSearch() {
    render(<TabContext.Provider value={{ui: createTabUiState()}}>
        <MemoryRouter>
            <Routes>
                <Route path="/" element={<Search />} />
                <Route path="/datasheet" element={<Target />} />
            </Routes>
        </MemoryRouter>
    </TabContext.Provider>)
    return screen.getByRole('searchbox')
}

test('opens the ability on the datasheet and remembers the search', async () => {
    const input = openSearch()
    expect(screen.queryByText('Filters')).toBeNull()
    fireEvent.change(input, {target: {value: 'Author of the Codex'}})
    const blur = jest.fn()
    input.addEventListener('blur', blur)
    fireEvent.keyDown(input, {key: 'Enter'})
    expect(blur).toHaveBeenCalledTimes(1)
    fireEvent.click(await screen.findByRole('button', {name: /Author of the Codex.*Roboute Guilliman/i}))
    const unit = db.data.datasheet.find(x => x.name === 'Roboute Guilliman')
    const ability = db.data.datasheet_ability.find(x => x.name === 'Author of the Codex' &&
        db.data.datasheet_datasheet_ability.some(link => link.datasheetId === unit.id && link.datasheetAbilityId === x.id))
    expect(screen.getByText('Roboute Guilliman ' + ability.id)).toBeTruthy()
    openSearch()
    fireEvent.click(screen.getByText('Author of the Codex'))
    expect(screen.getByRole('searchbox').value).toBe('Author of the Codex')
})

test('show all opens the full category', async () => {
    const input = openSearch()
    const scroll = jest.spyOn(window, 'scrollTo').mockImplementation(() => {})
    fireEvent.change(input, {target: {value: 'intercessor'}})
    fireEvent.click((await screen.findAllByText(/^Show all/))[0])
    expect(screen.queryByText(/^Show all/)).toBeNull()
    fireEvent.click(screen.getByText('Filters'))
    fireEvent.click(screen.getByRole('switch', {name: 'Hide Combat Patrol'}))
    fireEvent.change(input, {target: {value: ''}})
    expect(screen.queryByText('Filters')).toBeNull()
    scroll.mockRestore()
})
