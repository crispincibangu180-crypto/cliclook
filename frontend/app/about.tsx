import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Linking } from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronLeft, Phone, Mail, ShieldCheck, Code, Heart } from "lucide-react-native";
import { Logo } from "../src/components/Logo";
import { api } from "../src/api";
import { COLORS, FONT, RADIUS, SPACING } from "../src/theme";

export default function About() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    (async () => {
      try { setData(await api.about()); } catch {}
    })();
  }, []);

  const call = (n: string) => Linking.openURL(`tel:${n}`).catch(() => {});

  if (!data) {
    return <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
      <ActivityIndicator color={COLORS.primary} />
    </View>;
  }

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="about-screen">
      <LinearGradient colors={["rgba(230,168,65,0.18)", "transparent"]} style={styles.bg} />
      <View style={styles.headerRow}>
        <TouchableOpacity testID="about-back" onPress={() => router.back()} style={styles.iconBtn}>
          <ChevronLeft color={COLORS.textPrimary} size={22} />
        </TouchableOpacity>
        <Text style={styles.h1}>À propos</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: SPACING.lg, paddingBottom: SPACING.xxl }}>
        <View style={styles.heroBlock}>
          <Logo size={80} />
          <Text style={styles.appName}>{data.app}</Text>
          <Text style={styles.tagline}>{data.tagline}</Text>
          <Text style={styles.version}>v{data.version}</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Code color={COLORS.primary} size={18} />
            <Text style={styles.cardTitle}>Conçu &amp; développé par</Text>
          </View>
          <Text style={styles.devName}>{data.developer.name}</Text>
          <Text style={styles.devRole}>Fondateur · Développeur · Innovateur</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Mail color={COLORS.success} size={18} />
            <Text style={styles.cardTitle}>Contact</Text>
          </View>
          <TouchableOpacity testID="about-email" style={styles.contactRow} onPress={() => Linking.openURL(`mailto:${data.developer.email}`)} activeOpacity={0.85}>
            <View style={styles.contactIcon}><Mail color={COLORS.primary} size={14} /></View>
            <Text style={styles.contactValue}>{data.developer.email}</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity testID="about-privacy" style={styles.privacyBtn} onPress={() => router.push("/privacy")} activeOpacity={0.85}>
          <ShieldCheck color={COLORS.primary} size={16} />
          <Text style={styles.privacyText}>Politique de confidentialité</Text>
        </TouchableOpacity>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <ShieldCheck color={COLORS.success} size={18} />
            <Text style={styles.cardTitle}>Sécurité &amp; conformité</Text>
          </View>
          <Text style={styles.bullet}>• PCI-DSS : aucun numéro de carte stocké en clair</Text>
          <Text style={styles.bullet}>• Fonds verrouillés tant que l'objectif n'est pas atteint</Text>
          <Text style={styles.bullet}>• Modération IA Claude Sonnet 4.5 pré-publication</Text>
          <Text style={styles.bullet}>• bcrypt + JWT 7 jours + brute-force lock</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Heart color={COLORS.error} size={18} fill={COLORS.error} />
            <Text style={styles.cardTitle}>Notre mission</Text>
          </View>
          <Text style={styles.mission}>
            Donner à chaque jeune Africain les moyens de transformer une idée en projet réel.
            Peu importe son budget, sa langue ou sa ville.
          </Text>
        </View>

        <Text style={styles.copyright}>© 2026 cliclook · Made with ❤️ in RDC</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  bg: { position: "absolute", top: 0, left: 0, right: 0, height: 320 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: SPACING.md },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  h1: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 18 },

  heroBlock: { alignItems: "center", marginBottom: SPACING.xl, gap: 6 },
  appName: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 36, letterSpacing: -1.5, marginTop: SPACING.md },
  tagline: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 13, textAlign: "center" },
  version: { fontFamily: FONT.semibold, color: COLORS.primary, fontSize: 11, letterSpacing: 1, marginTop: 4 },

  card: { padding: SPACING.md, borderRadius: RADIUS.lg, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, marginBottom: SPACING.md },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: SPACING.sm },
  cardTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 14, letterSpacing: -0.2 },
  devName: { fontFamily: FONT.display, color: COLORS.primary, fontSize: 22, letterSpacing: -0.5 },
  devRole: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 12, marginTop: 4 },

  contactRow: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: COLORS.border },
  contactIcon: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surfaceElevated },
  contactValue: { flex: 1, fontFamily: FONT.data, color: COLORS.textPrimary, fontSize: 14 },
  privacyBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: SPACING.md, paddingVertical: 14, borderRadius: RADIUS.pill, backgroundColor: COLORS.primaryMuted, borderWidth: 1, borderColor: COLORS.primary },
  privacyText: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 13 },

  bullet: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 12, lineHeight: 19, marginTop: 2 },
  mission: { fontFamily: FONT.body, color: COLORS.textSecondary, fontSize: 13, lineHeight: 19 },

  copyright: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, textAlign: "center", marginTop: SPACING.lg },
});
