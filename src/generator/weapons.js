import {getChoiceMax, getUnitSlots, getUnitWargearPoints, setChoiceCount} from '../utilities/wargearModel'
import {profile, weaponPower} from './archetypes'

function power(choice, style, needTank) {
    if (!choice) return 0
    const {ranged, combat, antiTank, antiInfantry} = weaponPower(Object.fromEntries(choice.items.map(i => [i.id, i.count])))
    const shooting = ['gunline', 'castle'].includes(style)
    return ranged * (shooting ? 2 : 0.6) + combat * (style === 'melee' ? 2 : 0.6)
        + (needTank ? antiTank : antiInfantry)
}

// Compare one replacement at a time, then take as many as the builder and budget allow.
export function arm(units, additions, style, budget) {
    let balance = units.reduce((sum, u) => sum + profile(u).antiTank - profile(u).antiInfantry, 0)
    for (const unit of additions) {
        const before = profile(unit)
        const needTank = balance < 0
        for (const slot of getUnitSlots(unit)) {
            const base = power(slot.choices.find(c => c.id === slot.defaultId), style, needTank)
            const upgrades = slot.choices.filter(c => c.id !== slot.defaultId && !c.isEmpty)
                .map(choice => ({id: choice.id, gain: power(choice, style, needTank) - base}))
                .filter(c => c.gain > 0).sort((a, b) => b.gain - a.gain)
            for (const {id} of upgrades) {
                const cost = getUnitWargearPoints(unit)
                for (let n = getChoiceMax(unit, slot, id); n > 0; n--) {
                    const loadouts = setChoiceCount(unit, slot, id, n)
                    const extra = getUnitWargearPoints({...unit, loadouts}) - cost
                    if (extra > budget) continue
                    unit.loadouts = loadouts
                    budget -= extra
                    break
                }
            }
        }
        const after = profile(unit)
        balance += after.antiTank - before.antiTank - after.antiInfantry + before.antiInfantry
    }
}
