import React, {useState} from 'react'
import {t} from '../utilities/i18n'
import Modal from '../components/Modal'
import {styles} from './archetypes'
import css from './Generator.module.css'

const paths = {
    balanced: 'M12 3v18M7 21h10M3 6h18M6 6l-4 9q4 4 8 0L6 6m12 0-4 9q4 4 8 0L18 6M2 15h8m4 0h8',
    horde: 'M3 4l9 5 9-5M3 10l9 5 9-5M3 16l9 5 9-5',
    elite: 'M12 2l9 4v6q-1 6-9 10-8-4-9-10V6zM8 10l4 4 4-4M12 6v8',
    armoured: 'M3 13h17l2 3-3 4H5l-3-4zM5 13l2-7h8l2 7M14 8h8M6 16h1m4 0h1m4 0h1',
    monster: 'M3 3l6 5h6l6-5-2 12-7 7-7-7zM7 11l3 2m7-2-3 2M10 17h4',
    gunline: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v6m0 10v6M1 12h6m10 0h6M12 12h.1',
    melee: 'M3 3l4 1 11 11-3 3L4 7zM14 19l5-5m-2.5 2.5L21 21M14 7l3-3 4-1-1 4-3 3M7 14l-1 1 3 3 1-1M5 14l5 5m-2.5-2.5L3 21',
    msu: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    fast: 'M13 2L4 14h7l-1 8 10-13h-8z',
    mechanised: 'M2 6h13v11H2zM15 9h4l3 5v3h-7M5 17a2 2 0 1 0 4 0m7 0a2 2 0 1 0 4 0M6 10h5',
    hero: 'M3 7l5 5 4-9 4 9 5-5-2 11H5zM6 21h12',
    deep: 'M2 12a10 10 0 0 1 20 0H2l10 10 10-10M12 2Q7 5 7 12l5 10 5-10Q17 5 12 2',
    castle: 'M3 3h4v4h3V3h4v4h3V3h4v8l-2 2 1 8h-6v-5h-4v5H4l1-8-2-2z',
    control: 'M5 22V3l14 2-3 4 3 4-14-2M2 22h7'
}

export default function Playstyle({choices, value, onChange, busy}) {
    const [info, setInfo] = useState(null)
    if (choices.length <= 1) return null
    return <fieldset className={css.playstyles} disabled={busy}>
        <legend>{t('Army playstyle')}</legend>
        {styles.filter(([id]) => choices.includes(id)).map(([id, name, hint]) =>
            <div key={id} className={css.tile} data-selected={value === id}>
                <button type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
                        strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[id]}/></svg>
                    {t(name)}
                </button>
                <button type="button" aria-label={t('Info') + ' — ' + t(name)}
                    onClick={() => setInfo({title: t(name), text: t(hint)})}>
                    <svg className={css.info} viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
                        <circle cx="10" cy="10" r="9" fill="none" stroke="currentColor" strokeWidth="1.2"/>
                        <circle cx="10" cy="6" r="1.1"/>
                        <path d="M10 9v5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
                    </svg>
                </button>
            </div>)}
        {info && <Modal visible {...info} onClose={() => setInfo(null)}/>}
    </fieldset>
}
