import fs from 'node:fs'
import type { ConfigContext, ExpoConfig } from 'expo/config'

/**
 * Extends app.json. `android.googleServicesFile` (FCM) is only set when the file exists locally or EAS
 * provides it through the GOOGLE_SERVICES_JSON file env var, so `expo config` works without it.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? './google-services.json'
  const hasFile = process.env.GOOGLE_SERVICES_JSON !== undefined || fs.existsSync(googleServicesFile)
  return {
    ...config,
    android: { ...config.android, ...(hasFile ? { googleServicesFile } : {}) },
  } as ExpoConfig
}
