import { useEffect } from 'react'
import { useAuth } from '../context/AuthContext'

/**
 * Public pages have no route guard to load the session. A page that changes for a signed-in
 * contributor (the landing page's buttons, the contact form's topics, C2) checks it itself.
 */
export function usePublicSession() {
  const auth = useAuth()
  const { sessionChecked, ensureSession } = auth
  useEffect(() => {
    if (!sessionChecked) void ensureSession?.()
  }, [sessionChecked, ensureSession])
  return auth
}
