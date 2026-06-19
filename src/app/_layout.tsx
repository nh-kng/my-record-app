import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { FloatingRecordingWidget } from '@/components/organisms/global-recording-widget/FloatingRecordingWidget';
import { VoiceNotesStateProvider } from '@/components/pages/voice-notes/VoiceNotesStateProvider';
import React from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

export default function TabLayout() {
  const colorScheme = useColorScheme();
  return (
    <GestureHandlerRootView style={styles.root}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <VoiceNotesStateProvider>
          <AnimatedSplashOverlay />
          <AppTabs />
          <FloatingRecordingWidget />
        </VoiceNotesStateProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
