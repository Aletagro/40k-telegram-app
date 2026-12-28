import {deburr, groupBy, keyBy, orderBy, uniq} from 'lodash'
import Constants from '../Constants'
import {getCodexInfo} from './utils'

export const normalize = value => deburr(value || '').toLowerCase()
    .replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const aliases = {
    sm: 'adeptus astartes', csm: 'heretic astartes', dg: 'death guard',
    we: 'world eaters', ec: 'emperors children', ts: 'thousand sons',
    ba: 'blood angels', da: 'dark angels', sw: 'space wolves', bt: 'black templars',
    gk: 'grey knights', um: 'ultramarines', gsc: 'genestealer cults', ig: 'astra militarum',
    ik: 'imperial knights', ck: 'chaos knights', sob: 'adepta sororitas',
    admech: 'adeptus mechanicus', custodes: 'adeptus custodes',
    орки: 'orks', некроны: 'necrons', берсы: 'khorne berzerkers', дг: 'death guard',
    гиллиман: 'guilliman', марины: 'adeptus astartes', тираниды: 'tyranids'
}

const label = (...parts) => uniq(parts.filter(Boolean)).join(' · ')
const names = item => [item?.name, item?.nameEn]
const compact = text => text.replaceAll(' ', '')
const plain = text => (text || '').replace(/\*/g, '').replace(/\s+/g, ' ').trim()

const cache = new WeakMap()

export function getSearchIndex(data) {
    if (cache.has(data.datasheet)) return cache.get(data.datasheet)
    const groups = {}
    const publications = keyBy(data.publication, 'id')
    const factions = keyBy(data.faction_keyword, 'id')
    const detachments = keyBy(data.detachment, 'id')
    const units = keyBy(data.datasheet, 'id')
    const add = (category, item, options = {}) => {
        const title = options.title || item.name
        if (!title) return
        const publication = publications[options.publicationId || item.publicationId]
        const entry = {
            category, item, ...options, title,
            source: options.source || publication?.name,
            legend: Boolean(item.isLegends || options.unit?.isLegends || publication?.isLegends),
            patrol: Boolean(item.isCombatPatrol || publication?.isCombatPatrol || options.patrol),
            titles: uniq([title, item.nameEn, item.titleEn, options.alias].filter(Boolean).map(normalize)).map(name =>
                ({name, joined: compact(name), words: name.split(' ')})),
            secondary: normalize(options.secondary),
            body: normalize(options.text)
        }
        if (!groups[category]) groups[category] = []
        groups[category].push(entry)
    }

    const keywords = keyBy(data.keyword, 'id')
    const miniatures = keyBy(data.miniature, 'id')
    const unitKeywords = groupBy(data.datasheet_faction_keyword, 'datasheetId')
    const tags = {}
    data.miniature_keyword.forEach(link => {
        const id = miniatures[link.miniatureId]?.datasheetId
        if (!tags[id]) tags[id] = []
        tags[id].push(keywords[link.keywordId])
    })
    const compositions = groupBy(orderBy(data.unit_composition, 'displayOrder'), 'datasheetId')
    data.datasheet.forEach(unit => {
        const factionTags = (unitKeywords[unit.id] || []).map(link => factions[link.factionKeywordId])
        const all = uniq([...factionTags, ...(tags[unit.id] || [])].filter(Boolean))
        add('Datasheets', unit, {
            points: compositions[unit.id]?.[0].points,
            secondary: all.flatMap(names).join(' '),
            keywords: all.map(tag => tag.name).join(', ')
        })
    })

    const sections = keyBy(data.rule_section, 'id')
    const parts = groupBy(data.rule_container_component, 'ruleContainerId')
    const ruleText = rows => plain(orderBy(rows, 'displayOrder')
        .map(part => [part.title, part.textContent, part.trigger, part.effect].join(' ')).join(' '))
    data.rule_container.forEach(rule => {
        const section = sections[rule.ruleSectionId]
        add('Rules', rule, {
            title: rule.title, publicationId: section?.publicationId,
            source: label(publications[section?.publicationId]?.name, section?.name, rule.subtitle),
            text: ruleText(parts[rule.id])
        })
    })
    const detachmentRules = groupBy(data.detachment_rule, 'detachmentId')
    data.detachment.forEach(item => {
        const rules = detachmentRules[item.id] || []
        add('Detachments', item, {secondary: rules.flatMap(names).join(' '), rules: rules.map(rule => rule.name).join(', ')})
    })
    const detachmentInfo = item => {
        const detachment = detachments[item.detachmentId]
        const publicationId = item.publicationId || detachment?.publicationId
        return {publicationId, patrol: detachment?.isCombatPatrol, source: label(publications[publicationId]?.name, detachment?.name)}
    }
    data.stratagem.forEach(item => add('Stratagems', item, detachmentInfo(item)))
    data.enhancement.forEach(item => add('Enhancements', item, detachmentInfo(item)))

    Constants.grandFactions.forEach(grand => grand.factions.forEach(faction => {
        const item = factions[faction.id]
        if (item && getCodexInfo(item.id)) add('Armies', item, {grandFaction: grand.name, alias: faction.name})
    }))
    const armyParts = groupBy(data.rule_container_component, 'armyRuleId')
    data.army_rule.forEach(item => {
        const faction = factions[publications[item.publicationId]?.factionKeywordId]
        if (faction) add('Army Rules', item, {faction, text: ruleText(armyParts[item.id])})
    })

    const abilities = keyBy(data.datasheet_ability, 'id')
    const unitItem = (category, unit, item, title) => {
        if (unit && item) add(category, item, {
            unit, title, source: unit.name, publicationId: unit.publicationId, patrol: unit.isCombatPatrol
        })
    }
    data.datasheet_datasheet_ability.forEach(link => {
        const ability = abilities[link.datasheetAbilityId]
        if (['core', 'datasheet', 'faction'].includes(ability?.abilityType)) {
            unitItem('Datasheet Abilities', units[link.datasheetId], ability)
        }
    })
    data.datasheet_rule.forEach(rule => unitItem('Datasheet Abilities', units[rule.datasheetId], rule))

    const gear = keyBy(data.wargear_item, 'id')
    const profiles = groupBy(data.wargear_item_profile, 'wargearItemId')
    const options = groupBy(data.wargear_option, 'wargearOptionGroupId')
    const seen = new Set()
    data.wargear_option_group.forEach(group => {
        const unit = units[group.datasheetId]
        options[group.id]?.forEach(option => {
            const item = gear[option.wargearItemId]
            if (!item || !unit || seen.has(unit.id + item.id)) return
            seen.add(unit.id + item.id)
            if (item.wargearType === 'wargear' && item.ruleText) unitItem('Datasheet Abilities', unit, item)
            profiles[item.id]?.forEach(profile => {
                const title = item.name === profile.name ? item.name : [item.name, profile.name].filter(Boolean).join(' – ')
                unitItem('Weapons', unit, profile, title)
            })
        })
    })
    const packs = keyBy(data.mission_pack, 'id')
    const mission = (item, kind) => {
        const pack = packs[item.missionPackId]
        add(kind === 'primary' ? 'Primary Missions' : 'Secondary Missions', item, {
            kind, source: label(pack?.name, detachments[item.detachmentId]?.name), patrol: pack?.nameEn === 'Combat Patrol'
        })
    }
    data.primary_mission.forEach(item => mission(item, 'primary'))
    data.secondary_mission.forEach(item => mission(item, 'secondary'))
    cache.set(data.datasheet, groups)
    return groups
}

function near(word, token) {
    if (Math.abs(word.length - token.length) > 1) return false
    let i = 0
    while (i < word.length && word[i] === token[i]) i++
    if (word.length !== token.length) {
        const [long, short] = word.length > token.length ? [word, token] : [token, word]
        return long.slice(i + 1) === short.slice(i)
    }
    return word.slice(i + 1) === token.slice(i + 1) ||
        (word[i] === token[i + 1] && word[i + 1] === token[i] && word.slice(i + 2) === token.slice(i + 2))
}

function score(entry, {query, joined, tokens}) {
    let rank = Infinity
    for (const {joined: key, words} of entry.titles) {
        if (key === joined) return 0
        if (key.startsWith(joined)) rank = Math.min(rank, 1)
        else if (tokens.every(token => words.includes(token))) rank = Math.min(rank, 2)
        else if (key.includes(joined) || tokens.every(token => words.some(word => word.startsWith(token)))) {
            rank = Math.min(rank, 3)
        }
    }
    if (rank < 4) return rank
    if (entry.secondary && tokens.every(token => (' ' + entry.secondary).includes(' ' + token)
        || entry.titles.some(title => title.words.some(word => word.startsWith(token))))) return 4
    if (entry.body && (' ' + entry.body).includes(' ' + query)) return 5
    if (joined.length >= 5 && entry.titles.some(title => near(title.joined, joined) ||
        tokens.every(token => title.words.some(word => word === token || (token.length >= 5 && near(word, token)))))) return 6
    return Infinity
}

const prepare = query => ({query, tokens: query.split(' '), joined: compact(query)})

export function searchIndex(groups, value, {hideLegends, hidePatrol} = {}) {
    const input = normalize(value)
    if (!input) return {}
    const original = prepare(input)
    const expanded = original.tokens.map(word => Object.hasOwn(aliases, word) ? aliases[word] : word).join(' ')
    const alternative = expanded === input ? null : prepare(expanded)
    const results = {}
    Object.entries(groups).forEach(([category, entries]) => {
        const matches = []
        entries.forEach(entry => {
            if ((hideLegends && entry.legend) || (hidePatrol && entry.patrol)) return
            const direct = score(entry, original)
            const rank = alternative ? Math.min(direct, score(entry, alternative)) : direct
            if (Number.isFinite(rank)) matches.push({...entry, rank})
        })
        if (matches.length) results[category] = orderBy(matches, ['legend', 'rank', 'patrol', 'title'])
    })
    return results
}
