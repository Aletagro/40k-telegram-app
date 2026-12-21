import React, {useState} from 'react'
import {t} from '../utilities/i18n'
import Modal from '../components/Modal'
import Button from '../components/Button'
import {changeCount, counters, empty} from './storage'
import styles from './Collection.module.css'

export const labels = {owned: 'Owned', assembled: 'Assembled', painted: 'Painted', wishlist: 'Wishlist'}

export function Counter({label, value, change}) {
    const [input, setInput] = useState(null)
    const apply = () => {
        if (input !== null && input !== '') change(Number(input))
        setInput(null)
    }
    return <div className={styles.counter}>
        <button aria-label={'− ' + label} disabled={!value} onClick={() => change(value - 1)}>−</button>
        <input aria-label={label} inputMode="numeric" value={input ?? (value || '')} onBlur={apply}
            onKeyDown={event => { if (event.key === 'Enter') event.target.blur() }}
            placeholder="0" onFocus={event => event.target.select()}
            onChange={event => {
                if (/^\d*$/.test(event.target.value) && Number.isSafeInteger(+event.target.value)) setInput(event.target.value)
            }}/>
        <button aria-label={'+ ' + label} disabled={value === Number.MAX_SAFE_INTEGER} onClick={() => change(value + 1)}>+</button>
    </div>
}

export default function Editor({model, rows, close, save: commit}) {
    const [draft, setDraft] = useState(rows)
    const [initial] = useState(rows[model.key] || empty)
    const row = draft[model.key] || empty
    // Recalculate from the start of the edit so a temporary increase can be undone.
    const [baseline, setBaseline] = useState(rows[model.key] || empty)
    const update = (field, value) => {
        const next = changeCount(draft, model, field, value, baseline)
        if (field === 'wishlist') setBaseline(next[model.key] || empty)
        setDraft(next)
    }
    const save = updated => {
        const next = {...rows}
        if (updated) next[model.key] = updated
        else delete next[model.key]
        commit(next)
    }
    const saveChanges = () => {
        const latest = rows[model.key] || empty
        const extraWishes = Math.max(0, latest.wishlist - initial.wishlist)
        if (!extraWishes) return save(draft[model.key])
        const added = Math.max(0, row.owned - initial.owned)
        const wishlist = Math.max(row.wishlist, latest.wishlist - added)
        save(changeCount(draft, model, 'wishlist', wishlist)[model.key])
    }
    return <Modal visible title={model.label || model.name} onClose={close}>
        {counters.map(field => <div className={styles.row} key={field}>
            <strong>{t(labels[field])}</strong>
            <Counter label={t(labels[field])} value={row[field]}
                change={value => update(field, value)}/>
        </div>)}
        {row.owned > row.painted && <Button type="secondary" className={styles.paintAll}
            onClick={() => update('painted', row.owned)}>{t('Mark all as painted')}</Button>}
        <Button className={styles.save} onClick={saveChanges}>{t('Save')}</Button>
    </Modal>
}
