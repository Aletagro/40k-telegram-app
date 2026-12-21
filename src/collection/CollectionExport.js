import React from 'react'
import {sortBy} from 'lodash'
import {canShareFile, shareOrSave, saveFile} from '../utilities/shareFile'
import {t} from '../utilities/i18n'
import Modal from '../components/Modal'
import Button from '../components/Button'
import styles from './Collection.module.css'

function csvCell(value) {
    return '"' + value.replace(/^(\s*[=+@-])/, "'$1").replace(/"/g, '""') + '"'
}

export function spreadsheet(rows, catalog) {
    const entries = Object.entries(rows).map(([key, row]) => {
        const ids = catalog.byName[key]?.armies || []
        const armies = catalog.sections.filter(section => ids.includes(section.id)).map(section => section.name)
        return {army: armies.join(' / '), row}
    })
    const lines = sortBy(entries, [entry => !entry.army, 'army', 'row.name']).map(({army, row}) =>
        [csvCell(army || 'Other'), csvCell(row.name), row.owned, row.assembled, row.painted, row.wishlist].join(','))
    return '\uFEFF' + ['Army,Model,Owned,Assembled,Painted,Wishlist', ...lines].join('\r\n')
}

export default function CollectionExport({rows, catalog, close, showCard}) {
    const csv = React.useMemo(() => new File([spreadsheet(rows, catalog)], '40K-Collection.csv', {type: 'text/csv'}), [rows, catalog])
    return <Modal visible title={t('Export collection')} onClose={close}>
        <div className={styles.exportOptions}>
            {showCard && <Button onClick={showCard}>{t('Collection card')}</Button>}
            <h4>CSV (Excel)</h4>
            <div className={styles.actions}>
                <Button type="secondary" onClick={() => saveFile(csv, csv.name)}>{t('Download')}</Button>
                {canShareFile(csv) && <Button onClick={() => shareOrSave(csv)}>{t('Share')}</Button>}
            </div>
        </div>
    </Modal>
}
