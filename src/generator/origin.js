import {getMiniatureCounts} from '../utilities/wargearModel'

// A compact change detector, independent of display order, equipment and leader assignments.
function fingerprint(units) {
    const keys = units.map(unit => {
        const size = Object.values(getMiniatureCounts(unit)).reduce((sum, n) => sum + n, 0)
        return [unit.uid, unit.datasheetId, unit.compositionId, size].join('/')
    })
    let hash = 2166136261
    for (const char of keys.sort().join('|')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
    return (hash >>> 0).toString(36)
}

export function generatedNote(style, units) {
    return ['generated', style, fingerprint(units)].join(':')
}

export function rosterNote({note, units}) {
    const match = /^generated:([a-z]+):([a-z0-9]+)$/.exec(note)
    return match && match[2] !== fingerprint(units) ? '' : note || ''
}
