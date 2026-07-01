# Scope and User Flow

## Goal

Let a user capture a voice recording, control it while the app is foregrounded
or backgrounded where supported, and play the latest completed chunk session.

## Primary flow

1. The user opens the recorder screen.
2. The user grants microphone access and, on Android, notification access needed
   for background recording.
3. The user starts recording and sees elapsed time and an audio-level indicator.
4. The user may pause, resume, navigate elsewhere in the app, or background the
   app on a supported native platform.
5. The user stops to keep the recording or cancels to discard it.
6. The latest kept recording is available for local playback as an ordered list
   of playable chunk files plus aggregate duration and size metadata.

## In scope

- Android, iOS, and web recording through `expo-audio`.
- Start, pause, resume, stop, and cancel controls.
- Native background recording on Android and iOS.
- Cross-screen controls through a global recording widget.
- Android foreground notification controls.
- Selection and persistence of an available microphone input.
- Local playback of the latest completed recording session.

## Out of scope

- Upload, synchronization, transcription, or voice cloning.
- A persistent library of recordings across app restarts.
- Editing, trimming, waveform editing, or format conversion.
- Guaranteed web background recording.
- Recovery of an interrupted recording after the process is terminated.
- Merging chunk files into one exported audio file.
