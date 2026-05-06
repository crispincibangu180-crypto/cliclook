/**
 * cliclook — Expo Push Notifications setup
 *
 * Works in 3 modes:
 *  - Expo Go demo: gets an ExponentPushToken — backend relays via exp.host.
 *  - EAS Build (preview): same flow + handles foreground display.
 *  - Production (App Store / Play Store): requires Apple APNs key + FCM
 *    Service Account JSON configured in EAS, then automatic.
 *
 * Backend stores the token via POST /api/notifications/push-token, then any
 * server-side `push_notification(...)` call relays to exp.host best-effort.
 */
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { api } from "./api";

// Show notifications even when the app is in the foreground (iOS + Android)
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function ensureAndroidChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync("default", {
    name: "cliclook",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#E6A841",
  });
}

export async function registerPush(): Promise<string | null> {
  try {
    if (!Device.isDevice && Platform.OS !== "web") {
      // Skipping: emulator / web preview
      return null;
    }
    await ensureAndroidChannel();
    const settings = await Notifications.getPermissionsAsync();
    let status = settings.status;
    if (status !== "granted") {
      const req = await Notifications.requestPermissionsAsync();
      status = req.status;
    }
    if (status !== "granted") return null;

    // projectId comes from app.json -> expo.extra.eas.projectId once linked.
    const projectId =
      (Constants.expoConfig as any)?.extra?.eas?.projectId ||
      (Constants as any)?.easConfig?.projectId;

    const tokenData = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();

    const token = tokenData?.data;
    if (token) {
      try {
        await api.registerPushToken(token);
      } catch {
        // if user not logged in yet, we'll retry on next mount
      }
      return token;
    }
    return null;
  } catch (e) {
    return null;
  }
}
