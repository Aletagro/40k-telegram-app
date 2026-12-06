import {createContext, useContext} from 'react'
import {search, isCollapseUnitsTypes} from '../utilities/appState'

// Поиск и раскрытые разделы независимы в каждом табе. Редактируемый ростер остаётся один.
export const createTabUiState = () => ({
    search: {...search, expand: {...search.expand}},
    isCollapseUnitsTypes: {...isCollapseUnitsTypes}
})

export const TabContext = createContext({
    active: true,
    root: '/',
    tab: 'main',
    ui: createTabUiState()
})

export const useTab = () => useContext(TabContext)
