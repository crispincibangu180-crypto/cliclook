import React, { useEffect } from "react";
import { View, Text, StyleSheet, Image, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useAuth } from "../src/auth";
import { COLORS, FONT, SPACING } from "../src/theme";

export default function Splash() {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    const t = setTimeout(() => {
      if (user) router.replace("/(tabs)");
      else router.replace("/onboarding");
    }, 800);
    return () => clearTimeout(t);
  }, [loading, user, router]);

  return (
    <View style={styles.root} testID="splash-screen">
      <LinearGradient colors={[COLORS.bg, "#1a1410", COLORS.bg]} style={StyleSheet.absoluteFill} />
      <View style={styles.center}>
        <View style={styles.logoWrap}>
          <Text style={styles.logoMark}>cl</Text>
        </View>
        <Text style={styles.brand}>cliclook</Text>
        <Text style={styles.tag}>Valoriser l’innovation africaine</Text>
        <ActivityIndicator color={COLORS.primary} style={{ marginTop: SPACING.lg }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  logoWrap: {
    width: 88,
    height: 88,
    borderRadius: 24,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: SPACING.lg,
    shadowColor: COLORS.primary,
    shadowOpacity: 0.4,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 0 },
  },
  logoMark: { fontFamily: FONT.display, color: COLORS.textInverse, fontSize: 42, letterSpacing: -2 },
  brand: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 38, letterSpacing: -1.5 },
  tag: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 14, marginTop: 6 },
});
