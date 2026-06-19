import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronLeft, Mail } from "lucide-react-native";
import { api } from "../src/api";
import { useAuth } from "../src/auth";
import { COLORS, FONT, RADIUS, SPACING } from "../src/theme";

export default function VerifyOtp() {
  const router = useRouter();
  const { email } = useLocalSearchParams<{ email?: string }>();
  const targetEmail = (email as string) || "";
  const { refresh } = useAuth();
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(30);
  const [error, setError] = useState<string | null>(null);
  const inputs = useRef<Array<TextInput | null>>([]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown(resendCooldown - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  const update = (idx: number, value: string) => {
    const v = value.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[idx] = v;
    setDigits(next);
    if (v && idx < 5) inputs.current[idx + 1]?.focus();
  };

  const handlePaste = (raw: string) => {
    const clean = raw.replace(/\D/g, "").slice(0, 6).split("");
    const next = Array(6).fill("");
    clean.forEach((c, i) => (next[i] = c));
    setDigits(next);
    const lastIdx = Math.min(clean.length - 1, 5);
    if (lastIdx >= 0) inputs.current[lastIdx]?.focus();
  };

  const onSubmit = async () => {
    setError(null);
    const code = digits.join("");
    if (code.length !== 6) {
      setError("Saisis le code à 6 chiffres reçu.");
      return;
    }
    setLoading(true);
    try {
      await api.otpVerify(targetEmail, code);
      await refresh();
      router.replace("/(tabs)");
    } catch (e: any) {
      setError(e?.message || "Code invalide");
    } finally {
      setLoading(false);
    }
  };

  const onResend = async () => {
    if (resendCooldown > 0) return;
    try {
      await api.otpSend(targetEmail);
      setResendCooldown(30);
      Alert.alert("Code envoyé", "Un nouveau code a été envoyé.");
    } catch (e: any) {
      Alert.alert("Erreur", e?.message || "Renvoi impossible");
    }
  };

  const onSkip = () => {
    // user can verify later from settings
    router.replace("/(tabs)");
  };

  return (
    <SafeAreaView style={styles.root} testID="verify-otp-screen">
      <LinearGradient colors={[COLORS.bg, "rgba(230,168,65,0.08)", COLORS.bg]} style={StyleSheet.absoluteFill} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <View style={{ padding: SPACING.xl, flex: 1 }}>
          <TouchableOpacity onPress={() => router.back()} testID="verify-back">
            <ChevronLeft color={COLORS.textPrimary} size={28} />
          </TouchableOpacity>

          <View style={{ marginTop: SPACING.xl, alignItems: "center" }}>
            <View style={styles.iconWrap}>
              <Mail color={COLORS.primary} size={32} />
            </View>
            <Text style={styles.h1}>Vérifie ton email</Text>
            <Text style={styles.sub}>
              On vient de t&apos;envoyer un code à 6 chiffres à{"\n"}
              <Text style={{ fontFamily: FONT.bold, color: COLORS.textPrimary }}>{targetEmail}</Text>.
            </Text>
          </View>

          <View style={styles.codeRow}>
            {digits.map((d, i) => (
              <TextInput
                key={i}
                ref={(r) => {
                  inputs.current[i] = r;
                }}
                testID={`otp-digit-${i}`}
                value={d}
                onChangeText={(v) => (v.length > 1 ? handlePaste(v) : update(i, v))}
                onKeyPress={({ nativeEvent }) => {
                  if (nativeEvent.key === "Backspace" && !d && i > 0) inputs.current[i - 1]?.focus();
                }}
                keyboardType="number-pad"
                maxLength={6}
                style={styles.codeBox}
                selectionColor={COLORS.primary}
                autoFocus={i === 0}
              />
            ))}
          </View>

          {error ? <Text style={styles.error} testID="otp-error">{error}</Text> : null}

          <TouchableOpacity
            testID="otp-submit"
            style={[styles.cta, loading && { opacity: 0.7 }]}
            onPress={onSubmit}
            disabled={loading}
          >
            {loading ? <ActivityIndicator color={COLORS.textInverse} /> : <Text style={styles.ctaText}>Vérifier</Text>}
          </TouchableOpacity>

          <TouchableOpacity onPress={onResend} disabled={resendCooldown > 0} style={{ marginTop: SPACING.md, alignItems: "center" }}>
            <Text style={[styles.link, resendCooldown > 0 && { opacity: 0.5 }]}>
              {resendCooldown > 0 ? `Renvoyer dans ${resendCooldown}s` : "Renvoyer le code"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={onSkip} style={{ marginTop: SPACING.lg, alignItems: "center" }}>
            <Text style={styles.skip}>Vérifier plus tard</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  iconWrap: { width: 72, height: 72, borderRadius: 36, backgroundColor: COLORS.primaryMuted, alignItems: "center", justifyContent: "center", marginBottom: SPACING.md },
  h1: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 26 },
  sub: { fontFamily: FONT.body, color: COLORS.textSecondary, fontSize: 14, marginTop: 8, textAlign: "center", lineHeight: 20 },
  codeRow: { flexDirection: "row", justifyContent: "space-between", marginTop: SPACING.xl, gap: 6, paddingHorizontal: 4 },
  codeBox: { width: 50, height: 56, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface, color: COLORS.textPrimary, textAlign: "center", fontFamily: FONT.bold, fontSize: 22 },
  cta: { marginTop: SPACING.xl, backgroundColor: COLORS.primary, height: 52, borderRadius: RADIUS.pill, alignItems: "center", justifyContent: "center" },
  ctaText: { fontFamily: FONT.bold, color: COLORS.textInverse, fontSize: 15 },
  link: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 13 },
  skip: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 13 },
  error: { color: COLORS.error, marginTop: SPACING.md, fontFamily: FONT.medium, fontSize: 13, textAlign: "center" },
});
