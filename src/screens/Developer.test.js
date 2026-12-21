import React from 'react'
import {MemoryRouter, Routes, Route} from 'react-router-dom'
import {render, fireEvent, screen, within, waitFor} from '@testing-library/react'
import {main} from '../utilities/appState'
import Constants from '../Constants'
import Developer from './Developer'

const original = global.fetch
beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({ok: true})
    main.tgId = Constants.myTgId
    main.user = {id: 17}
})
afterEach(() => {
    global.fetch = original
    main.tgId = main.user = undefined
})

function openMenu() {
    render(<MemoryRouter initialEntries={['/developer']}>
        <Routes>
            <Route path="/developer" element={<Developer/>}/>
            <Route path="/" element={<p>Home</p>}/>
        </Routes>
    </MemoryRouter>)
}

test('direct navigation does not expose the menu to other users', () => {
    main.tgId = 123
    openMenu()
    expect(screen.getByText('Home')).toBeTruthy()
    expect(screen.queryByText('Messages')).toBeNull()
})

test('personal messages use the 40K database ID and preserve text', async () => {
    openMenu()
    const id = screen.getByLabelText(/User ID/)
    expect(id.value).toBe('17')
    fireEvent.change(id, {target: {value: '36'}})
    const message = 'Message & preview\n⚔️ + 1'
    fireEvent.change(screen.getByLabelText('Message'), {target: {value: message}})
    const button = screen.getByText('Send to user')
    fireEvent.click(button)
    await waitFor(() => expect(button.disabled).toBe(false))
    const [url, options] = fetch.mock.calls[0]
    expect(options.method).toBe('POST')
    expect(url.split('?')[0]).toBe(Constants.domain + '/users/send_personal_message')
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({id: '36', message})
})

test('broadcast requires valid text and explicit confirmation', async () => {
    openMenu()
    const button = screen.getByText('Send to everyone')
    const input = screen.getByLabelText('Message')
    for (const value of ['  ', 'a'.repeat(4097)]) {
        fireEvent.change(input, {target: {value}})
        expect(button.disabled).toBe(true)
    }
    fireEvent.change(input, {target: {value: 'Preview'}})
    fireEvent.click(button)
    expect(within(screen.getByRole('dialog')).getByText('Preview')).toBeTruthy()
    fireEvent.click(screen.getByText('Cancel'))
    expect(fetch).not.toHaveBeenCalled()
    fireEvent.click(button)
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Send to everyone'))
    await waitFor(() => expect(button.disabled).toBe(false))
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith(Constants.domain + '/users/send_mas_message?message=Preview', expect.objectContaining({method: 'POST'}))
})
