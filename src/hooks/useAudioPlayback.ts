import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import type { RecordedAudio } from "./useVoiceRecording";

export type UseAudioPlaybackResult = {
  isPlaying: boolean;
  isLoaded: boolean;
  currentTimeMillis: number;
  durationMillis: number;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seekToMillis: (millis: number) => void;
};

const enablePlaybackAudioMode = () =>
  setAudioModeAsync({
    playsInSilentMode: true,
    allowsRecording: false,
    shouldPlayInBackground: false,
  });

const resolveAudioUri = (audio: RecordedAudio): string => {
  if (Platform.OS === "web") {
    return URL.createObjectURL(audio.blob);
  }
  const nativeFile = audio.blob as unknown as { uri?: string };
  if (!nativeFile.uri) {
    throw new Error("Recording blob is missing a uri");
  }
  return nativeFile.uri;
};

export function useAudioPlayback(
  audio: RecordedAudio | null,
): UseAudioPlaybackResult {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const lastAudioRef = useRef<RecordedAudio | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    void enablePlaybackAudioMode().catch(console.error);
  }, []);

  useEffect(() => {
    if (audio === lastAudioRef.current) {
      return;
    }
    lastAudioRef.current = audio;

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    if (!audio) {
      player.pause();
      player.seekTo(0);
      return;
    }

    const uri = resolveAudioUri(audio);
    if (Platform.OS === "web") {
      objectUrlRef.current = uri;
    }
    player.replace(uri);
  }, [audio, player]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  const play = () => {
    if (!audio) {
      return;
    }
    player.play();
  };

  const pause = () => {
    player.pause();
  };

  const toggle = () => {
    if (!audio) {
      return;
    }
    if (status.playing) {
      player.pause();
    } else {
      player.play();
    }
  };

  const seekToMillis = (millis: number) => {
    player.seekTo(millis / 1000);
  };

  return {
    isPlaying: status.playing,
    isLoaded: status.isLoaded,
    currentTimeMillis: status.currentTime * 1000,
    durationMillis: status.duration * 1000,
    play,
    pause,
    toggle,
    seekToMillis,
  };
}
