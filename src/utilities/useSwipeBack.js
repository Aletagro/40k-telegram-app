import {useEffect, useRef} from 'react'
import {useNavigate, useLocation} from 'react-router-dom'
import {isVk} from './platform'
import {useTab} from '../navigation/TabContext'

const useSwipeBack = () => {
    const navigate = useNavigate()
    const {active, root} = useTab()
    const {pathname} = useLocation()
    const touchStart = useRef(null)

    useEffect(() => {
        touchStart.current = null
        if (!active || pathname === root) return

        const handleTouchStart = (event) => {
            const touch = event.touches[0]
            if (touch.clientX < 50 && !event.target.closest('nav')) {
                touchStart.current = {x: touch.clientX, y: touch.clientY}
                // Иначе VK воспринимает жест от левого края как закрытие мини-приложения.
                if (isVk && event.cancelable) event.preventDefault()
            }
        }
        const handleTouchMove = (event) => {
            if (!touchStart.current) return
            const deltaX = event.touches[0].clientX - touchStart.current.x
            const deltaY = event.touches[0].clientY - touchStart.current.y
            if (Math.abs(deltaY) > 16 && Math.abs(deltaY) > Math.abs(deltaX)) {
                touchStart.current = null
                return
            }
            if (isVk && event.cancelable) event.preventDefault()
            if (deltaX > 100) {
                touchStart.current = null
                navigate(-1)
            }
        }
        const handleTouchEnd = () => { touchStart.current = null }
        document.addEventListener('touchstart', handleTouchStart, {passive: false})
        document.addEventListener('touchmove', handleTouchMove, {passive: false})
        document.addEventListener('touchend', handleTouchEnd)
        document.addEventListener('touchcancel', handleTouchEnd)
        return () => {
            document.removeEventListener('touchstart', handleTouchStart)
            document.removeEventListener('touchmove', handleTouchMove)
            document.removeEventListener('touchend', handleTouchEnd)
            document.removeEventListener('touchcancel', handleTouchEnd)
        }
    }, [navigate, pathname, active, root])
}

export default useSwipeBack
