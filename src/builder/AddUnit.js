import useCollectionFilter from '../collection/useCollectionFilter'
import {t} from '../utilities/i18n'
import React from 'react'
import {useLocation, useNavigate} from 'react-router-dom'
import {ListCard, ListItem} from '../components/ListCard'
import CollapseSection from '../components/CollapseSection'
import {getAlliedBlocks} from '../utilities/allies'
import {addUnit, createUnit, getUnitLimit, getUnitCount, getUnitPoints, getDefaultComposition} from '../utilities/rosterModel'

// Выбор юнита для добавления в ростер
const AddUnit = () => {
    const navigate = useNavigate()
    const {unitsType, isAllied, alliedFactionIds} = useLocation().state
    const allied = isAllied ? getAlliedBlocks(alliedFactionIds) : []
    const collection = useCollectionFilter(isAllied ? allied.flatMap(block => block.units) : unitsType.units, !!isAllied)
    const [expanded, setExpanded] = React.useState({})

    const handleClick = (datasheet, alliedFactionId = '') => () => {
        addUnit(createUnit(datasheet.id, {alliedFactionId}))
        navigate(-1)
    }

    const renderRow = (datasheet, alliedFactionId) => {
        const isLimit = getUnitCount(datasheet.id) >= getUnitLimit(datasheet.id)
        const points = getUnitPoints({datasheetId: datasheet.id, compositionId: getDefaultComposition(datasheet.id, Boolean(isAllied))?.id}, getUnitCount(datasheet.id) + 1)
        return <ListItem
            key={datasheet.id}
            title={datasheet.name}
            subtitle={collection.subtitle(datasheet, isLimit ? t('Limit reached') : undefined)}
            rightText={points ? `${points} pts` : undefined}
            image={datasheet.rowImage}
            onClick={isLimit ? undefined : handleClick(datasheet, alliedFactionId)}
            onInfo={() => navigate('/datasheet', {state: {title: datasheet.name, unit: datasheet}})}
        />
    }

    const handleToggle = (title) => setExpanded(state => ({...state, [title]: !state[title]}))

    return <div id='column' className='Chapter'>
        {collection.toggle}
        {isAllied ? allied.map(block => {
            const units = collection.visible(block.units)
            if (!units.length) return null
            return <CollapseSection key={block.title} title={block.title} expanded={Boolean(expanded[block.title])} onToggle={handleToggle}>
                <ListCard>{units.map(unit => renderRow(unit, block.alliedFactionId))}</ListCard>
            </CollapseSection>
        }) : <ListCard>{collection.visible(unitsType.units).map(unit => renderRow(unit))}</ListCard>}
    </div>
}

export default AddUnit
