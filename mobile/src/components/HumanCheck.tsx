import { type ComponentType, forwardRef, type Ref, useImperativeHandle, useRef } from 'react';
import { Platform, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { SITE_URL, TURNSTILE_SITE_KEY } from '@/lib/config';
import { useTheme } from '@/theme';

// The package's own props type is empty under the current React Native types, so the few used here are listed.
const Page = WebView as unknown as ComponentType<{
  ref?: Ref<WebView>;
  source: { html: string; baseUrl: string };
  originWhitelist: string[];
  onMessage: (event: WebViewMessageEvent) => void;
  scrollEnabled: boolean;
  style: { backgroundColor: string };
}>;

export interface HumanCheckHandle {
  /** A token works once, so get a new one after every request. */
  reset: () => void;
}

/** False when no key is set: then the API doesn't ask for the check either. */
export const humanCheckOn = TURNSTILE_SITE_KEY !== '' && Platform.OS !== 'web';

const page = (dark: boolean) => `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;background:transparent}</style><div id="box"></div>
<script>
const send = (token) => window.ReactNativeWebView.postMessage(token);
function ready() {
  turnstile.render('#box', { sitekey: ${JSON.stringify(TURNSTILE_SITE_KEY)}, theme: '${dark ? 'dark' : 'light'}', size: 'flexible',
    callback: send, 'expired-callback': () => send(''), 'error-callback': () => send('') });
}
</script><script src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=ready&render=explicit" async></script>`;

/** Cloudflare's bot check, which the API wants for sign in, sign up, password reset and messages from guests. */
export const HumanCheck = forwardRef<HumanCheckHandle, { onToken: (token: string | null) => void }>(function HumanCheck({ onToken }, ref) {
  const theme = useTheme();
  const web = useRef<WebView>(null);
  useImperativeHandle(ref, () => ({
    reset: () => {
      onToken(null);
      web.current?.injectJavaScript('window.turnstile && turnstile.reset(); true;');
    },
  }));
  if (!humanCheckOn) return null;
  return (
    <View style={{ height: 70 }}>
      <Page
        ref={web}
        // Cloudflare accepts the key only on the website's own address.
        source={{ html: page(theme.dark), baseUrl: SITE_URL }}
        originWhitelist={['https://*', 'about:*']}
        onMessage={(event) => onToken(event.nativeEvent.data || null)}
        scrollEnabled={false}
        style={{ backgroundColor: 'transparent' }}
      />
    </View>
  );
});
