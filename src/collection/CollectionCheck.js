import React, {useState} from 'react'
import {t} from '../utilities/i18n'
import Button from '../components/Button'
import {fillWishlist, rosterStock} from './inventory'
import {saveCollection} from './storage'
import Editor from './Editor'
import useCollection from './useCollection'
import styles from './Stock.module.css'

export default function CollectionCheck({roster}) {
    const {catalog, rows} = useCollection()
    const [expanded, setExpanded] = useState(false)
    const [editing, setEditing] = useState(null)
    const [error, setError] = useState(false)
    if (!rows) return <p role="alert" className={styles.error}>{t('Collection storage unavailable')}</p>
    const {required, covered, missing, groups} = rosterStock(catalog, roster.units, rows)
    if (!required) return null
    const complete = !missing.length
    const pending = missing.some(({key, amount}) => amount > (rows[key]?.wishlist || 0))
    const commit = next => {
        try {
            saveCollection(next)
            setError(false)
        } catch {
            setError(true)
        }
        setEditing(null)
    }
    return <section className={styles.check}>
        <button className={styles.header} disabled={complete} aria-expanded={complete ? undefined : expanded} onClick={() => setExpanded(!expanded)}>
            {t('My Collection')}
            <span className={styles.count}>
                {covered} / {required}
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
                    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={complete ? 'M2 8l4 4 8-8' : expanded ? 'M3 10l5-5 5 5' : 'M3 6l5 5 5-5'}/>
                </svg>
            </span>
        </button>
        {!complete && expanded && <>
            <small>{t('Missing models')}</small>
            {groups.map(({unit, missing}) => <div key={unit.sheet.id} className={styles.group}>
                {(missing.length > 1 || missing[0].model.label !== unit.name) && <strong>{unit.name}</strong>}
                {missing.map(({model, amount}) => <button key={model.key} className={styles.row} onClick={() => setEditing(model)}>
                    <span>{model.label}</span><span className={styles.count}>
                        <b>×{amount}</b>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                            strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
                            <path d="m4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1 1-5Z M14 6l4 4"/>
                        </svg>
                    </span>
                </button>)}
            </div>)}
            {pending ? <Button type="secondary" className={styles.add} onClick={() => commit(fillWishlist(catalog, rows, missing))}>{t('Add missing models to Wishlist')}</Button>
                : <p role="status">✓ {t('Already on Wishlist')}</p>}
            {editing && <Editor model={editing} rows={rows} close={() => setEditing(null)} save={commit}/>}
            {error && <p role="alert" className={styles.error}>{t('Collection storage unavailable')}</p>}
        </>}
    </section>
}
