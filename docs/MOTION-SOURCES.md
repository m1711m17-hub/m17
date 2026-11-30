# NEXORA motion sources

This change adds a small, app-native interaction layer for NEXORA.

## Included
- TweenJS (www/js/lib/tweenjs.min.js): CreateJS TweenJS browser build, used for the spring-like press scale. The app advances TweenJS only while a short interaction is active.
- UI Moments: reference gallery for interaction patterns. NEXORA implements lightweight native equivalents for Ripple Pad, Jelly/elastic press, Like Burst, and Paper Plane Send. The full UI Moments gallery is not bundled into the production app because it is a standalone demo gallery rather than a drop-in runtime dependency.

## Source projects
- https://github.com/CreateJS/TweenJS
- https://github.com/guanmo-ai/ui-moments
- Gallery: https://guanmo-ai.github.io/ui-moments/

## Integration
- www/index.html loads the TweenJS browser build and motion stylesheet.
- www/js/lib/nexora-motion.js installs delegated pointer/click feedback once.
- www/css/nexora-motion.css contains visual feedback only.
- Set data-motion="off" or class no-motion on a control to opt it out.
- Honors the device's prefers-reduced-motion setting.

No page routing, app colors, button labels, or button actions are changed.
