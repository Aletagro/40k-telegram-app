import React from 'react'
import {t} from '../utilities/i18n'
import {styles} from './archetypes'
import {rosterNote} from './origin'
import css from './Generator.module.css'

export default function GeneratedBadge({list}) {
    const note = Array.isArray(list.units) ? rosterNote(list) : list.note
    const id = /^generated:([a-z]+):[a-z0-9]+$/.exec(note)?.[1]
    const style = styles.find(([key]) => key === id)
    if (!style) return null
    return <span className={css.generated}>✦ {t('Generated')} · {t(style[1])}</span>
}
