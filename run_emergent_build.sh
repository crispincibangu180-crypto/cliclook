cd /app/frontend
export EXPO_USE_EMERGENT_BUILD=1
npm install react-native-pdf react-native-webview --legacy-peer-deps
npx expo prebuild --platform android --clean --no-interactive
echo "🚀 [SUCCESS] Pré-build exécuté et isolé depuis la page émergente ! READY."
