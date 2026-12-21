import React, {useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'
import {MemoryRouter, UNSAFE_NavigationContext as NavigationContext, useLocation} from 'react-router-dom'
import {TabContext, createTabUiState} from './TabContext'
import {t} from '../utilities/i18n'
import map from 'lodash/map'
import find from 'lodash/find'
import includes from 'lodash/includes'
import './tabs.css'

const TABS = [
    {id: 'main', root: '/', label: 'Main', icon: 'home'},
    {id: 'builder', root: '/userLists', label: 'Builder', icon: 'banner'},
    {id: 'dashboard', root: '/dashboard', label: 'Dashboard', icon: 'swords'},
    {id: 'collection', root: '/collection', label: 'Collection', icon: 'collection'}
]

const builderPaths = [
    '/userLists', '/builder', '/chooseGrandFaction', '/chooseFaction', '/addUnit',
    '/chooseDetachment', '/chooseEnhancement', '/chooseForceDisposition',
    '/chooseUnitAllegiance', '/chooseWargear', '/chooseAttach', '/export', '/pasteList'
]
const dashboardPaths = [
    '/dashboard', '/gameHistory', '/gameArmies', '/gameChooseArmy', '/gameMission',
    '/gameChooseMission', '/gameChooseDetachments', '/gameBattlefield', '/game'
]

export const getRouteTab = pathname => {
    if (pathname === '/collection' || pathname === '/collection/models') return 'collection'
    if (pathname === '/') return 'main'
    if (includes(builderPaths, pathname)) return 'builder'
    if (includes(dashboardPaths, pathname)) return 'dashboard'
    return null
}

const Stack = ({tab, active, onOpen, controllers, children}) => {
    const context = useContext(NavigationContext)
    const location = useLocation()
    const positions = useRef(new Map())
    const currentKey = useRef(location.key)
    const activeRef = useRef(active)
    const [headerAction, setHeaderAction] = useState(null)
    const [ui] = useState(createTabUiState)

    const remember = useCallback(() => {
        if (activeRef.current) {
            positions.current.set(currentKey.current, window.scrollY)
        }
    }, [])

    const navigator = useMemo(() => {
        const route = method => (to, state, options) => {
            remember()
            const pathname = typeof to === 'string' ? to.split(/[?#]/)[0] : to.pathname
            const target = getRouteTab(pathname)

            if (target && target !== tab.id) {
                const destination = typeof to === 'string' ? {pathname: to, state} : {...to, state}
                onOpen(target, destination)
            } else {
                context.navigator[method](to, state, options)
            }
        }

        return {
            ...context.navigator,
            push: route('push'),
            replace: route('replace'),
            go: delta => {
                remember()
                context.navigator.go(delta)
            }
        }
    }, [context.navigator, onOpen, remember, tab.id])

    useLayoutEffect(() => {
        currentKey.current = location.key
        activeRef.current = active
        controllers.current[tab.id] = remember
        if (active) {
            window.scrollTo(0, positions.current.get(location.key) || 0)
        }
    }, [active, location.key, controllers, remember, tab.id])

    useEffect(() => {
        if (!active) return
        const back = window.Telegram?.WebApp?.BackButton
        const handler = () => navigator.go(-1)
        if (location.pathname === tab.root) back?.hide()
        else back?.show()
        back?.onClick(handler)
        return () => back?.offClick(handler)
    }, [active, location.pathname, navigator, tab.root])

    const navigationContext = useMemo(() => ({...context, navigator}), [context, navigator])
    const tabContext = useMemo(() => ({active, root: tab.root, tab: tab.id, ui, headerAction, setHeaderAction}), [active, tab, ui, headerAction])

    return <TabContext.Provider value={tabContext}>
        <NavigationContext.Provider value={navigationContext}>
            {children}
        </NavigationContext.Provider>
    </TabContext.Provider>
}

const TabIcon = ({name}) => <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.7' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
    {name === 'collection' ? <>
        <path d="m12 2 10 5v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10M7 4.5l10 5V14"/>
    </> : name === 'home' ? <>
        <path d='m3 10 9-7 9 7v11H3Z'/><path d='M9 21v-8h6v8'/>
    </> : name === 'banner' ? <>
        <path d='M2 4h20M12 1v3M12 16v7'/><path d='M4 4h16v15l-8-3-8 3V4Z'/>
    </> : <>
        <path d='m14.5 17.5 3-3L4 1H1v3l13.5 13.5ZM13 19l6-6M16 16l4 4M19 21l2-2M14.5 6.5 20 1h3v3l-5.5 5.5M5 13l6 6M8 16l-4 4M3 19l2 2'/>
    </>}
</svg>

const TabShell = ({children, overlay}) => {
    const [active, setActive] = useState('main')
    const activeId = useRef('main')
    const [workspaces, setWorkspaces] = useState({main: {version: 0, entries: ['/']}})
    const controllers = useRef({})
    const [keyboard, setKeyboard] = useState(false)

    useEffect(() => {
        const viewport = window.visualViewport
        if (!viewport) return
        let baseline = viewport.height
        const update = () => {
            const editing = document.activeElement?.matches('input, textarea, [contenteditable="true"]')
            if (!editing) baseline = Math.max(baseline, viewport.height)
            setKeyboard(Boolean(editing && baseline - viewport.height > 140))
        }
        viewport.addEventListener('resize', update)
        document.addEventListener('focusout', update)
        return () => {
            viewport.removeEventListener('resize', update)
            document.removeEventListener('focusout', update)
        }
    }, [])

    const open = useCallback((target, destination) => {
        const current = activeId.current
        controllers.current[current]?.()
        document.activeElement?.blur?.()
        const root = find(TABS, ['id', target]).root

        setWorkspaces(previous => {
            if (!destination && previous[target] && target !== current) return previous
            const entries = destination && destination.pathname !== root ? [root, destination] : [root]
            return {
                ...previous,
                [target]: {version: (previous[target]?.version || 0) + 1, entries}
            }
        })
        activeId.current = target
        setKeyboard(false)
        setActive(target)
    }, [])

    // Посещённые табы остаются смонтированными; повторное нажатие сбрасывает только выбранный стек.
    return <div className={`app-tabs${keyboard ? ' app-tabs--keyboard' : ''}`}>
        {map(TABS, tab => workspaces[tab.id] ? (
            <section key={tab.id} hidden={active !== tab.id} aria-label={t(tab.label)}>
                <MemoryRouter key={workspaces[tab.id].version} initialEntries={workspaces[tab.id].entries}>
                    <Stack tab={tab} active={active === tab.id} onOpen={open} controllers={controllers}>
                        {children}
                    </Stack>
                </MemoryRouter>
            </section>
        ) : null)}
        <nav className='app-tabbar' aria-label={t('Navigation')} hidden={keyboard}>
            {map(TABS, tab => <button key={tab.id} type='button' aria-current={active === tab.id ? 'page' : undefined} onClick={() => open(tab.id)}>
                <TabIcon name={tab.icon}/>
                <span>{t(tab.label)}</span>
            </button>)}
        </nav>
        {overlay}
    </div>
}

export default TabShell
