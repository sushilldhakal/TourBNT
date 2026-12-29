import { Alert, Platform } from 'react-native';

/** Asks before something that can't be undone. */
export function confirm(title: string, text: string, action: string): Promise<boolean> {
  // React Native's Alert does nothing in a browser.
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm(`${title}\n\n${text}`));
  return new Promise((resolve) => {
    Alert.alert(title, text, [
      { text: 'Keep', style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ], { onDismiss: () => resolve(false) });
  });
}

export function tell(title: string, text?: string): void {
  if (Platform.OS === 'web') globalThis.alert(text ? `${title}\n\n${text}` : title);
  else Alert.alert(title, text);
}
