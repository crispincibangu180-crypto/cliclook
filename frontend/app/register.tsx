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
} from "react-native";
import { Link, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronLeft, Lock, Mail, User } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../src/auth";
import { COLORS, FONT, RADIUS, SPACING } from "../src/theme";

const ROLES = [
  { key: "creator", label: "Créateur" },
  { key: "investor", label: "Investisseur" },
  { key: "user", label: "Soutien" },
];

export default function Register() {
  const router = useRouter();
  const { register } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<string>("creator");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async () => {
    setError(null);
    if (!name || !email || !password) {
      setError("Tous les champs sont obligatoires");
      return;
    }
    if (password.length < 6) {
      setError("Le mot de passe doit faire au moins 6 caractères");
      return;
    }
    setLoading(true);
    try {
      await register(email.trim().toLowerCase(), password, name.trim(), role);
      router.replace("/(tabs)");
    } catch (e: any) {
      setError(e?.message || "Inscription impossible");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} testID="register-screen">
      <LinearGradient colors={[COLORS.bg, "rgba(230,168,65,0.07)", COLORS.bg]} style={StyleSheet.absoluteFill} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: SPACING.xl }}>
          <TouchableOpacity onPress={() => router.back()} testID="register-back">
            <ChevronLeft color={COLORS.textPrimary} size={28} />
          </TouchableOpacity>

          <View style={{ marginTop: SPACING.lg }}>
            <Text style={styles.h1}>Crée ton{"\n"}cliclook.</Text>
            <Text style={styles.sub}>Rejoins la communauté des innovateurs africains.</Text>
          </View>

          <View style={{ marginTop: SPACING.xl }}>
            <Text style={styles.label}>Je suis…</Text>
            <View style={styles.rolesRow}>
              {ROLES.map((r) => {
                const active = role === r.key;
                return (
                  <TouchableOpacity
                    key={r.key}
                    testID={`register-role-${r.key}`}
                    style={[styles.roleChip, active && styles.roleChipActive]}
                    onPress={() => setRole(r.key)}
                  >
                    <Text style={[styles.roleText, active && styles.roleTextActive]}>{r.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={[styles.field, { marginTop: SPACING.lg }]}>
              <User color={COLORS.textTertiary} size={18} />
              <TextInput
                testID="register-name"
                value={name}
                onChangeText={setName}
                placeholder="Nom complet"
                placeholderTextColor={COLORS.textTertiary}
                style={styles.input}
              />
            </View>
            <View style={[styles.field, { marginTop: SPACING.md }]}>
              <Mail color={COLORS.textTertiary} size={18} />
              <TextInput
                testID="register-email"
                value={email}
                onChangeText={setEmail}
                placeholder="email@exemple.com"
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
                testID="register-password"
                value={password}
                onChangeText={setPassword}
                placeholder="Mot de passe (min 6)"
                placeholderTextColor={COLORS.textTertiary}
                style={styles.input}
                secureTextEntry
              />
            </View>
            {error ? (
              <Text testID="register-error" style={styles.error}>
                {error}
              </Text>
            ) : null}

            <TouchableOpacity
              testID="register-submit"
              style={[styles.cta, loading && { opacity: 0.7 }]}
              onPress={onSubmit}
              disabled={loading}
            >
              {loading ? <ActivityIndicator color={COLORS.textInverse} /> : <Text style={styles.ctaText}>Créer mon compte</Text>}
            </TouchableOpacity>
          </View>

          <View style={{ flex: 1 }} />
          <View style={styles.footer}>
            <Text style={styles.footerText}>Déjà inscrit ?</Text>
            <Link href="/login" asChild>
              <TouchableOpacity testID="register-go-login">
                <Text style={styles.footerLink}>Se connecter</Text>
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
  h1: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 34, lineHeight: 38, letterSpacing: -1 },
  sub: { fontFamily: FONT.body, color: COLORS.textSecondary, fontSize: 14, marginTop: 6 },
  label: { fontFamily: FONT.semibold, color: COLORS.textSecondary, fontSize: 12, letterSpacing: 1, textTransform: "uppercase" },
  rolesRow: { flexDirection: "row", gap: 8, marginTop: SPACING.sm },
  roleChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  roleChipActive: { backgroundColor: COLORS.primaryMuted, borderColor: COLORS.primary },
  roleText: { fontFamily: FONT.semibold, color: COLORS.textSecondary, fontSize: 13 },
  roleTextActive: { color: COLORS.primary },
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
  footer: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: SPACING.xl },
  footerText: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13 },
  footerLink: { color: COLORS.primary, fontFamily: FONT.bold, fontSize: 13 },
});
