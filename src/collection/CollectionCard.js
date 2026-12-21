import React, {useEffect, useRef, useState} from 'react'
import Modal from '../components/Modal'
import Button from '../components/Button'
import {t} from '../utilities/i18n'
import {canShareFile, saveFile, shareOrSave} from '../utilities/shareFile'
import styles from './Collection.module.css'
import card from './CollectionCard.module.css'

function Layout({stats}) {
    const metrics = [['Owned', stats.owned], ['Assembled', stats.assembled], ['Painted', stats.painted]]
    const bars = metrics.slice(1).map(([label, count]) => [label, count, stats.owned])
    if (stats.range) bars.push(['Model range', stats.collected, stats.range])
    return <>
        <div className={card.hero}>
            <div className={card.brand}>WARHAMMER 40,000</div>
            <div className={card.title}>{stats.title}</div>
            <div>≈ {stats.points} {t('pts')}</div>
        </div>
        <div className={card.metrics}>
            {metrics.map(([label, count]) => <div key={label}><span>{count}</span>{t(label)}</div>)}
        </div>
        {bars.map(([label, count, max]) => {
            const percent = max ? Math.floor(count * 100 / max) : 0
            return <div className={card.bar} key={label}>
                <div>{t(label)}<span>{label === 'Model range'
                    ? (stats.complete ? '✦ ' : '') + count + ' / ' + max : percent + '%'}</span></div>
                <div className={card.track}><div style={{width: percent + '%'}}/></div>
            </div>
        })}
    </>
}

async function renderCard(element) {
    const {default: html2canvas} = await import('html2canvas')
    await document.fonts?.ready
    const canvas = await html2canvas(element, {backgroundColor: '#101114', scale: 3})
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('PNG export failed')
    return new File([blob], '40K-Collection.png', {type: 'image/png'})
}

export default function CollectionCard({stats, close}) {
    const element = useRef(null)
    const [preview, setPreview] = useState(null)
    const [failed, setFailed] = useState(false)
    const [attempt, retry] = useState(0)
    useEffect(() => {
        let active = true
        let url
        setFailed(false)
        setPreview(null)
        renderCard(element.current).then(file => {
            if (!active) return
            url = URL.createObjectURL(file)
            setPreview({url, file})
        }).catch(() => {if (active) setFailed(true)})
        return () => {
            active = false
            if (url) URL.revokeObjectURL(url)
        }
    }, [attempt, stats.title, stats.points, stats.owned, stats.assembled, stats.painted,
        stats.range, stats.collected, stats.complete])
    return <>
        <div ref={element} aria-hidden="true" className={card.sheet} style={{borderWidth: stats.complete ? 3 : 1}}>
            <Layout stats={stats}/>
        </div>
        <Modal visible title={t('Collection card')} onClose={close}>
            {failed ? <Button onClick={() => retry(attempt + 1)}>{t('Try again')}</Button> :
            !preview ? <p className={styles.status} role="status">{t('Generating…')}</p> : <>
                <img className={styles.preview} src={preview.url} alt={stats.title}/>
                <div className={styles.actions}>
                    <Button type="secondary" onClick={() => saveFile(preview.file, preview.file.name)}>{t('Download')}</Button>
                    {canShareFile(preview.file) && <Button onClick={() => shareOrSave(preview.file)}>{t('Share')}</Button>}
                </div>
            </>}
        </Modal>
    </>
}
