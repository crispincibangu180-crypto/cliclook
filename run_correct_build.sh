cd /app/frontend
npx expo prebuild --platform android --clean --non-interactive
echo "🚀 [VERIFICATION] Validation de la présence du dossier Android :"
ls -d /app/frontend/android
