import React from 'react'
import {t} from '../utilities/i18n'
import Styles from './styles/CommunityLists.module.css'

function UnitGroup({group, existing, passengers}) {
    const bodyguard = group.units.find(unit => unit.role === 'Bodyguard')
    const leaders = group.units.filter(unit => unit.role && unit !== bodyguard)
    return <span className={Styles.group}>
        {group.title && <span className={Styles.groupLabel}>{group.title}</span>}
        {group.units.map(unit => {
            const ride = passengers?.find(p => p.uid === unit.uid)
            const lines = unit.lines.filter(line => !line.text.startsWith('Attached as:'))
            const tags = lines.filter(line => line.text === 'Warlord' || line.text.startsWith('Enhancements:'))
            const details = lines.filter(line => !tags.includes(line))
            return <span key={unit.uid} className={Styles.unitRow} data-existing={existing?.has(unit.uid)}>
                <span className={Styles.unitName}>
                    {existing && unit.count > 1 && unit.count + ' × '}{unit.name}
                    {ride && <span className={Styles.unitTags}>
                        ↳ {ride.names.join(' + ')} ({ride.used}/{ride.capacity})
                    </span>}
                    {bodyguard && <span className={Styles.unitTags}>
                        {unit === bodyguard ? t('Led by') + ': ' + leaders.map(leader => leader.name).join(', ')
                            : t('Leads') + ': ' + bodyguard.name}
                    </span>}
                    {[...tags, ...details].map((line, index) =>
                        <span key={index} className={Styles.unitTags + (line.sub ? ' ' + Styles.unitSub : '')}>
                            {line.text === 'Warlord' ? t('Warlord') : line.text}
                        </span>)}
                </span>
                <span className={Styles.unitPoints}>{unit.points}</span>
            </span>
        })}
    </span>
}

export default function RosterSections({sections, existing, passengers}) {
    if (!sections.length) return null
    return <span className={Styles.cardUnits}>
        {sections.map(section => <span key={section.title} className={Styles.section}>
            <span className={Styles.sectionTitle}>{section.title}</span>
            {section.groups.map((group, index) => <UnitGroup key={index} group={group} existing={existing} passengers={passengers}/>)}
        </span>)}
    </span>
}
