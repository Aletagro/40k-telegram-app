import React, {useLayoutEffect, useMemo, useState} from 'react'
import {useLocation, useNavigate} from 'react-router-dom'
import {groupBy, sortBy} from 'lodash'
import {useTab} from '../navigation/TabContext'
import {getFactionDetachments} from '../utilities/utils'
import {t} from '../utilities/i18n'
import CollapseSection from '../components/CollapseSection'
import Button from '../components/Button'
import ImageCard from '../components/ImageCard'
import Editor, {Counter, labels} from './Editor'
import {armyPoints, uniqueModels, unitSections} from './catalog'
import {addSet, changeCount, counters, empty, saveCollection, total} from './storage'
import CollectionCard from './CollectionCard'
import CollectionExport from './CollectionExport'
import useCollection from './useCollection'
import styles from './Collection.module.css'

const prompts = {
    assembled: [
        'Every army starts with a single model.',
        'Got ten minutes? Build a hero.',
        'Clippers ready? Your reinforcements await.',
        'Pick a sprue and start with one pair of boots.',
        'Who gets the first spot on your shelf?'
    ],
    painted: [
        'Your grey miniatures are waiting for a splash of colour.',
        'Next tournament coming up? Start with your general.',
        'One brush, one colour, one model. Give it a go!',
        'What colour will your first shield be?'
    ]
}

function EmptyProgress({field, onClick, action}) {
    const [message] = useState(() => {
        const options = prompts[field]
        return options[Math.floor(Math.random() * options.length)]
    })
    return <div className={styles.motivation}>
        <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor"
            strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {field === 'painted'
                ? <path d="M9 14C12 8 19 1 21 3S16 13 11 16M11 16c1 5-6 6-9 5 4-2 1-8 7-7z"/>
                : <path d="M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5V14"/>}
        </svg>
        <p>{t(message)}</p>
        <Button type="secondary" onClick={onClick}>{t(action)}</Button>
    </div>
}

function Progress({label, value, owned, queue, remaining}) {
    const percent = Math.floor(value * 100 / owned)
    return <div>
        <div className={styles.progressLabel}>{label} {percent}%</div>
        <progress className={styles.progress} max={owned} value={value} aria-label={label}/>
        {remaining > 0 && <div className={styles.queue}>{queue} ({remaining})</div>}
    </div>
}

function Summary({stats, open, armyId}) {
    const {owned, assembled, painted, range, collected, complete, points, image} = stats
    return <section className={styles.summary + (complete ? ' ' + styles.complete : '')}>
        <div className={armyId ? styles.overview : styles.homeOverview} style={armyId && image ? {
            backgroundImage: 'linear-gradient(110deg, #100d07e8, #100d07ad), url("' + image + '")'
        } : undefined}>
            <strong>≈ {points} {t('pts')}</strong>
            {range > 0 && <div className={styles.range}>
                <div>{t('Model range')} {complete && '✦ '}{collected} / {range}</div>
                <progress className={styles.progress} max={range} value={collected} aria-label={t('Model range')}/>
            </div>}
            {owned > 0 && <div className={styles.progressGrid}>
                <Progress label={t('Assembled')} value={assembled} owned={owned}
                    queue={t('To assemble')} remaining={owned - assembled}/>
                <Progress label={t('Painted')} value={painted} owned={owned}
                    queue={t('Ready to paint')} remaining={assembled - painted}/>
            </div>}
        </div>
        <div className={styles.stats}>
            {counters.map(field => <button key={field} onClick={() => open(t(labels[field]), field, armyId)}>
                <strong>{stats[field]}</strong>{t(labels[field])}
            </button>)}
        </div>
    </section>
}

function overview(units, rows, army) {
    const models = army ? uniqueModels(units) : []
    const scoped = army ? Object.fromEntries(models.filter(m => rows[m.key]).map(m => [m.key, rows[m.key]])) : rows
    const totals = Object.fromEntries(counters.map(field => [field, total(scoped, field)]))
    const collected = models.filter(m => rows[m.key]?.owned).length
    return {...totals, range: models.length, collected, complete: !!models.length && collected === models.length,
        title: army?.name || t('My Collection'), image: army?.image, points: armyPoints(units, scoped)}
}

function ArmyCards({sections, rows, home, open}) {
    const cards = sections.map(army => ({...army, ...overview(army.units, rows, army)}))
    const card = army => <ImageCard key={army.id} title={army.name} image={army.image}
        subtitle={army.owned ? army.owned + ' ' + t('Models') + ' · ≈ ' + army.points + ' ' + t('pts') : null}
        badge={army.complete ? <svg width="12" height="20" viewBox="0 0 12 20" fill="currentColor" style={{display: 'block'}} aria-label={t('Model range') + ' 100%'}>
            <path d="M6 4Q7.5 8.5 12 10Q7.5 11.5 6 16Q4.5 11.5 0 10Q4.5 8.5 6 4Z"/>
        </svg> : null}
        onClick={() => open(army.name, home ? 'mine' : 'army', army.id)}/>
    if (home) return sortBy(cards.filter(army => army.owned), 'name').map(card)
    return Object.entries(groupBy(cards, 'group')).map(([group, armies]) =>
        <Group title={t(group)} key={group}>{armies.map(card)}</Group>)
}

function Group({title, children}) {
    const {ui} = useTab()
    const {key} = useLocation()
    const [expanded, setExpanded] = useState(() => ui.collectionOpen?.[key]?.[title] ?? true)
    const toggle = () => {
        ui.collectionOpen = {[key]: {...ui.collectionOpen?.[key], [title]: !expanded}}
        setExpanded(!expanded)
    }
    return <CollapseSection title={title} expanded={expanded} onToggle={toggle}>
        <div className={styles.stack}>{children}</div>
    </CollapseSection>
}

function Edit({label, onClick}) {
    return <button className={styles.edit} aria-label={t('Edit') + ' ' + label} onClick={onClick}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
            <path d="m4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1 1-5Z M14 6l4 4"/>
        </svg>
    </button>
}

function Unit({unit, rows, commit, edit, show}) {
    const navigate = useNavigate()
    const {sheet, members, name, points} = unit
    const mixed = members.length > 1
    const [expanded, setExpanded] = useState(false)
    const open = () => navigate('/datasheet', {state: {unit: sheet, title: name}})
    const add = () => commit(addSet(rows, members.filter(m => m.amount), 'owned'))
    const details = [sheet?.isLegends && 'Legends', points && points + ' ' + t('pts')].filter(Boolean)
    const image = sheet?.rowImage && <img alt="" src={sheet.rowImage} loading="lazy"/>
    const modelRow = model => {
        const row = rows[model.key] || empty
        const label = mixed ? model.label : name
        const onEdit = () => edit(model)
        return <div className={styles.row} key={model.key}>
            <button className={styles.model} onClick={sheet ? open : onEdit}>
                {!mixed && image}
                <span>{label}<small>{[
                    ...(!mixed ? details : []),
                    row.owned > 0 && t('Painted') + ' ' + row.painted + '/' + row.owned,
                    row.wishlist > 0 && t('Wishlist') + ' ' + row.wishlist
                ].filter(Boolean).join(' · ')}</small></span>
            </button>
            <Edit label={label} onClick={onEdit}/>
            {row.owned ? <Counter label={label} value={row.owned}
                change={value => commit(changeCount(rows, model, 'owned', value))}/> :
                <Button className={styles.quick} type="secondary" onClick={() =>
                    commit(changeCount(rows, model, 'owned', model.amount || 1))}>{t('Add')}</Button>}
        </div>
    }
    if (!mixed) return modelRow(members[0])
    const visible = members.filter(show)
    const hasModels = visible.some(m => rows[m.key])
    return <section className={styles.squad}>
        <div className={styles.row}>
            <button className={styles.model} onClick={open}>{image}
                <span>{name}<small>{details.join(' · ')}</small></span>
            </button>
            {!hasModels && <Edit label={name} onClick={() => setExpanded(!expanded)}/>}
            <Button className={styles.quick} type="secondary" onClick={add}>{t('Add Unit')}</Button>
        </div>
        {(expanded || hasModels) && visible.map(modelRow)}
    </section>
}

export default function Collection() {
    const {key} = useLocation()
    const {catalog, rows} = useCollection()
    return <CollectionScreen key={key} catalog={catalog} rows={rows}/>
}

function CollectionScreen({catalog, rows}) {
    const {state} = useLocation()
    const navigate = useNavigate()
    const {setHeaderAction} = useTab()
    const [wishlistKeys] = useState(() => new Set(Object.keys(rows || {}).filter(id => rows[id].wishlist)))
    const [error, setError] = useState(false)
    const [editing, setEditing] = useState(null)
    const [dialog, setDialog] = useState(null)
    const {mode, id} = state || {}
    const army = catalog.sections.find(item => item.id === id)
    const units = army?.units || catalog.units
    const groups = useMemo(() => {
        if (!rows || !mode || mode === 'catalog') return []
        const visible = mode === 'army' ? units : units.filter(unit => unit.members.some(m => rows[m.key]))
        return unitSections(visible)
    }, [units, mode, rows])
    useLayoutEffect(() => {
        if (!rows || (mode && mode !== 'mine') || !setHeaderAction) return
        setHeaderAction({label: t(mode ? 'Collection card' : 'Export collection'),
            onClick: () => setDialog(mode ? 'card' : 'export')})
        return () => setHeaderAction(null)
    }, [mode, rows, setHeaderAction])
    const open = (title, mode, id) => navigate('/collection/models', {state: {title, mode, id}})
    const commit = next => {
        try {
            saveCollection(next)
            setError(false)
            setEditing(null)
        } catch {
            setError(true)
        }
    }
    const warning = <p role="alert" className={styles.error}>{t('Collection storage unavailable')}</p>
    if (!rows) return warning
    const stats = overview(units, rows, army)
    const field = mode === 'mine' ? 'owned' : mode
    const seen = new Set()
    const show = model => mode === 'army' || !!rows[model.key]?.[field] ||
        (field === 'wishlist' && wishlistKeys.has(model.key) && rows[model.key]?.owned)
    const render = unit => {
        const members = unit.members.filter(m => !seen.has(m.key))
        if (!members.some(show)) return null
        members.forEach(m => seen.add(m.key))
        return <Unit key={unit.sheet?.id || unit.name} unit={unit} rows={rows} commit={commit}
            edit={setEditing} show={model => members.includes(model) && show(model)}/>
    }
    const sections = groups.map(group => {
        const items = group.units.map(render).filter(Boolean)
        return items.length ? <Group key={group.title} title={group.label || t(group.title)}>{items}</Group> : null
    }).filter(Boolean)
    const other = !army && mode && mode !== 'catalog' && Object.keys(rows).filter(key => !catalog.byName[key]).map(key => {
        const row = rows[key]
        return render({name: row.name, members: [{...row, key, label: row.name}]})
    }).filter(Boolean)
    const addMiniatures = () => army ? open(army.name, 'army', id) : open(t('Add miniatures'), 'catalog')
    const browse = !mode || mode === 'catalog'
    return <div className={styles.page}>
        {error && warning}
        {(!mode || mode === 'mine') && <>
            <Summary stats={stats} open={open} armyId={id}/>
            {!stats.complete && <Button onClick={addMiniatures}>{t('Add miniatures')}</Button>}
            {army && stats.owned > 0 && getFactionDetachments(army.id).length > 0 &&
                <Button type="secondary" onClick={() => navigate('/generator', {state: {
                    title: t('Army Generator'), faction: {id: army.id, name: army.name}, grandFaction: army.group, field: 'owned'
                }})}>{t('Generate army list')}</Button>}
        </>}
        {!mode && !stats.owned && <p className={styles.empty}>{t('Your collection is empty')}</p>}
        {browse && <ArmyCards sections={catalog.sections} rows={rows} home={!mode} open={open}/>}
        {sections}
        {!browse && !sections.length && !other?.length && (prompts[mode] ?
            <EmptyProgress field={mode} action={stats.owned ? 'Owned' : 'Add miniatures'}
                onClick={stats.owned ? () => open(t('Owned'), 'owned', id) : addMiniatures}/> :
            <p className={styles.empty}>{t('No results found')}</p>)}
        {!!other?.length && <Group title={t('Other')}>{other}</Group>}
        {editing && <Editor model={editing} rows={rows} close={() => setEditing(null)} save={commit}/>}
        {dialog === 'card' && <CollectionCard stats={stats} close={() => setDialog(null)}/>}
        {dialog === 'export' && <CollectionExport rows={rows} catalog={catalog}
            showCard={stats.owned ? () => setDialog('card') : null} close={() => setDialog(null)}/>}
    </div>
}
