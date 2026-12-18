import { expect, it, vi } from 'vitest'

import { boot, setGlobalPrivacyControl, setPageHidden, settle } from './helpers'
const config = {
  consent: { measurementPolicy: '1', trackingWithoutConsent: 'none' as const },
}
it('measures an undecided page once on exit without tags, attribution or a shared visitor ID', async () => {
  const load = vi.fn()
  window.history.replaceState(null, '', '/pricing?utm_source=test#link')
  const { api } = await boot({
    config: { ...config, plugins: [{ name: 'ads', load }] },
    trackingWithoutConsent: 'limited',
  })
  expect(await api.events()).toHaveLength(0)
  setPageHidden(true)
  window.dispatchEvent(new Event('pagehide'))
  await settle()
  const events = await api.events()
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({
    trackingCategory: 'limited',
    name: 'page_view',
    props: { statisticsChoice: 'pending', measurementPolicy: '1' },
  })
  expect(events[0]?.pageViewId).toBeUndefined()
  expect(JSON.stringify(events)).not.toMatch(/utm_source|userAgent|referrer|#link/)
  expect(load).not.toHaveBeenCalled()
})
it.each(['none', 'limited'] as const)(
  'starts one fresh view after statistics opt-in (%s)',
  async trackingWithoutConsent => {
    const { analytics, api } = await boot({ config, trackingWithoutConsent })
    await analytics.consent.set({ statistics: true })
    await settle()
    setPageHidden(true)
    const events = await api.events()
    expect(events.filter(e => e.name === 'page_view')).toHaveLength(1)
    expect(events[0]).toMatchObject({
      trackingCategory: 'full',
      props: { measurementPolicy: '1' },
    })
  },
)
it.each(['refused', 'unknown', 'mismatch'])('sends nothing for %s', async state => {
  const { analytics, api } = await boot({
    config,
    policyVersion: state === 'mismatch' ? 'old' : '1',
    trackingWithoutConsent: state === 'unknown' ? 'none' : 'limited',
  })
  if (state === 'refused') await analytics.consent.reject()
  setPageHidden(true)
  expect(await api.events()).toHaveLength(0)
})

it('caps marketing and forwards GPC with an explicit statistics choice', async () => {
  setGlobalPrivacyControl(true)
  const load = vi.fn()
  const { api, analytics } = await boot({
    config: { ...config, plugins: [{ name: 'ad', category: 'marketing', load }] },
    trackingWithoutConsent: 'limited',
  })
  await analytics.consent.accept()
  await settle()
  expect(load).not.toHaveBeenCalled()
  expect((await api.events())[0]?.props.measurementGpc).toBe(true)
})

it('does not turn a prior refusal into a limited view on policy change', async () => {
  localStorage.setItem('ci_consent_status', JSON.stringify({ consented: false, version: 'older' }))
  const { api } = await boot({ config, trackingWithoutConsent: 'limited' })
  setPageHidden(true)
  expect(await api.events()).toHaveLength(0)
})

const regional = {
  consent: { ...config.consent, regionalStatistics: true, choices: 'categories' as const },
}
it('skips the US prompt and keeps tags off until an explicit settings choice', async () => {
  const load = vi.fn()
  const { api, analytics } = await boot({
    config: { ...regional, plugins: [{ name: 'ads', category: 'marketing', load }] },
    trackingWithoutConsent: 'limited',
  })
  expect(document.querySelector('#ci-consent-banner')).toBeNull()
  setPageHidden(true)
  expect((await api.events())[0]?.trackingCategory).toBe('limited')
  expect(load).not.toHaveBeenCalled()
  analytics.consent.showBanner()
  expect(document.querySelector('#ci-consent-banner')).toBeTruthy()
})
it('asks for statistics only where basic views are disabled', async () => {
  const { analytics } = await boot({ config: regional, trackingWithoutConsent: 'none' })
  document.querySelector<HTMLButtonElement>('#ci-consent-accept')!.click()
  await settle()
  expect(analytics.consent.get().categories).toMatchObject({ statistics: true, marketing: false })
})
it.each([true, false])(
  'counts a Canadian page without a timer and reports footer presence (%s)',
  async present => {
    const { api } = await boot({
      config: regional,
      geo: { country: 'CA', continent: 'NA', requiresConsent: true },
      trackingWithoutConsent: 'limited',
    })
    if (present)
      document.body.insertAdjacentHTML(
        'beforeend',
        '<footer data-ci-regional-notice>Page counts</footer>',
      )
    expect(document.querySelector('#ci-consent-banner, #ci-basic-statistics')).toBeNull()
    setPageHidden(true)
    const events = await api.events()
    expect(events).toHaveLength(1)
    expect(events[0]?.props.regionalNotice).toBe(present || undefined)
  },
)
