import { afterEach, expect, it, vi } from 'vitest'

import { initStatistics } from './statistics'

const options = {
  policy: 'test-stats-1',
  consentDomain: 'example.test',
  banner: { injectStyles: false },
  pageCategory: () => 'Home',
  onView: vi.fn(),
}
afterEach(() => {
  document.cookie = 'test-stats-1=; Max-Age=0; Domain=example.test; Path=/'
  document.body.replaceChildren()
})
it('requires a decision, shares only the preference and checks it again on navigation', () => {
  const stats = initStatistics(options)
  expect(options.onView).not.toHaveBeenCalled()
  document.querySelectorAll<HTMLButtonElement>('#ci-consent-banner button')[1]!.click()
  expect(document.cookie).toContain('test-stats-1=yes')
  expect(options.onView).toHaveBeenCalledTimes(1)
  document.cookie = 'test-stats-1=no; Domain=example.test; Path=/'
  history.pushState({}, '', '/next')
  stats.navigate()
  expect(options.onView).toHaveBeenCalledTimes(1)
  stats.stop()
})
it('rejects unrelated cookie domains', () => {
  expect(() => initStatistics({ ...options, consentDomain: 'other.test' })).toThrow()
})

it('counts basic pages without creating a preference and honors refusal', () => {
  const onView = vi.fn()
  const stats = initStatistics({ ...options, mode: 'basic', onView })
  expect(document.getElementById('ci-consent-banner')).toBeNull()
  expect(document.cookie).not.toContain('test-stats-1')
  expect(onView.mock.calls[0]?.[0].statistics).toBe('basic')
  document.cookie = 'test-stats-1=no; Domain=example.test; Path=/'
  history.pushState({}, '', '/declined')
  stats.navigate()
  expect(onView).toHaveBeenCalledTimes(1)
  stats.stop()
})
