/** User-facing copy for each reason a license check can return (LicenseStatusDto.reason). */
export const REASON_COPY: Record<string, string> = {
  not_entitled: 'Your subscription is no longer active. Renew or enter a new license key below.',
  unreachable: "Couldn't verify your license and the offline grace period has expired. Check your connection and try again.",
  activation_limit_reached: 'This license key has reached its device activation limit. Free up a seat in your Polar customer portal, then retry.',
  grace_period: 'Your license is valid but could not be freshly verified — Pro features remain enabled for now.',
};
