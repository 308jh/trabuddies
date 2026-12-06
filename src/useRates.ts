import { useCallback, useEffect, useState } from 'react'
import { getRates, type RateSet } from './rates'

// Loads the rates once and shares them. refresh() downloads fresh ones.
export function useRates(needed = true) {
  const [set, setSet] = useState<RateSet | null>(null)
  const [loading, setLoading] = useState(needed)
  const [error, setError] = useState('')

  const load = useCallback((force: boolean) => {
    setLoading(true)
    setError('')
    return getRates(force)
      .then(setSet)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load exchange rates.'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (needed) load(false)
  }, [needed, load])

  return { set, loading, error, refresh: () => load(true) }
}
