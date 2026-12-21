import Constants from '../Constants'

const BROADCAST_TIMEOUT = 5 * 60 * 1000
// Shared across screen remounts. A lost response does not mean the server stopped sending.
let pending = false

async function send(path, params, timeout) {
    if (pending) return 'A message is already being sent.'
    pending = true
    const controller = new AbortController()
    const timer = timeout && setTimeout(() => controller.abort(), timeout)
    try {
        const response = await fetch(`${Constants.domain}/users/${path}?${new URLSearchParams(params)}`, {
            method: 'POST',
            headers: {Accept: 'application/json'},
            redirect: 'error',
            signal: controller.signal
        })
        return response.ok ? null : `HTTP ${response.status}. Check delivery before sending again.`
    } catch {
        return controller.signal.aborted
            ? 'No confirmation after 5 minutes. The broadcast may still be running. Check before sending again.'
            : 'Delivery not confirmed. Check before sending again.'
    } finally {
        clearTimeout(timer)
        pending = false
    }
}

export const sendPersonalMessage = (id, message) => send('send_personal_message', {id, message})
export const sendBroadcast = message => send('send_mas_message', {message}, BROADCAST_TIMEOUT)
