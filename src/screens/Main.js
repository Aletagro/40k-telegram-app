import {t} from '../utilities/i18n'
import React, {useCallback, useEffect, useReducer} from 'react'
import Tile from '../components/Tile'
import HeaderImage from '../components/HeaderImage'
import SupportCard from '../components/SupportCard'
import LanguageSelect from '../components/LanguageSelect'
import {canLinkAccounts} from '../utilities/linkAccounts'
import {syncCollection} from '../collection/sync'
import {main, isOwner} from '../utilities/appState'
import {fetchUser as getUser, registerUser} from '../utilities/api'
import spaceMarine from '../images/spaceMarine.jpeg'

import Styles from './styles/Main.module.css'

const {metadata} = require('../utilities/db')

const companionUrl = 'https://t.me/AoSCommunity_bot?startapp'

const Main = () => {
    const [, forceUpdate] = useReducer(value => value + 1, 0)

    const fetchUser = useCallback(async () => {
        if (!main.tgId && !main.vkId) return
        const data = await getUser()
        if (!data) return

        if (data.exists) {
            main.user = data.user
        } else if (data.exists === false && main.tgId) {
            const telegramUser = window.Telegram?.WebApp?.initDataUnsafe?.user
            const registration = await registerUser({
                firstname: telegramUser?.first_name || '',
                lastname: telegramUser?.last_name || '',
                country: '',
                city: ''
            })
            if (registration?.user_info) {
                main.user = registration.user_info
            }
        }
        syncCollection(main.user)
        forceUpdate()
    }, [])

    useEffect(() => {
        if (!main.userReq) {
            main.userReq = true
            fetchUser()
        }
        // После возврата из Tribute обновляем данные подписки, как в AoS.
        const handleVisibility = () => {
            if (document.visibilityState === 'visible' && main.userReq) {
                fetchUser()
            }
        }
        document.addEventListener('visibilitychange', handleVisibility)
        return () => document.removeEventListener('visibilitychange', handleVisibility)
    }, [fetchUser])

    return <>
        <div className={Styles.hero}>
            <HeaderImage src={spaceMarine} alt='main' />
            <div className={Styles.heroShade} />
        </div>
        <div className={Styles.menu}>
            <div className={Styles.grid}>
                <Tile compact title={t('Rules')} text={t('Armies and core rules')} navigateTo='mainRules' />
                <Tile compact title={t('Community Lists')} text={t('Lists from other players')} navigateTo='lists' />
                <Tile compact title={t('Combat Patrol')} text={t('Ready-made boxed armies')} navigateTo='combatPatrol' />
                {main.user?.id ? <Tile compact title={t('Profile')} text={t('User information')} navigateTo='profile' /> : null}
                {canLinkAccounts() ? <Tile compact title={t('Link Accounts')} text={t('Telegram and VK in one account')} navigateTo='linkAccounts' /> : null}
                {isOwner() && <Tile compact wide title='Developer Menu' navigateTo='developer' />}
            </div>
            <LanguageSelect />
            <SupportCard />
            {main.tgId && !main.vkId && (
                <button
                    type='button'
                    className={Styles.companion}
                    onClick={() => window.Telegram.WebApp.openTelegramLink(companionUrl)}
                >
                    <strong>Warhammer Age of Sigmar</strong>
                    <span>{t('Explore the Mortal Realms')}</span>
                    <b>{t('Open app')} <span aria-hidden='true'>→</span></b>
                </button>
            )}
            <p className={Styles.footer}>{t('For feedback -')} <b>@RukosuevKrasavchik</b></p>
            <p className={Styles.footer}>Database version {metadata?.data_version}</p>
        </div>
    </>
}

export default Main
