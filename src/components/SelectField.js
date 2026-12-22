import React, {useId} from 'react'
import Select from '@mui/joy/Select'
import Option, {optionClasses} from '@mui/joy/Option'
import map from 'lodash/map'
import Styles from './styles/SelectField.module.css'

const fieldColors = {
    backgroundColor: 'var(--bg)',
    color: 'var(--text)',
    borderColor: 'var(--gold)'
}

const selectSx = {
    ...fieldColors,
    '--Select-minHeight': '52px',
    '--Select-radius': '14px',
    '--Select-paddingInline': '16px',
    '--Select-focusedHighlight': 'var(--gold)',
    '--joy-palette-focusVisible': 'var(--gold)',
    width: '100%',
    minWidth: 0,
    fontFamily: 'Minion Pro Regular',
    fontSize: '16px',
    boxShadow: 'none',
    '&:hover, &:active, &.Mui-expanded, &.Mui-focusVisible': fieldColors,
    '&.Mui-focusVisible::before': {
        boxShadow: 'inset 0 0 0 2px var(--gold)'
    },
    '& .MuiSelect-indicator': {color: 'var(--gold)'},
    '&.Mui-disabled': {
        backgroundColor: 'var(--bg)',
        color: 'var(--muted)',
        borderColor: 'var(--border)',
        '& .MuiSelect-indicator': {color: 'var(--muted)'}
    }
}

const listboxSx = {
    '--joy-palette-focusVisible': 'var(--gold)',
    zIndex: 10001,
    maxHeight: '45vh',
    overflowY: 'auto',
    padding: '6px',
    border: '1px solid var(--gold)',
    borderRadius: '14px',
    backgroundColor: 'var(--card)',
    color: 'var(--text)',
    fontFamily: 'Minion Pro Regular',
    boxShadow: '0 8px 24px #0008'
}

// Состояния задаём у самих пунктов: список открывается в портале вне поля.
const optionSx = {
    color: 'var(--text)',
    backgroundColor: 'transparent',
    borderRadius: '8px',
    fontSize: '16px',
    [`&&:hover, &&:active, &&.${optionClasses.highlighted}`]: {
        backgroundColor: 'var(--card-active)',
        color: 'var(--text)'
    },
    '&&[aria-selected="true"]': {
        backgroundColor: 'var(--card-active)',
        color: 'var(--gold-light)',
        fontFamily: 'Minion Pro Bold'
    },
    '&&.Mui-focusVisible, &&:focus-visible': {
        outline: '1px solid var(--gold)',
        outlineOffset: '-1px'
    },
    '&&.Mui-disabled': {
        backgroundColor: 'transparent',
        color: 'var(--muted)',
        opacity: 0.5
    }
}

const SelectField = ({label, options, value, onChange, disabled = false, placeholder}) => {
    const id = useId()

    return <div className={Styles.field}>
        {label ? <label className={Styles.label} htmlFor={id}>{label}</label> : null}
        <Select
            id={id}
            value={value}
            disabled={disabled}
            placeholder={placeholder}
            onChange={(_, selected) => {
                if (selected !== null) onChange(selected)
            }}
            sx={selectSx}
            slotProps={{listbox: {sx: listboxSx}}}
        >
            {map(options, option => (
                <Option key={option.value} value={option.value} disabled={option.disabled} sx={optionSx}>
                    {option.label}
                </Option>
            ))}
        </Select>
    </div>
}

export default SelectField
