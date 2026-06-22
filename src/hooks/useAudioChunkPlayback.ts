import type {
  RecordingChunk,
  RecordingSession,
} from "@/hooks/useChunkRecording";
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioPlaylist,
  useAudioPlaylistStatus,
} from "expo-audio";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type useAudioChunkPlaybackResult = {
  isPlaying: boolean;
  isLoaded: boolean;
  currentTimeMillis: number;
  durationMillis: number;
  activeChunkSequence: number | null;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  toggleChunk: (chunk: RecordingChunk) => void;
  seekToMillis: (millis: number) => void;
};

const enablePlaybackAudioMode = (allowsRecording: boolean) =>
  setAudioModeAsync({
    playsInSilentMode: true,
    allowsRecording,
    shouldPlayInBackground: false,
  });

export function useAudioChunkPlayback(
  session: RecordingSession | null,
  chunks: RecordingChunk[] = [],
  allowsRecording = false,
): useAudioChunkPlaybackResult {
  const sources = useMemo(() => session?.playbackUris ?? [], [session]);
  const playlist = useAudioPlaylist({
    sources,
    loop: "none",
    updateInterval: 250,
  });
  const status = useAudioPlaylistStatus(playlist);
  const chunkPlayer = useAudioPlayer(null, { updateInterval: 250 });
  const chunkStatus = useAudioPlayerStatus(chunkPlayer);
  const [activeChunkSequence, setActiveChunkSequence] = useState<number | null>(
    null,
  );
  const activeChunkSequenceRef = useRef<number | null>(null);

  useEffect(() => {
    void enablePlaybackAudioMode(allowsRecording).catch(console.error);
  }, [allowsRecording]);

  useEffect(() => {
    activeChunkSequenceRef.current = activeChunkSequence;
  }, [activeChunkSequence]);

  useEffect(() => {
    if (chunkStatus.didJustFinish) {
      setActiveChunkSequence(null);
    }
  }, [chunkStatus.didJustFinish]);

  useEffect(() => {
    if (
      activeChunkSequence !== null &&
      !chunks.some((chunk) => chunk.sequence === activeChunkSequence)
    ) {
      chunkPlayer.pause();
      setActiveChunkSequence(null);
    }
  }, [activeChunkSequence, chunkPlayer, chunks]);

  const play = () => {
    if (sources.length === 0) {
      return;
    }
    chunkPlayer.pause();
    setActiveChunkSequence(null);
    if (status.currentIndex === sources.length - 1 && status.didJustFinish) {
      playlist.skipTo(0);
      void playlist.seekTo(0);
    }
    playlist.play();
  };

  const pause = () => {
    playlist.pause();
  };

  const toggleChunk = useCallback(
    (chunk: RecordingChunk) => {
      playlist.pause();

      if (
        activeChunkSequenceRef.current === chunk.sequence &&
        chunkStatus.playing
      ) {
        chunkPlayer.pause();
        return;
      }

      if (activeChunkSequenceRef.current !== chunk.sequence) {
        chunkPlayer.replace(chunk.uri);
        activeChunkSequenceRef.current = chunk.sequence;
        setActiveChunkSequence(chunk.sequence);
      } else if (chunkStatus.didJustFinish) {
        chunkPlayer.seekTo(0);
      }

      chunkPlayer.play();
    },
    [chunkPlayer, chunkStatus.didJustFinish, chunkStatus.playing, playlist],
  );

  const toggle = () => {
    if (status.playing) {
      pause();
    } else {
      play();
    }
  };

  const seekToMillis = (millis: number) => {
    void playlist.seekTo(millis / 1000);
  };

  return {
    isPlaying: status.playing,
    isLoaded: sources.length > 0 && status.isLoaded,
    currentTimeMillis: status.currentTime * 1000,
    durationMillis: status.duration * 1000,
    activeChunkSequence: chunkStatus.playing ? activeChunkSequence : null,
    play,
    pause,
    toggle,
    toggleChunk,
    seekToMillis,
  };
}
