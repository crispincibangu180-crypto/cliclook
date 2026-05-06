import React, { useEffect } from "react";
import { Tabs, useRouter } from "expo-router";
import { Compass, Home, PlusCircle, User, Wallet } from "lucide-react-native";
import { Platform, View, StyleSheet } from "react-native";
import { BlurView } from "expo-blur";
import { useAuth } from "../../src/auth";
import { useI18n } from "../../src/i18n";
import { COLORS, FONT, RADIUS } from "../../src/theme";

export default function TabLayout() {
  const { user, loading } = useAuth();
  const { t } = useI18n();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) return null;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: true,
        tabBarLabelStyle: { fontFamily: FONT.semibold, fontSize: 10, marginTop: 2 },
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.textTertiary,
        tabBarStyle: {
          position: "absolute",
          bottom: 16,
          left: 16,
          right: 16,
          height: 64,
          borderRadius: RADIUS.xl,
          backgroundColor: Platform.OS === "android" ? "rgba(22,25,34,0.98)" : "rgba(22,25,34,0.85)",
          borderTopWidth: 0,
          borderColor: COLORS.border,
          borderWidth: 1,
          paddingTop: 8,
          paddingBottom: 8,
          shadowColor: "#000",
          shadowOpacity: 0.4,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 8 },
          elevation: 12,
        },
        tabBarBackground:
          Platform.OS === "ios"
            ? () => <BlurView tint="dark" intensity={60} style={StyleSheet.absoluteFill} />
            : undefined,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tabs.feed"),
          tabBarIcon: ({ color, size }) => <Home color={color} size={size - 2} strokeWidth={2.2} />,
        }}
      />
      <Tabs.Screen
        name="discover"
        options={{
          title: t("tabs.discover"),
          tabBarIcon: ({ color, size }) => <Compass color={color} size={size - 2} strokeWidth={2.2} />,
        }}
      />
      <Tabs.Screen
        name="create"
        options={{
          title: t("tabs.create"),
          tabBarIcon: ({ color }) => (
            <View style={styles.createButton}>
              <PlusCircle color={COLORS.textInverse} size={28} strokeWidth={2.4} fill={COLORS.primary} />
            </View>
          ),
          tabBarLabel: () => null,
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          title: t("tabs.wallet"),
          tabBarIcon: ({ color, size }) => <Wallet color={color} size={size - 2} strokeWidth={2.2} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t("tabs.profile"),
          tabBarIcon: ({ color, size }) => <User color={color} size={size - 2} strokeWidth={2.2} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  createButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -16,
    backgroundColor: COLORS.primary,
    shadowColor: COLORS.primary,
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
});
