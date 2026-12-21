import {sendBroadcast, sendPersonalMessage} from './messages'

const originalFetch = global.fetch
beforeEach(() => {
    jest.useFakeTimers()
    global.fetch = jest.fn()
})
afterEach(() => {
    global.fetch = originalFetch
    jest.useRealTimers()
})

test('a broadcast waits five minutes without resending or following redirects', async () => {
    fetch.mockImplementation((url, {signal}) => new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')))
    }))
    const result = sendBroadcast('Test')
    const {signal, redirect} = fetch.mock.calls[0][1]
    expect(redirect).toBe('error')
    jest.advanceTimersByTime(30000)
    expect(await sendBroadcast('Test')).toMatch(/already/)
    jest.advanceTimersByTime(269999)
    expect(signal.aborted).toBe(false)
    jest.advanceTimersByTime(1)
    expect(await result).toMatch(/5 minutes/)
    jest.advanceTimersByTime(300000)
    expect(fetch).toHaveBeenCalledTimes(1)
})

test.each([sendBroadcast, () => sendPersonalMessage(5, 'Test')])('no retry after server or network error %#', async send => {
    fetch.mockResolvedValueOnce({ok: false, status: 504}).mockRejectedValueOnce(new Error('offline'))
    expect(await send('Test')).toMatch(/504/)
    jest.advanceTimersByTime(600000)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(await send('Test')).toMatch(/not confirmed/)
    jest.advanceTimersByTime(600000)
    expect(fetch).toHaveBeenCalledTimes(2)
})

test('successful broadcasts cancel their timer', async () => {
    fetch.mockResolvedValue({ok: true})
    expect(await sendBroadcast('Test')).toBeNull()
    jest.advanceTimersByTime(300000)
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(false)
    expect(fetch).toHaveBeenCalledTimes(1)
})
