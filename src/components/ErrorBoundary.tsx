import { Component, ReactNode } from 'react';
import { View } from 'react-native';
import { clearCache } from '../feed';
import { space, useColors } from '../theme';
import { Button, T } from './ui';

function Sorry({ retry }: { retry: () => void }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: c.canvas, justifyContent: 'center', padding: space.s4, gap: space.s3 }}>
      <View style={{ gap: space.s1 }}>
        <T w="bold" size={22} accessibilityRole="header">Something went wrong</T>
        <T size={16} color={c.muted}>AI Radar couldn't show this screen. Your saved items are safe. Try again to load a fresh copy of the briefing.</T>
      </View>
      <Button title="Try again" onPress={retry} />
    </View>
  );
}

// Without this, one unexpected value closes the app, and the copy saved on the phone would close it again at every launch.
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  retry = async () => { await clearCache(); this.setState({ failed: false }); };
  render() { return this.state.failed ? <Sorry retry={this.retry} /> : this.props.children; }
}
