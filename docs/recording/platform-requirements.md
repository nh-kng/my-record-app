# Platform Requirements

These constraints follow the [Expo SDK 55 `expo-audio` reference](https://docs.expo.dev/versions/v55.0.0/sdk/audio/).

## Shared

- **PLAT-001**: Runtime recording mode must enable `allowsRecording` before
  recorder preparation.
- **PLAT-002**: Native background recording must also enable
  `allowsBackgroundRecording` at runtime.
- **PLAT-003**: Runtime audio mode must keep `playsInSilentMode: true`,
  `shouldRouteThroughEarpiece: false`, and `interruptionMode: "doNotMix"` while
  recording is active.
- **PLAT-004**: Headphone or Bluetooth disconnection may stop audio; the UI must
  converge to a non-recording state if the recorder is no longer active.

## Android

- **PLAT-010**: The native app must declare `RECORD_AUDIO`,
  `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE`, and
  `POST_NOTIFICATIONS` as required for supported OS versions.
- **PLAT-011**: Background recording must run as a microphone foreground service
  with a persistent recording notification.
- **PLAT-012**: The notification must provide pause/resume, stop, and cancel
  actions that update the same recording session as the in-app controls.

## iOS

- **PLAT-020**: `NSMicrophoneUsageDescription` must explain microphone access.
- **PLAT-021**: The native target must include the `audio` background mode.
- **PLAT-022**: Recording must work while the screen is locked after background
  recording is configured and enabled.

## Web

- **PLAT-030**: Recording requires a secure browser context except for browser
  exceptions such as local development.
- **PLAT-031**: The app must tolerate browser-specific `MediaRecorder` format
  support and use the first supported format from its compatibility list.
- **PLAT-032**: Web recording ends when the recorder component is torn down; web
  background recording is not guaranteed.
- **PLAT-033**: Consumers must not assume WebM duration metadata is present,
  because Chromium may omit it from `MediaRecorder` output.

## Build configuration

Changes to the `expo-audio` config plugin require a new native build. The
expected plugin settings are `recordAudioAndroid: true` and
`enableBackgroundRecording: true`, plus a user-facing microphone message.
