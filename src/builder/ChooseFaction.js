import {t} from '../utilities/i18n'
import React from 'react'
import {useLocation} from 'react-router-dom'
import {roster, navigationState} from '../utilities/appState'
import {resetRoster} from '../utilities/rosterModel'
import ImageCard from '../components/ImageCard'
import {SectionTitle} from '../components/ListCard'
import {getFactionLabel, getFactionDetachments} from '../utilities/utils'

import map from 'lodash/map'
import find from 'lodash/find'

const dataBase = require('../utilities/db')

const ChooseFaction = () => {
    const {grandFaction, generator} = useLocation().state

    const handleClick = ({faction}) => {
        // та же армия - продолжаем прошлый список, другая - начинаем заново
        if (roster.factionId !== faction.id) {
            resetRoster()
            roster.grandFaction = grandFaction.name
            roster.faction = faction.name
            roster.factionId = faction.id
        }
        navigationState.isBuilder = true
    }

    const renderCard = (faction) => {
        if (generator && !getFactionDetachments(faction.id).length) return null
        // в Constants у армии только имя и id, картинка лежит в базе
        const image = find(dataBase.data.faction_keyword, ['id', faction.id])?.armySelectionImage
        return <ImageCard
            key={faction.id}
            title={getFactionLabel(faction.id, faction.name)}
            image={image}
            navigateTo={generator ? 'generator' : 'builder'}
            state={generator ? {faction, grandFaction: grandFaction.name, title: t('Army Generator')} : {faction}}
            onClick={generator ? undefined : handleClick}
        />
    }

    return <div id='column' className='Chapter'>
        <SectionTitle>{t('Choose your Faction')}</SectionTitle>
        {map(grandFaction.factions, renderCard)}
    </div>
}

export default ChooseFaction
