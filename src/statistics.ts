// Minimal first-party statistics for sites with a local collector. No attribution,
// visitor IDs, automatic URL capture, integrations or remote policy requests.
import {
  type BannerOptions,
  CONSENT_SETTINGS_SELECTOR,
  hideBanner,
  resolveBannerOptions,
  showBanner,
} from './banner'
import { resolveCookieDomain } from './cookie-domain'

export interface StatisticsOptions {
  /** Versioned preference cookie name. Change when the purpose changes. */
  policy: string
  /** Only share the decision with an explicitly named parent domain. */
  consentDomain?: string
  /** Set only from a trusted collector response. A basic view is never an opt-in. */
  mode?: 'basic' | 'ask' | 'off'
  banner: BannerOptions
  /** Map the current path to a safe label, or null to skip the page entirely. */
  pageCategory: (path: string) => string | null
  onView: (view: {
    page: string
    device: 'Small' | 'Medium' | 'Large'
    policy: string
    statistics: true | 'basic'
    gpc: boolean
  }) => void
}

export function initStatistics(options: StatisticsOptions) {
  if (typeof window === 'undefined' || window.top !== window.self)
    return { navigate() {}, stop() {} }
  const { policy, consentDomain, pageCategory, onView } = options
  const domain = resolveCookieDomain(location.hostname, consentDomain)
  if (consentDomain && !domain) throw new Error('Invalid statistics consent domain')
  if (!/^[a-z0-9_-]{3,64}$/i.test(policy)) throw new Error('Invalid statistics policy')
  const banner = resolveBannerOptions(options.banner)
  function preference() {
    try {
      const values = document.cookie
        .split(';')
        .map(pair => pair.trim())
        .filter(pair => pair.startsWith(policy + '='))
      if (values.length !== 1) return null
      return values[0] === policy + '=yes' ? true : values[0] === policy + '=no' ? false : null
    } catch {
      return null
    }
  }
  let previous: string | undefined
  let viewed = false
  let stopped = false
  let last = preference()
  const mode = options.mode ?? 'ask'
  const gpc = () =>
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true
  const shouldAsk = () => mode === 'ask' && banner.autoShow && !gpc()
  function measure() {
    const page = pageCategory(location.pathname)
    const choice = preference()
    if (stopped || !page || viewed || choice === false) return
    if (choice !== true && (mode !== 'basic' || gpc())) return
    viewed = true
    onView({
      page,
      device: window.innerWidth < 640 ? 'Small' : window.innerWidth < 1024 ? 'Medium' : 'Large',
      policy,
      statistics: choice === true ? true : 'basic',
      gpc: gpc(),
    })
  }
  function decide(allow: boolean) {
    try {
      document.cookie =
        policy +
        '=' +
        (allow ? 'yes' : 'no') +
        '; Path=/; Max-Age=15552000; SameSite=Lax' +
        (domain ? '; Domain=' + domain : '') +
        (location.protocol === 'https:' ? '; Secure' : '')
    } catch {
      return
    }
    last = preference()
    if (allow && last === true) measure()
  }
  function open(focus = false) {
    showBanner(banner, { onAccept: () => decide(true), onReject: () => decide(false) }, { focus })
  }
  function settings(event: MouseEvent) {
    if (event.target instanceof Element && event.target.closest(CONSENT_SETTINGS_SELECTOR)) {
      event.preventDefault()
      open(true)
    }
  }
  function sync() {
    const choice = preference()
    if (choice === last) return
    last = choice
    hideBanner()
    if (choice === null && shouldAsk() && pageCategory(location.pathname)) open()
    if (choice === true && !document.hidden) measure()
  }
  function navigate() {
    if (stopped || previous === location.pathname) return
    previous = location.pathname
    viewed = false
    last = preference()
    if (!pageCategory(previous) || last !== null) hideBanner()
    else if (shouldAsk()) open()
    measure()
  }
  // Storage events do not cross origins. Recheck on each navigation and when a tab returns.
  const timer = window.setInterval(() => {
    if (!document.hidden) sync()
  }, 2000)
  document.addEventListener('visibilitychange', sync)
  document.addEventListener('click', settings)
  navigate()
  return {
    navigate,
    stop() {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', sync)
      document.removeEventListener('click', settings)
      hideBanner()
    },
  }
}
