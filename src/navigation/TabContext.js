import {createContext, useContext} from 'react'
import {createSearch, isCollapseUnitsTypes} from '../utilities/appState'

// Поиск и раскрытые разделы независимы в каждом табе. Редактируемый ростер остаётся один.
export const createTabUiState = () => ({
    search: createSearch(),
    collectionOnly: false,
    isCollapseUnitsTypes: {...isCollapseUnitsTypes}
})

export const TabContext = createContext({
    active: true,
    root: '/',
    tab: 'main',
    ui: createTabUiState()
})

export const useTab = () => useContext(TabContext)
