# Android Activity link recovery

This local Expo module closes the link-delivery gap when Android recreates
`MainActivity` while the ReactHost survives. The app's activity must use
`singleTask`; the native preparation gate checks that configuration.

Android can recreate the activity with its **original** launch Intent, then call
`onNewIntent` with the new URL before React Navigation reattaches its URL listener.
The recreated Router also restores its previous navigation state. Handling only
`getInitialURL`, or deduplicating URL strings, misses this case.

- The native lifecycle listener identifies recreation by task ID. It ignores the
  same task's historical `onCreate` Intent and retains any unconsumed link.
- A fresh task in a surviving host can queue its initial URL. A new process leaves
  initial-link handling to Expo Router. Android launches from history do not queue
  an old URL ([Android Intent reference](https://developer.android.com/reference/android/content/Intent#FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY)).
- `onNewIntent` before Router readiness keeps the latest incoming app URL. Once
  the navigation container is ready, ordinary warm links use React Native's event.
- The JS recovery component listens to navigation readiness and foreground entry.
  `takeRecreatedLink` acknowledges readiness and atomically consumes the pending
  link. It must only be called after the navigation container is ready.
- Navigation stays in Expo Router and its existing account guards. The bridge
  does not read an image, submit a request, or grant access to a resource.

The in-memory Intent registry holds no Activity or persistent URL history. Its
listener keeps only a weak Activity reference to update the current warm Intent.

The current Router path is also stored in Android's instance-state Bundle. A CNG
plugin saves that small string before `super.onSaveInstanceState`, and restores
it into the launch Intent **before** React loads. This restores the editor after
process death even if the user reached it through UI navigation. Only our route
is restored: `super.onCreate(null)` continues to prevent stale RN fragment state
from being revived. A different incoming launch URI/action takes precedence.
Only route and launch URI/action strings are copied into the Bundle; image and
session stores are not copied. Image recovery stays in the account-scoped
selection manager. The module is absent on iOS and web.

SDK 56's exported `useUnstableGlobalHref` supplies the encoded current route.
The JS adapter accepts local paths only, to reject a future universal-URL format;
SDK upgrades must re-run the native route and process-recovery journeys.

Tests: `pnpm test:android-recovery` compiles and runs the registry tests with
Robolectric. `pnpm test:android-native` additionally runs the actual Android
lifecycle, URL, image selection, painting and export journeys. Unit tests alone
do not establish device acceptance.
