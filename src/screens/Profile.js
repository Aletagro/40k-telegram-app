import React, {useState} from 'react'
import {toast} from 'react-toastify'
import SelectField from '../components/SelectField'
import {t} from '../utilities/i18n'
import {main} from '../utilities/appState'
import Constants from '../Constants'
import countries from '../utilities/countries'
import {updateUserField} from '../utilities/api'
import Button from '../components/Button'
import map from 'lodash/map'
import some from 'lodash/some'
import includes from 'lodash/includes'

import Styles from './styles/Profile.module.css'

const Profile = () => {
    const [profile, setProfile] = useState({
        firstname: main.user.firstname || '',
        lastname: main.user.lastname || '',
        country: main.user.country || '',
        city: main.user.city || ''
    })
    const [savedProfile, setSavedProfile] = useState(profile)
    const [saving, setSaving] = useState(false)

    const hasChanges = some(profile, (value, key) => value.trim() !== savedProfile[key])

    const changeField = (field, value) => {
        setProfile(current => ({...current, [field]: value}))
    }

    const saveProfile = async () => {
        setSaving(true)
        try {
            const results = await Promise.allSettled(map(profile, async (fieldValue, column) => {
                const value = fieldValue.trim()
                if (value === savedProfile[column]) {
                    return
                }
                const saved = await updateUserField(column, value)
                if (!saved) {
                    throw new Error('Could not save profile')
                }
                main.user = {...main.user, [column]: value}
                setSavedProfile(current => ({...current, [column]: value}))
            }))

            if (some(results, {status: 'rejected'})) {
                throw new Error('Could not save profile')
            }

            toast.success(t('Profile saved'), Constants.toastParams)
        } catch (err) {
            console.error(err.message)
        } finally {
            setSaving(false)
        }
    }

    const countryOptions = map(countries, country => ({value: country, label: country}))
    if (profile.country && !includes(countries, profile.country)) {
        countryOptions.unshift({value: profile.country, label: profile.country})
    }
    countryOptions.unshift({value: '', label: t('Not specified')})

    return <div id='column' className='Chapter'>
        <div className={Styles.card}>
            <h2 className={Styles.title}>{t('Personal details')}</h2>
            <fieldset disabled={saving} className={Styles.fields}>
                <label className={Styles.field}>
                    <span>{t('Name')}</span>
                    <input className={Styles.input} value={profile.firstname} onChange={event => changeField('firstname', event.target.value)}/>
                </label>
                <label className={Styles.field}>
                    <span>{t('Surname')}</span>
                    <input className={Styles.input} value={profile.lastname} onChange={event => changeField('lastname', event.target.value)}/>
                </label>
                <SelectField
                    label={t('Country')}
                    options={countryOptions}
                    value={profile.country}
                    disabled={saving}
                    onChange={value => changeField('country', value)}
                />
                <label className={Styles.field}>
                    <span>{t('City')}</span>
                    <input className={Styles.input} value={profile.city} onChange={event => changeField('city', event.target.value)}/>
                </label>
            </fieldset>
            <Button disabled={saving || !hasChanges || !profile.firstname.trim()} onClick={saveProfile}>
                {t(saving ? 'Saving…' : 'Save changes')}
            </Button>
        </div>
    </div>
}

export default Profile
