import React from 'react'
import {fireEvent, render, screen} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import Datasheet from './Datasheet'
import db from '../utilities/db'
import database from '../dataBase.json'

test('Prince Yriel opens Strategic Commander from his faction abilities', () => {
    db.setDatabase(database, 'en')
    const unit = db.data.datasheet.find(item => item.name === 'Prince Yriel')
    render(<MemoryRouter initialEntries={[{pathname: '/datasheet', state: {unit}}]}><Datasheet /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', {name: 'Strategic Commander'}))
    expect(screen.getByText(/At the start of the battle round, if a model/i)).toBeTruthy()
})
