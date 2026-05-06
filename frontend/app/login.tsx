import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Alert,
} from "react-native";
import { Link, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronLeft, Lock, Mail } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { useAuth } from "../src/auth";
import { useI18n } from "../src/i18n";
import { COLORS, FONT, RADIUS, SPACING } from "../src/theme";

export default function Login() {
  const router = useRouter();
  const { login, loginWithGoogleSession } = useAuth();
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async () => {
    setError(null);
    if (!email || !password) {
      setError("Email et mot de passe requis");
      return;
    }
    setLoading(true);
    try {
      await login(email.trim().toLowerCase(), password);
      router.replace("/(tabs)");
    } catch (e: any) {
      setError(e?.message || "Connexion impossible");
    } finally {
      setLoading(false);
    }
  };

  // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
  const onGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      const redirectUrl = Linking.createURL("auth-callback");
      const authUrl = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);
      if (result.type === "success" && result.url) {
        const fragment = result.url.split("#")[1] || result.url.split("?")[1] || "";
        const params = new URLSearchParams(fragment);
        const sid = params.get("session_id");
        if (sid) {
          await loginWithGoogleSession(sid);
          router.replace("/(tabs)");
          return;
        }
      }
      setError("Connexion Google annulée");
    } catch (e: any) {
      setError(e?.message || "Connexion Google impossible");
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = () => {
    setEmail("creator@cliclook.com");
    setPassword("Creator@2026!");
  };

  return (
    <SafeAreaView style={styles.root} testID="login-screen">
      <LinearGradient
        colors={[COLORS.bg, "rgba(217,96,59,0.08)", COLORS.bg]}
        style={StyleSheet.absoluteFill}
      />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: SPACING.xl }}>
          <TouchableOpacity onPress={() => router.back()} testID="login-back">
            <ChevronLeft color={COLORS.textPrimary} size={28} />
          </TouchableOpacity>
          <View style={{ marginTop: SPACING.xl }}>
            <Text style={styles.h1}>{t("auth.welcomeBack")}</Text>
            <Text style={styles.sub}>{t("auth.welcomeBackSub")}</Text>
          </View>

          <View style={{ marginTop: SPACING.xl }}>
            <View style={styles.field}>
              <Mail color={COLORS.textTertiary} size={18} />
              <TextInput
                testID="login-email"
                value={email}
                onChangeText={setEmail}
                placeholder={t("auth.email")}
                placeholderTextColor={COLORS.textTertiary}
                style={styles.input}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <View style={[styles.field, { marginTop: SPACING.md }]}>
              <Lock color={COLORS.textTertiary} size={18} />
              <TextInput
                testID="login-password"
                value={password}
                onChangeText={setPassword}
                placeholder={t("auth.password")}
                placeholderTextColor={COLORS.textTertiary}
                style={styles.input}
                secureTextEntry
              />
            </View>
            {error ? (
              <Text testID="login-error" style={styles.error}>
                {error}
              </Text>
            ) : null}

            <TouchableOpacity
              testID="login-submit"
              style={[styles.cta, loading && { opacity: 0.7 }]}
              onPress={onSubmit}
              disabled={loading}
            >
              {loading ? <ActivityIndicator color={COLORS.textInverse} /> : <Text style={styles.ctaText}>{t("auth.login")}</Text>}
            </TouchableOpacity>

            <View style={styles.dividerRow}>
              <View style={styles.divider} />
              <Text style={styles.dividerText}>{t("auth.or")}</Text>
              <View style={styles.divider} />
            </View>

            <TouchableOpacity testID="login-google" style={styles.googleBtn} onPress={onGoogle} disabled={loading}>
              <Text style={styles.googleText}>{t("auth.google")}</Text>
            </TouchableOpacity>

            <TouchableOpacity testID="login-demo" style={styles.demoBtn} onPress={fillDemo}>
              <Text style={styles.demoText}>{t("auth.demo")}</Text>
            </TouchableOpacity>
          </View>

          <View style={{ flex: 1 }} />
          <View style={styles.footer}>
            <Text style={styles.footerText}>{t("auth.noAccount")}</Text>
            <Link href="/register" asChild>
              <TouchableOpacity testID="login-go-register">
                <Text style={styles.footerLink}>{t("auth.signup")}</Text>
              </TouchableOpacity>
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  h1: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 34, letterSpacing: -1 },
  sub: { fontFamily: FONT.body, color: COLORS.textSecondary, fontSize: 14, marginTop: 6 },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    height: 52,
  },
  input: { flex: 1, color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 },
  cta: {
    marginTop: SPACING.lg,
    backgroundColor: COLORS.primary,
    height: 52,
    borderRadius: RADIUS.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: { fontFamily: FONT.bold, color: COLORS.textInverse, fontSize: 15 },
  error: { color: COLORS.error, marginTop: SPACING.md, fontFamily: FONT.medium, fontSize: 13 },
  dividerRow: { flexDirection: "row", alignItems: "center", marginVertical: SPACING.lg, gap: SPACING.md },
  divider: { flex: 1, height: 1, backgroundColor: COLORS.border },
  dividerText: { color: COLORS.textTertiary, fontFamily: FONT.medium, fontSize: 11, letterSpacing: 1 },
  googleBtn: {
    height: 52,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  googleText: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 14 },
  demoBtn: { marginTop: SPACING.md, alignItems: "center" },
  demoText: { fontFamily: FONT.semibold, color: COLORS.primary, fontSize: 13 },
  footer: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: SPACING.xl },
  footerText: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13 },
  footerLink: { color: COLORS.primary, fontFamily: FONT.bold, fontSize: 13 },
});
