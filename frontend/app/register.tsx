import React, { useState, useEffect } from "react";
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
  Modal,
  FlatList,
} from "react-native";
import { Link, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronLeft, Lock, Mail, User, Globe } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../src/auth";
import { api } from "../src/api";
import { COLORS, FONT, RADIUS, SPACING } from "../src/theme";

const ROLES = [
  { key: "creator", label: "Créateur" },
  { key: "investor", label: "Investisseur" },
  { key: "user", label: "Soutien" },
];

type Country = { code: string; name_fr: string; name_en: string; flag: string; phone: string };

export default function Register() {
  const router = useRouter();
  const { register } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<string>("creator");
  const [country, setCountry] = useState<string>("CD");
  const [countries, setCountries] = useState<Country[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res: any = await api.countries();
        setCountries(res.countries || []);
      } catch {
        // fallback minimal list
        setCountries([{ code: "CD", name_fr: "RDC", name_en: "DR Congo", flag: "🇨🇩", phone: "+243" }]);
      }
    })();
  }, []);

  const selectedCountry = countries.find((c) => c.code === country) ||
    { code: "CD", name_fr: "Rép. Démocratique du Congo", flag: "🇨🇩" } as Country;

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
      await register(email.trim().toLowerCase(), password, name.trim(), role, country);
      // Send OTP automatically then route to verify screen
      try {
        await api.otpSend(email.trim().toLowerCase());
      } catch {}
      router.replace({ pathname: "/verify-otp", params: { email: email.trim().toLowerCase() } });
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
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: SPACING.xl }} keyboardShouldPersistTaps="handled">
          <TouchableOpacity onPress={() => router.back()} testID="register-back">
            <ChevronLeft color={COLORS.textPrimary} size={28} />
          </TouchableOpacity>

          <View style={{ marginTop: SPACING.lg }}>
            <Text style={styles.h1}>Bienvenue 🎉</Text>
            <Text style={styles.sub}>Crée ton compte cliclook et rejoins la communauté des innovateurs africains.</Text>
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
            <TouchableOpacity
              testID="register-country"
              style={[styles.field, { marginTop: SPACING.md }]}
              onPress={() => setPickerOpen(true)}
              activeOpacity={0.85}
            >
              <Globe color={COLORS.textTertiary} size={18} />
              <Text style={[styles.input, { paddingVertical: 14 }]}>
                {selectedCountry.flag} {selectedCountry.name_fr}
              </Text>
            </TouchableOpacity>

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

      <Modal visible={pickerOpen} animationType="slide" transparent onRequestClose={() => setPickerOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Choisis ton pays</Text>
            <FlatList
              data={countries}
              keyExtractor={(c) => c.code}
              renderItem={({ item }) => (
                <TouchableOpacity
                  testID={`country-${item.code}`}
                  style={[styles.countryRow, country === item.code && styles.countryRowActive]}
                  onPress={() => {
                    setCountry(item.code);
                    setPickerOpen(false);
                  }}
                >
                  <Text style={{ fontSize: 22 }}>{item.flag}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.countryName}>{item.name_fr}</Text>
                    <Text style={styles.countryPhone}>{item.phone}</Text>
                  </View>
                  {country === item.code && (
                    <View style={styles.countrySelected}>
                      <Text style={{ color: COLORS.textInverse, fontFamily: FONT.bold, fontSize: 10 }}>✓</Text>
                    </View>
                  )}
                </TouchableOpacity>
              )}
            />
            <TouchableOpacity style={styles.closeBtn} onPress={() => setPickerOpen(false)}>
              <Text style={{ color: COLORS.textPrimary, fontFamily: FONT.bold, fontSize: 14 }}>Fermer</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  h1: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 34, lineHeight: 38, letterSpacing: -1 },
  sub: { fontFamily: FONT.body, color: COLORS.textSecondary, fontSize: 14, marginTop: 6 },
  label: { fontFamily: FONT.semibold, color: COLORS.textSecondary, fontSize: 12, letterSpacing: 1, textTransform: "uppercase" },
  rolesRow: { flexDirection: "row", gap: 8, marginTop: SPACING.sm, flexWrap: "wrap" },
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
    minHeight: 52,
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
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: COLORS.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: SPACING.lg, maxHeight: "80%" },
  modalHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: COLORS.border, alignSelf: "center", marginBottom: SPACING.md },
  modalTitle: { fontFamily: FONT.bold, fontSize: 18, color: COLORS.textPrimary, marginBottom: SPACING.md },
  countryRow: { flexDirection: "row", alignItems: "center", gap: SPACING.md, paddingVertical: 12, paddingHorizontal: SPACING.sm, borderRadius: RADIUS.md },
  countryRowActive: { backgroundColor: COLORS.primaryMuted },
  countryName: { fontFamily: FONT.semibold, color: COLORS.textPrimary, fontSize: 15 },
  countryPhone: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 12, marginTop: 2 },
  countrySelected: { backgroundColor: COLORS.primary, width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  closeBtn: { alignSelf: "center", paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, marginTop: SPACING.md },
});
