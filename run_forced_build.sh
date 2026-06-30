cd /app/frontend
export CI=1
npx expo prebuild --platform android --clean --yes
echo "🚀 [VERIFICATION] Validation du dossier Android :"
ls -d /app/frontend/android
