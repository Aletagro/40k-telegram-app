import {generatedNote} from './origin'
import React, {useEffect, useMemo, useRef, useState} from 'react'
import {useLocation, useNavigate} from 'react-router-dom'
import {cloneDeep} from 'lodash'
import {navigationState, roster} from '../utilities/appState'
import {getFactionDetachments, getFactionLabel} from '../utilities/utils'
import {t} from '../utilities/i18n'
import useCollection from '../collection/useCollection'
import CollectionCheck from '../collection/CollectionCheck'
import ToggleRow from '../components/ToggleRow'
import CollapseSection from '../components/CollapseSection'
import {getDetachmentPoints, getUsedDetachmentPoints, getForceDispositionOptions} from '../utilities/rosterModel'
import {canCombine, alliedSheets} from './planning'
import Button from '../components/Button'
import SelectField from '../components/SelectField'
import Modal from '../components/Modal'
import RosterSections from '../builder/RosterSections'
import {getExportModel} from '../builder/Export'
import Playstyle from './Playstyle'
import {styles as archetypes} from './archetypes'
import {stylePool, availableStyles, inDraft, battleSize, checkSelection, generate, sheetOptions} from './generate'
import builder from '../builder/styles/Builder.module.css'
import styles from './Generator.module.css'

const option = (value, label) => ({value, label})
const modelOptions = [option('', t('No collection limit')), option('owned', t('Owned')),
    option('assembled', t('Assembled')), option('painted', t('Painted'))]

function Preview({item, detachments, base}) {
    const sections = useMemo(() => inDraft(item.draft, getExportModel).sections, [item])
    const existing = new Set(base.units.map(unit => unit.uid))
    return <div className={builder.summary}>
        <div className={builder.factionName}>{item.points} / {item.draft.pointsLimit} pts</div>
        <div className={styles.gold}>{detachments.map(d => d.name).join(', ')}</div>
        {item.draft.forceDispositionId && <div className={builder.muted}>
            {t('Force Disposition')} — {getForceDispositionOptions(item.draft.detachmentIds).find(d => d.id === item.draft.forceDispositionId)?.name}
        </div>}
        <RosterSections sections={sections} existing={existing} passengers={item.passengers}/>
    </div>
}

export default function Generator() {
    const {state} = useLocation()
    const {faction, complete, grandFaction} = state
    const navigate = useNavigate()
    const {catalog, rows} = useCollection()
    const [base] = useState(() => complete ? cloneDeep(roster) : {
        grandFaction, factionId: faction.id, faction: faction.name, units: [], detachmentIds: [], pointsLimit: 2000
    })
    const [limit, setLimit] = useState(String(base.pointsLimit))
    const [field, setField] = useState(state.field || '')
    const [ids, setIds] = useState(base.detachmentIds)
    const [disposition, setDisposition] = useState(base.forceDispositionId || '')
    const [more, setMore] = useState(false)
    const [autoAttach, setAttach] = useState(true)
    const [enhancements, setEnhancements] = useState(true)
    const [allowAllies, setAllies] = useState(false)
    const [selected, setSelected] = useState(null)
    const [playstyle, setPlaystyle] = useState('balanced')
    const [rules, setRules] = useState({})
    const [results, setResults] = useState([])
    const [index, setIndex] = useState(0)
    const [failure, setFailure] = useState(null)
    const [confirm, setConfirm] = useState(false)
    const [busy, setBusy] = useState(false)
    const request = useRef()
    useEffect(() => () => request.current?.abort(), [])
    const locked = base.detachmentIds.length > 0
    const dispositions = getForceDispositionOptions(ids)
    const allies = useMemo(() => alliedSheets(faction.id, ids), [faction.id, ids])
    const choose = next => {
        setIds(next)
        setSelected(null)
        setDisposition('')
    }
    const detachments = useMemo(() => getFactionDetachments(faction.id), [faction.id])
    const units = useMemo(() => sheetOptions(faction.id, ids, catalog, allowAllies ? allies : null)
        .filter(unit => !base.units.some(u => u.datasheetId === unit.sheet.id)), [faction.id, ids, catalog, base, allowAllies, allies])
    const names = keys => detachments.filter(d => keys.includes(d.id))
    const ruleIds = Object.keys(rules)
    const constraints = useMemo(() => ({
        required: Object.keys(rules).filter(id => rules[id] === 'Required'),
        excluded: Object.keys(rules).filter(id => rules[id] === 'Excluded')
    }), [rules])
    const size = battleSize(+limit)
    const candidates = useMemo(() => stylePool({base, battleSizeId: size.id, detachmentIds: ids, allowAllies, catalog}),
        [base, size.id, ids, allowAllies, catalog])
    const choicesForArmy = useMemo(() => availableStyles({base, limit: +limit, detachmentIds: ids,
        catalog, field, rows, candidates, ...constraints}), [base, limit, ids, catalog, field, rows, candidates, constraints])
    const style = choicesForArmy.includes(playstyle) ? playstyle : 'balanced'
    const add = mode => {
        setRules({...rules, [selected]: mode})
        setSelected(null)
    }
    const remove = id => {
        const next = {...rules}
        delete next[id]
        setRules(next)
    }
    const run = async () => {
        if (busy) return
        if (!Number.isSafeInteger(+limit) || +limit <= 0) return setFailure({error: t('Enter a positive points limit.')})
        setBusy(true)
        request.current = new AbortController()
        try {
            const outcome = await generate({base: {...base, forceDispositionId: disposition}, autoAttach, enhancements, allowAllies, limit: +limit, field, detachmentIds: ids, catalog, rows,
                ...constraints, style,
                signal: request.current.signal})
            if (request.current.signal.aborted) return
            if (!outcome.results) return setFailure(outcome)
            setIndex(0)
            setResults(outcome.results)
            window.scrollTo(0, 0)
        } catch (error) {
            console.error(error)
            setFailure({error: t('Could not generate a list.')})
        } finally {
            setBusy(false)
        }
    }
    const item = results[index]
    const open = () => {
        const problem = checkSelection(catalog, item.draft.units, rows, field)
        if (problem) {
            setConfirm(false)
            return setFailure(problem)
        }
        Object.assign(roster, cloneDeep(item.draft))
        if (!complete) roster.note = generatedNote(item.style, roster.units)
        navigationState.isBuilder = true
        if (complete) navigate(-1)
        else navigate('/builder', {replace: true, state: {faction}})
    }
    const action = complete ? t('Complete my army') : t('Generate army list')
    const dp = size.detachmentPointsLimit
    const choices = detachments.filter(d => !ids.includes(d.id))
    const used = getUsedDetachmentPoints(ids, dp)
    return <div id="column" className={'Chapter ' + styles.page}>
        <div className={builder.summary}>
            <div className={builder.factionName}>{getFactionLabel(faction.id, faction.name)}</div>
            {item && <div className={styles.gold}>{t(archetypes.find(([id]) => id === item.style)[1])}</div>}
            {complete && <div className={builder.muted}>{t('Your current selections will be kept.')}</div>}
            {!item && <fieldset className={styles.fields} disabled={busy}>
                <label>{t('Points limit')}
                    <input type="number" min="1" inputMode="numeric" value={limit} disabled={!!complete}
                        onChange={event => {
                            const value = event.target.value
                            setLimit(value)
                            const nextDp = battleSize(+value).detachmentPointsLimit
                            if (value && getUsedDetachmentPoints(ids, nextDp) > nextDp) choose([])
                        }}/>
                </label>
                <SelectField label={t('Models')} options={modelOptions} value={field} onChange={setField} disabled={busy}/>
                {names(ids).map(d => <div key={d.id} className={styles.line}>
                    <span>{d.name}<small>{getDetachmentPoints(d.id, dp)} DP</small></span>
                    {!locked && <button onClick={() => choose(ids.filter(id => id !== d.id))} aria-label={t('Remove')}>×</button>}
                </div>)}
                {!locked && used < dp && <SelectField label={t('Detachments') + ' (' + used + ' / ' + dp + ' DP)'}
                    value={null} placeholder={ids.length ? t('Choose Detachments') : t('Any')} disabled={busy}
                    onChange={id => choose([...ids, id])}
                    options={choices.map(d => ({...option(d.id, d.name + ' (' + getDetachmentPoints(d.id, dp) + ' DP)'),
                        disabled: !canCombine(ids, d.id, dp)}))}/>}
                {!!dispositions.length && <SelectField label={t('Force Disposition')} value={disposition}
                    onChange={setDisposition} disabled={busy || !!base.forceDispositionId}
                    options={[option('', t('Any')), ...dispositions.map(d => option(d.id, d.name))]}/>}
            </fieldset>}
        </div>
        {!item ? <>
        <Playstyle choices={choicesForArmy} value={style} onChange={setPlaystyle} busy={busy}/>
        <div className={builder.summary}>
            <SelectField label={t('Choose unit')} placeholder={t('Choose unit')} value={selected} onChange={setSelected} disabled={busy}
                options={units.filter(u => !rules[u.sheet.id]).map(u => option(u.sheet.id, allies.has(u.sheet.id) ? u.name + ' (' + t('Allied Units') + ')' : u.name))}/>
            <div className={styles.actions}>
                <Button type="secondary" disabled={!selected || busy} onClick={() => add('Required')}>{t('Require')}</Button>
                <Button type="secondary" disabled={!selected || busy} onClick={() => add('Excluded')}>{t('Exclude')}</Button>
            </div>
            {ruleIds.map(id => <div className={styles.line} key={id}>
                <span>{catalog.bySheet[id].name}<small>{t(rules[id])}</small></span>
                <button disabled={busy} onClick={() => remove(id)} aria-label={t('Remove')}>×</button>
            </div>)}
        </div>
        <CollapseSection title={t('More options')} expanded={more} onToggle={() => setMore(!more)}>
            <fieldset className={styles.options} disabled={busy}>
                <ToggleRow label={t('Auto-attach leaders')} checked={autoAttach} onChange={() => setAttach(!autoAttach)}/>
                <ToggleRow label={t('Auto-select enhancements')} checked={enhancements} onChange={() => setEnhancements(!enhancements)}/>
                {!!allies.size && <ToggleRow label={t('Allow allies')} checked={allowAllies} onChange={() => {
                    setSelected(null)
                    if (allowAllies) setRules(Object.fromEntries(Object.entries(rules).filter(([id]) => !allies.has(id))))
                    setAllies(!allowAllies)
                }}/>}
            </fieldset>
        </CollapseSection>
        </> : <>
            {results.length > 1 && <div className={styles.tabs}>
                {results.map((result, i) => <Button key={i} type={index === i ? 'primary' : 'secondary'}
                    onClick={() => setIndex(i)}>{i + 1}</Button>)}
            </div>}
            <Preview base={base} item={item} detachments={names(item.draft.detachmentIds)}/>
            <CollectionCheck roster={item.draft}/>
            <div className={styles.actions}>
                <Button type="secondary" disabled={busy} onClick={() => {setResults([]); window.scrollTo(0, 0)}}>{t('Settings')}</Button>
                <Button type="secondary" disabled={busy} onClick={run}>{t('Generate again')}</Button>
            </div>
        </>}
        <div className={builder.saveBar + ' ' + styles.footer}>
            <Button disabled={busy} onClick={!item ? run : !complete && roster.units.length ? () => setConfirm(true) : open}>
                {busy ? t('Generating army list…') : item ? t('Open in Builder') : action}
            </Button>
        </div>
        {failure && <Modal visible title={t('Could not generate a list.')} onClose={() => setFailure(null)}>
            {failure.missing ? <div className={styles.gold}>{t('Missing models')}
                {failure.missing.map(m => <div className={styles.line} key={m.name}><span>{m.name}</span><span>×{m.count}</span></div>)}
            </div> : <div className={styles.message}>{failure.error}</div>}
        </Modal>}
        {confirm && <Modal visible title={t('Replace your current army list?')} onClose={() => setConfirm(false)}>
            <div className={styles.actions}>
                <Button type="secondary" onClick={() => setConfirm(false)}>{t('Cancel')}</Button>
                <Button onClick={open}>{t('Confirm')}</Button>
            </div>
        </Modal>}
    </div>
}
