import {
  getCurrentPolicyVersion,
  getTrackingWithoutConsent,
  isGlobalPrivacyControlEnabled,
} from './consent'
import { getGeoContext, getLocalConsentStatus } from './storage'
import type { AnalyticsConfig } from './types'

export function regionalMode(config: AnalyticsConfig) {
  const version = config.consent?.measurementPolicy
  if (!version || !config.consent?.regionalStatistics) return 'standard'
  if (isGlobalPrivacyControlEnabled(config) || getLocalConsentStatus().consented === false)
    return 'off'
  if (getCurrentPolicyVersion() !== version) return 'off'
  if (getTrackingWithoutConsent(config) !== 'limited') return 'ask'
  const country = getGeoContext()?.country
  return country === 'CA' || country === 'US' ? 'basic' : 'off'
}

export function hasRegionalDisclosure() {
  return getGeoContext()?.country === 'CA' && !!document.querySelector('[data-ci-regional-notice]')
}
