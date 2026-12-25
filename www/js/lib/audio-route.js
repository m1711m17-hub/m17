// Native audio routing (speaker / earpiece). Uses the Capacitor runtime injected into the WebView (no bundler needed).
const cap = window.Capacitor;
const noop = { setSpeaker: async () => {}, reset: async () => {} };
// AudioRoute is a custom Android plugin. iOS WebRTC uses AVAudioSession/WebKit routing.
export const AudioRoute = cap?.getPlatform?.() === 'android' && cap?.registerPlugin
  ? cap.registerPlugin('AudioRoute')
  : noop;
