cd /app/frontend
git config --global user.email "dev@clicklook.com" && git config --global user.name "ClickLook Dev"
git add .
git commit -m "chore: temp stash for prebuild" --no-verify
npx expo prebuild --platform android --clean
echo "🚀 [VERIFICATION] Validation finale du dossier Android :"
ls -d /app/frontend/android
