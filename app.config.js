const { withInfoPlist } = require('expo/config-plugins');

// expo-task-manager asks for the old "fetch" background mode. Our one background task only needs "processing",
// and Apple objects to modes an app doesn't use.
const withoutFetch = config => withInfoPlist(config, c => {
  c.modResults.UIBackgroundModes = (c.modResults.UIBackgroundModes || []).filter(m => m !== 'fetch');
  return c;
});

// Adds to app.json. APP_RELEASE=store marks App Store builds and the updates meant for them (see README, Release).
module.exports = ({ config }) => {
  const store = process.env.APP_RELEASE === 'store';
  // To stderr, so tools that read the config as JSON aren't disturbed. Leaving accounts out is allowed.
  if (store && !process.env.EXPO_PUBLIC_API_URL) console.warn('EXPO_PUBLIC_API_URL is not set: this store build or update hides accounts, and with them account deletion. Fine only if no released version has accounts.');
  return withoutFetch({
    ...config,
    // Store: an update reaches only the app version it was made for, so it can't need native code the phone lacks.
    // Otherwise: the SDK version, which is what Expo Go looks for.
    runtimeVersion: { policy: store ? 'appVersion' : 'sdkVersion' },
  });
};
