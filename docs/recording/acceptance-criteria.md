# Acceptance Criteria

Use physical Android and iOS devices for background and input-routing checks.
Browser checks should cover current Chromium and Safari where available.

## Core scenarios

- **AC-001**: With permission granted, start changes the state to recording and
  elapsed time and metering begin updating.
- **AC-002**: Pause freezes elapsed time and metering; resume continues the same
  session.
- **AC-003**: Stop produces one playable result with a non-zero size and returns
  the UI to idle.
- **AC-004**: Cancel returns to idle and does not replace the latest completed
  recording.
- **AC-005**: Repeated rapid control presses do not create two recorders, crash,
  or finalize the same session twice.
- **AC-006**: Denying microphone permission does not start recording and shows a
  recovery path.

## Navigation and background

- **AC-010**: Navigating away during recording keeps the session active and
  exposes the global widget.
- **AC-011**: Widget pause, resume, stop, and cancel actions update the recorder
  screen consistently.
- **AC-012**: On Android, backgrounding or locking the device preserves recording
  and shows an ongoing notification whose actions control the active session.
- **AC-013**: On iOS, backgrounding or locking the device preserves recording.
- **AC-014**: Returning to the foreground shows the correct state and elapsed
  time after native background recording.

## Output and devices

- **AC-020**: Native output is an `.m4a` AAC mono file at the configured sample
  rate and bitrate.
- **AC-021**: Web output uses a browser-supported MIME type and matching file
  extension and can be played after stopping.
- **AC-022**: A selected microphone remains selected on the next launch when it
  is still connected; otherwise the app falls back to an available input.
- **AC-023**: Disconnecting the active external input does not leave controls in
  a false recording state.

## Release gate

Run `yarn lint`, then complete AC-001 through AC-006 on every supported platform
and the relevant platform scenarios above before releasing recording changes.
