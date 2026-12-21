import React, {useState} from 'react'
import {Navigate} from 'react-router-dom'
import {toast} from 'react-toastify'
import Button from '../components/Button'
import Modal from '../components/Modal'
import Tile from '../components/Tile'
import Constants from '../Constants'
import {main, isOwner} from '../utilities/appState'
import {sendPersonalMessage, sendBroadcast} from '../utilities/messages'
import Styles from './styles/Developer.module.css'

const MESSAGE_LIMIT = 4096

export default function Developer() {
    const [recipient, setRecipient] = useState(null)
    const [message, setMessage] = useState('')
    const [sending, setSending] = useState(false)
    const [confirm, setConfirm] = useState(false)
    if (!isOwner()) return <Navigate to="/" replace />

    const id = recipient ?? main.user?.id ?? ''
    const length = Array.from(message).length
    const disabled = sending || !message.trim() || length > MESSAGE_LIMIT
    const tg = window.Telegram?.WebApp

    const send = async everyone => {
        if (disabled || !isOwner()) return
        setConfirm(false)
        setSending(true)
        const error = everyone ? await sendBroadcast(message) : await sendPersonalMessage(id, message)
        setSending(false)
        if (error) toast.error(error, Constants.toastParams)
        else toast.success('Sent', Constants.toastParams)
    }

    return <div className={Styles.page}>
        <section className={Styles.panel}>
            <h3>Messages</h3>
            <label>User ID (40K database)
                <input inputMode="numeric" value={id} disabled={sending}
                    onChange={e => setRecipient(e.target.value.replace(/\D/g, ''))}/>
            </label>
            <label>Message
                <textarea rows={8} value={message} disabled={sending} onChange={e => setMessage(e.target.value)}/>
            </label>
            <span className={Styles.counter} data-over={length > MESSAGE_LIMIT}>{length} / {MESSAGE_LIMIT}</span>
            <Button disabled={disabled || !Number(id)} onClick={() => send(false)}>Send to user</Button>
            <Button type="danger" disabled={disabled} onClick={() => setConfirm(true)}>Send to everyone</Button>
        </section>
        <Tile compact title="Link Accounts" text="Telegram and VK in one account" navigateTo="linkAccounts"/>
        <details className={Styles.panel}>
            <summary>Debug info</summary>
            <div>Platform: {tg?.platform}</div>
            <div>Version: {tg?.version}</div>
            <div>Viewport height: {tg?.viewportHeight}</div>
            <div>User ID: {main.user?.id}</div>
            <div>Telegram ID: {main.tgId}</div>
            <div>VK ID: {main.vkId}</div>
        </details>
        {confirm && <Modal visible title="Send to all 40K users?" onClose={() => setConfirm(false)}>
            <p className={Styles.preview}>{message}</p>
            <Button type="secondary" onClick={() => setConfirm(false)}>Cancel</Button>
            <Button type="danger" disabled={disabled} onClick={() => send(true)}>Send to everyone</Button>
        </Modal>}
    </div>
}
