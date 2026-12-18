import React, {useMemo, useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {escapeRegExp, map, uniq} from 'lodash'
import {t} from '../utilities/i18n'
import {getStratagemPhases} from '../utilities/utils'
import {getSearchIndex, normalize, searchIndex} from '../utilities/searchIndex'
import {useTab} from '../navigation/TabContext'
import useDebounce from '../utilities/useDebounce'
import CollapseSection from '../components/CollapseSection'
import {ListCard, ListItem} from '../components/ListCard'
import Ability from '../components/Ability'
import {MissionInfoModal} from '../dashboard/MissionPick'
import ToggleRow from '../components/ToggleRow'
import Styles from './styles/Search.module.css'

const db = require('../utilities/db')
const historyKey = '40k.search.history'
const readHistory = () => {
    try {
        return JSON.parse(localStorage.getItem(historyKey)) || []
    } catch {
        return []
    }
}

const destination = ({category, item, unit, faction, grandFaction}) => {
    switch (category) {
        case 'Datasheets': return ['datasheet', {unit: item}]
        case 'Weapons':
        case 'Datasheet Abilities': return ['datasheet', {unit, focusId: item.id}]
        case 'Armies': return ['army', {faction: item, grandFaction}]
        case 'Rules': return ['rules', {paragraph: item}]
        case 'Army Rules': return ['armyRules', {faction, data: [item]}]
        case 'Detachments': return ['detachment', {detachment: item}]
        default: return null
    }
}

function highlight(text, pattern, snippet = false) {
    if (!pattern) return text
    if (snippet) {
        const start = Math.max(0, text.search(pattern) - 36)
        const end = start + 144
        text = (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '')
    }
    return text.split(pattern).map((part, i) => i % 2 ? <mark key={i}>{part}</mark> : part)
}

function Result({entry, pattern, remember}) {
    const navigate = useNavigate()
    const [open, setOpen] = useState(false)
    const {category, title, item, unit, rank, source, keywords, legend, patrol, kind} = entry
    const route = destination(entry)
    const points = entry.points
    const subtitle = [
        legend && 'Legends', patrol && !source?.includes('Combat Patrol') && t('Combat Patrol'),
        source, rank === 4 && (keywords || entry.rules)
    ].filter(Boolean).join(' · ')

    const select = () => {
        if (!open) remember()
        if (!route) return setOpen(!open)
        const [path, state] = route
        navigate('/' + path, {state: {title: unit?.name || title, ...state}})
    }

    return <>
        <ListItem
            title={highlight(title, pattern)}
            subtitle={<>
                {highlight(subtitle, pattern)}
                {rank === 5 && <span className={Styles.snippet}>{highlight(entry.text, pattern, true)}</span>}
            </>}
            image={unit?.rowImage || item.rowImage}
            rightText={points ? points + ' pts' : item.cpCost ? item.cpCost + ' CP' : undefined}
            onClick={select}
        />
        {open && kind && <MissionInfoModal mission={item} kind={kind}
            secondaryMode={item.isFixedSecondary ? 'fixed' : 'tactical'} onClose={() => setOpen(false)} />}
        {open && !kind && <Ability ability={item} isEnchancement={category === 'Enhancements'}
            phases={category === 'Stratagems' ? getStratagemPhases(item.id) : undefined} />}
    </>
}

const Search = () => {
    const {ui: {search}} = useTab()
    const [state, setState] = useState(() => ({...search}))
    const {value, options, category, collapsed, limit} = state
    const [query, setQuery] = useState(value)
    const [recent, setRecent] = useState(readHistory)
    const [filters, setFilters] = useState(false)

    const update = changes => {
        Object.assign(search, changes)
        setState({...search})
    }
    useDebounce(() => setQuery(value), [value], 160)

    const groups = useMemo(() => normalize(query) ? searchIndex(getSearchIndex(db.data), query, options) : {}, [query, options])
    const terms = uniq(normalize(query).split(' ').filter(Boolean)).sort((a, b) => b.length - a.length)
    const pattern = terms.length ? new RegExp('(' + terms.map(escapeRegExp).join('|') + ')', 'iu') : null

    const saveHistory = items => {
        setRecent(items)
        try {
            localStorage.setItem(historyKey, JSON.stringify(items))
        } catch {
            // Storage can be unavailable in a private webview.
        }
    }
    const remember = () => saveHistory(uniq([query.trim(), ...recent]).slice(0, 8))
    const selectCategory = (name, limit = 30) => {
        update({category: name, limit, collapsed: {...collapsed, [name]: false}})
        window.scrollTo(0, 0)
    }
    const change = text => update({value: text, category: '', collapsed: {}, limit: 30})
    const toggle = key => update({options: {...options, [key]: !options[key]}})
    const active = groups[category] ? category : ''
    const chip = (key, label) => <button key={key} type='button' aria-pressed={active === key}
        onClick={() => selectCategory(key)}>{label}</button>

    const hasQuery = Boolean(normalize(value))
    const categories = Object.keys(groups)

    const section = name => {
        const results = groups[name]
        const count = active ? limit : 5
        const showAll = () => {
            if (active) update({limit: Infinity})
            else selectCategory(name, Infinity)
        }

        return <CollapseSection key={name} title={t(name)} meta={results.length}
            expanded={!collapsed[name]}
            onToggle={() => update({collapsed: {...collapsed, [name]: !collapsed[name]}})}>
            <ListCard>
                {results.slice(0, count).map(entry => <Result
                    key={entry.item.id + (entry.unit?.id || '') + query}
                    entry={entry} pattern={pattern} remember={remember}
                />)}
                {results.length > count && <button type='button' className={Styles.more} onClick={showAll}>
                    {t('Show all')} ({results.length})
                </button>}
            </ListCard>
        </CollapseSection>
    }

    const handleKeyDown = event => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
        event.preventDefault()
        event.currentTarget.blur()
    }

    const placeholder = t('Search datasheets, rules, stratagems')
    return <>
        <div className={Styles.searchBar}>
            <input className={Styles.input} type='search' value={value} onChange={e => change(e.target.value)}
                onKeyDown={handleKeyDown} placeholder={placeholder} aria-label={placeholder}
                autoFocus autoComplete='off' enterKeyHint='search' />
        </div>
        <div className={Styles.page}>
            {hasQuery && <div className={Styles.chips} key={query}>
                <button type='button' aria-expanded={filters} aria-pressed={filters || options.hideLegends || options.hidePatrol}
                    onClick={() => setFilters(!filters)}>{t('Filters')}</button>
                {chip('', t('All'))}
                {map(categories, name => chip(name, t(name)))}
            </div>}
            {hasQuery && filters && <div className={Styles.settings}>
                <ToggleRow label={t('Hide Legends')} checked={options.hideLegends} onChange={() => toggle('hideLegends')} />
                <ToggleRow label={t('Hide Combat Patrol')} checked={options.hidePatrol} onChange={() => toggle('hidePatrol')} />
            </div>}
            {!hasQuery && recent.length > 0 && <>
                <div className={Styles.heading}>{t('Recent searches')}
                    <button type='button' onClick={() => saveHistory([])}>{t('Clear')}</button>
                </div>
                {recent.map(text => <div key={text} className={Styles.recent}>
                    <button type='button' onClick={() => change(text)}>{text}</button>
                    <button type='button' aria-label={t('Delete') + ' ' + text}
                        onClick={() => saveHistory(recent.filter(item => item !== text))}>×</button>
                </div>)}
            </>}
            {hasQuery && query === value && (
                !Object.keys(groups).length ? <p role='status'>{t('No results found')}</p>
                    : active ? section(active) : map(categories, section)
            )}
        </div>
    </>
}

export default Search
