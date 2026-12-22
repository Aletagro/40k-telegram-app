import {main} from '../utilities/appState'
import {collectionSnapshot, saveCollection, serialize, storeCollection} from './storage'
import {flushCollection, syncCollection, watchCollectionExit} from './sync'

const db = require('../utilities/db')
db.setDatabase(require('../dataBase.json'))

function sentCollection(body) {
    const {collections} = JSON.parse(body)
    expect(typeof collections).toBe('string')
    return JSON.parse(collections)
}

const originalFetch = global.fetch
const rows = {hero: {id: 'hero', name: 'Hero', owned: 3, assembled: 2, painted: 1, wishlist: 0}}
const compactHero = {id: 'hero', name: 'Hero', o: 3, a: 2, p: 1}
const snapshot = () => JSON.parse(collectionSnapshot())
const remote = (version, day = 1) => ({...JSON.parse(serialize(rows, version, '2026-01-0' + day + 'T00:00:00Z')), totalPoints: 0})
let id = 0
beforeEach(() => {
    localStorage.clear()
    global.fetch = jest.fn().mockResolvedValue({ok: true})
    main.tgId = ++id
    main.user = {id, collections_40k: null}
})
afterEach(() => {
    global.fetch = originalFetch
    jest.restoreAllMocks()
})

test('downloads once on a new device, coalesces edits and sends only on hide', async () => {
    const stop = watchCollectionExit()
    main.user.collections_40k = remote(4)
    syncCollection(main.user)
    expect(snapshot()).toEqual(remote(4))
    await flushCollection()
    saveCollection({})
    const first = snapshot()
    saveCollection(rows)
    expect(snapshot().version).toBe(5)
    expect(first.version).toBe(5)
    expect(snapshot().updatedAt > first.updatedAt).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
    jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('pagehide'))
    await flushCollection()
    await flushCollection()
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, options] = fetch.mock.calls[0]
    const {pathname, searchParams, origin} = new URL(url)
    expect(origin).toBe('https://40k.aoscom.online')
    expect(pathname).toBe('/users/collections')
    expect([...searchParams]).toEqual([['id', String(id)]])
    expect(options).toMatchObject({method: 'PUT', keepalive: true, headers: {'Content-Type': 'application/json'}})
    expect(sentCollection(options.body)).toStrictEqual({...snapshot(), totalPoints: 0, models: [compactHero]})
    saveCollection({})
    await flushCollection()
    expect(snapshot()).toMatchObject({version: 5, models: []})
    expect(fetch).toHaveBeenCalledTimes(2)
    stop()
})

test.each([
    [remote(2), remote(2), false],
    [remote(3), remote(2, 2), true],
    [remote(2), remote(3), false],
    [remote(2, 2), remote(2), true],
    [remote(2), remote(2, 2), false],
    [remote(1), null, true],
    [null, null, false]
])('startup reconciles version then date %#', async (local, server, send) => {
    if (local) storeCollection(JSON.stringify(local))
    main.user.collections_40k = server && JSON.stringify(server)
    await syncCollection(main.user)
    await flushCollection()
    expect(snapshot()).toEqual(send ? local : server)
    expect(fetch).toHaveBeenCalledTimes(send ? 1 : 0)
})

test('missing API field keeps changes local and accounts are isolated', async () => {
    saveCollection(rows)
    syncCollection({id, collections_aos: remote(9)})
    expect(snapshot().version).toBe(1)
    await flushCollection()
    expect(fetch).not.toHaveBeenCalled()
    main.tgId = null
    main.vkId = String(id)
    expect(collectionSnapshot()).toBeNull()
})

test('failed upload keeps the snapshot locally without retrying on hide', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    fetch.mockRejectedValueOnce(new Error('offline'))
    saveCollection(rows)
    const before = snapshot()
    await syncCollection(main.user)
    expect(snapshot()).toEqual(before)
    await flushCollection()
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(main.user.collections_40k).toBeNull()
})

test('a save during an upload cannot be marked synced by the old response', async () => {
    let finish
    fetch.mockImplementationOnce(() => new Promise(resolve => {finish = resolve}))
    syncCollection(main.user)
    saveCollection(rows)
    const first = flushCollection()
    saveCollection({})
    const second = flushCollection()
    finish({ok: true})
    await Promise.all([first, second])
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(JSON.parse(main.user.collections_40k).models).toEqual([])
})

test('a profile refresh on resume cannot overwrite unsent local changes', async () => {
    syncCollection(main.user)
    saveCollection(rows)
    const edited = snapshot()
    syncCollection({...main.user, collections_40k: remote(8)})
    expect(snapshot()).toEqual(edited)
    expect(fetch).not.toHaveBeenCalled()
    await flushCollection()
    expect(fetch).toHaveBeenCalledTimes(1)
})

test('malformed server data cannot replace a valid local collection or trigger a PUT', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    saveCollection(rows)
    const before = snapshot()
    main.user.collections_40k = {...remote(8), models: [{...rows.hero, painted: 10}]}
    syncCollection(main.user)
    await flushCollection()
    expect(snapshot()).toEqual(before)
    expect(fetch).not.toHaveBeenCalled()
})

test.each([true, false])('compact server records round-trip, string input: %s', async asString => {
    const compact = {...remote(2), models: [
        {id: 'uuid', name: 'Saurus Warriors', o: 10},
        {id: 'hero', name: 'Hero', w: 2}
    ]}
    main.user.collections_40k = asString ? JSON.stringify(compact) : compact
    await syncCollection(main.user)
    expect(snapshot().models).toEqual([
        {id: 'uuid', name: 'Saurus Warriors', owned: 10, assembled: 0, painted: 0, wishlist: 0},
        {id: 'hero', name: 'Hero', owned: 0, assembled: 0, painted: 0, wishlist: 2}
    ])
    expect(fetch).not.toHaveBeenCalled()
    saveCollection(snapshot().models)
    await flushCollection()
    expect(sentCollection(fetch.mock.calls[0][1].body).models).toStrictEqual(compact.models)
})

test('large collections use a regular PUT even on exit', async () => {
    syncCollection(main.user)
    const models = Array.from({length: 1000}, (_, i) => ({
        ...rows.hero, id: String(i), name: 'Миниатюра из коллекции ' + i
    }))
    saveCollection(models)
    await flushCollection()
    const [url, options] = fetch.mock.calls[0]
    expect(new URL(url).search).toBe(`?id=${id}`)
    expect(new Blob([options.body]).size).toBeGreaterThan(64 * 1024)
    expect(options.keepalive).toBe(false)
    expect(sentCollection(options.body).models).toHaveLength(models.length)
})

test('422 stops resending the same collection on hide but permits the next edit', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    saveCollection(rows)
    const original = snapshot()
    fetch.mockResolvedValueOnce({ok: false, status: 422})
    await syncCollection(main.user)
    await flushCollection()
    await flushCollection()
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(snapshot()).toEqual(original)
    expect(main.user.collections_40k).toBeNull()
    saveCollection({})
    await flushCollection()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(sentCollection(fetch.mock.calls[1][1].body)).toEqual({...snapshot(), totalPoints: 0})
})

test('only a valid server copy restores unreadable local storage', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    storeCollection('broken')
    await syncCollection(main.user)
    expect(collectionSnapshot()).toBe('broken')
    main.user.collections_40k = JSON.stringify(remote(3))
    await syncCollection(main.user)
    expect(snapshot()).toEqual(remote(3))
    await flushCollection()
    expect(fetch).not.toHaveBeenCalled()
})

test('backfills estimated points for owned models only, keeping the original revision', async () => {
    const {getCatalog} = require('./catalog')
    const unit = getCatalog().units.find(u => u.name === 'Intercessor Squad')
    const {id: modelId, name} = unit.members[0]
    main.user.collections_40k = {version: 7, updatedAt: remote(7).updatedAt,
        models: [{id: modelId, name, o: unit.size, w: 10}]}
    await syncCollection(main.user)
    await flushCollection()
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(sentCollection(fetch.mock.calls[0][1].body)).toMatchObject({
        totalPoints: unit.points, version: 7, updatedAt: remote(7).updatedAt
    })
    saveCollection({})
    await flushCollection()
    expect(sentCollection(fetch.mock.calls[1][1].body).totalPoints).toBe(0)
})
