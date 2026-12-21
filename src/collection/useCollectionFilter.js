import React, {useState} from 'react'
import {t} from '../utilities/i18n'
import {roster} from '../utilities/appState'
import {getDefaultComposition} from '../utilities/rosterModel'
import {useTab} from '../navigation/TabContext'
import ToggleRow from '../components/ToggleRow'
import {availability, requirements} from './inventory'
import useCollection from './useCollection'
import styles from './Stock.module.css'

function Stock({stock, catalog}) {
    const {owned, remaining, missing} = stock
    const color = !remaining ? styles.usedUp : missing.length ? styles.partial : styles.ready
    return <span className={color}>
        {t('{{count}} owned', {count: owned})} · {remaining ? t('{{count}} unused', {count: remaining}) : t('All used')}
        {!!remaining && !!missing.length && <span className={styles.partial}>
            {t('Missing models')} · {missing.map(({key, amount}) => catalog.byName[key].label + ' ×' + amount).join(', ')}
        </span>}
    </span>
}

export default function useCollectionFilter(candidates, allied = false) {
    const {catalog, rows} = useCollection()
    const {ui} = useTab()
    const [only, setOnly] = useState(ui.collectionOnly)
    const owned = sheet => catalog.bySheet[sheet.id]?.members.some(model => rows?.[model.key]?.owned)
    const available = candidates.some(owned)
    const active = available && only
    const toggle = available && <div className={styles.filter}>
        <ToggleRow label={t('Only from my collection')} checked={only} onChange={() => {
            ui.collectionOnly = !only
            setOnly(!only)
        }}/>
    </div>
    const stock = new Map()
    if (active) {
        const used = requirements(catalog, roster.units)
        for (const sheet of candidates) {
            if (!owned(sheet) || stock.has(sheet.id)) continue
            const compositionId = getDefaultComposition(sheet.id, allied)?.id
            const needed = requirements(catalog, [{compositionId}])
            // Include optional models and models from other squad sizes in the owned total.
            for (const model of catalog.bySheet[sheet.id].members) {
                if (!needed.has(model.key)) needed.set(model.key, 0)
            }
            stock.set(sheet.id, availability(needed, rows, used))
        }
    }
    const rank = sheet => {
        const item = stock.get(sheet.id)
        return !item.remaining ? 2 : item.missing.length ? 1 : 0
    }
    return {
        toggle,
        visible: sheets => active ? sheets.filter(sheet => stock.has(sheet.id)).sort((a, b) => rank(a) - rank(b)) : sheets,
        subtitle: (sheet, base) => active ? <>{base}<Stock stock={stock.get(sheet.id)} catalog={catalog}/></> : base
    }
}
