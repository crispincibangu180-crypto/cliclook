import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Share,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronLeft, Users, Sparkles, Copy, Share2, Gift } from "lucide-react-native";
import { api } from "../src/api";
import { useI18n } from "../src/i18n";
import { COLORS, FONT, RADIUS, SPACING } from "../src/theme";

export default function Referral() {
  const router = useRouter();
  const { t } = useI18n();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const r: any = await api.myReferral();
      setData(r);
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const shareLink = async () => {
    if (!data) return;
    const message = `Rejoins-moi sur cliclook pour soutenir l'innovation africaine ! Code: ${data.invite_code}`;
    try {
      if (Platform.OS !== "web") {
        await Share.share({ message });
      } else if (typeof navigator !== "undefined" && (navigator as any).share) {
        await (navigator as any).share({ text: message });
      }
    } catch {}
  };

  const copyCode = async () => {
    if (!data) return;
    try {
      if (Platform.OS === "web" && typeof navigator !== "undefined") {
        await (navigator as any).clipboard?.writeText(data.invite_code);
      }
    } catch {}
  };

  if (loading || !data) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={COLORS.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="referral-screen">
      <LinearGradient colors={["rgba(230,168,65,0.2)", "transparent"]} style={styles.bg} />
      <View style={styles.headerRow}>
        <TouchableOpacity testID="referral-back" onPress={() => router.back()} style={styles.iconBtn}>
          <ChevronLeft color={COLORS.textPrimary} size={22} />
        </TouchableOpacity>
        <Text style={styles.h1}>Parrainage</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: SPACING.lg, paddingBottom: SPACING.xxl }}>
        <View style={styles.hero}>
          <Gift color={COLORS.primary} size={32} />
          <Text style={styles.heroTitle}>Invite, gagne double.</Text>
          <Text style={styles.heroSub}>
            Envoie un cadeau de crédits à un nouvel inscrit (moins de {data.bonus_window_days} jours) →
            tu reçois le même montant en bonus et ton filleul reçoit +50%.
          </Text>
        </View>

        <View style={styles.codeCard}>
          <Text style={styles.codeLabel}>Ton code d'invitation</Text>
          <Text style={styles.code} testID="referral-code">{data.invite_code}</Text>
          <View style={{ flexDirection: "row", gap: SPACING.sm, marginTop: SPACING.md }}>
            <TouchableOpacity testID="referral-copy" onPress={copyCode} style={styles.secBtn}>
              <Copy color={COLORS.textPrimary} size={14} />
              <Text style={styles.secText}>Copier</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="referral-share" onPress={shareLink} style={styles.primaryBtn}>
              <Share2 color={COLORS.textInverse} size={14} />
              <Text style={styles.primaryText}>Partager</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Users color={COLORS.primary} size={18} />
            <Text style={styles.statValue} testID="referral-count">{data.referred_count}</Text>
            <Text style={styles.statLabel}>Filleuls</Text>
          </View>
          <View style={styles.stat}>
            <Sparkles color={COLORS.success} size={18} />
            <Text style={styles.statValue} testID="referral-bonus-total">{data.total_bonus_earned}</Text>
            <Text style={styles.statLabel}>Crédits bonus gagnés</Text>
          </View>
        </View>

        <View style={styles.how}>
          <Text style={styles.howTitle}>Comment ça marche ?</Text>
          <Row n="1" text="Partage ton code avec un ami qui n'a pas encore cliclook." />
          <Row n="2" text="Il s'inscrit avec ton code dans les 30 jours." />
          <Row n="3" text="Tu lui envoies un cadeau de crédits via Profil → Crédits." />
          <Row n="4" text={`Ton cadeau est automatiquement DOUBLÉ : tu gagnes le même montant en bonus.`} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ n, text }: { n: string; text: string }) {
  return (
    <View style={styles.row}>
      <View style={styles.num}><Text style={styles.numText}>{n}</Text></View>
      <Text style={styles.rowText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  bg: { position: "absolute", top: 0, left: 0, right: 0, height: 320 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: SPACING.md },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  h1: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 18 },

  hero: { alignItems: "center", padding: SPACING.lg, gap: 8 },
  heroTitle: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 28, letterSpacing: -0.8, textAlign: "center" },
  heroSub: { fontFamily: FONT.body, color: COLORS.textSecondary, fontSize: 13, textAlign: "center", lineHeight: 19 },

  codeCard: { padding: SPACING.lg, marginTop: SPACING.md, borderRadius: RADIUS.lg, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: "rgba(230,168,65,0.3)", alignItems: "center" },
  codeLabel: { fontFamily: FONT.semibold, color: COLORS.textSecondary, fontSize: 11, letterSpacing: 1, textTransform: "uppercase" },
  code: { fontFamily: FONT.display, color: COLORS.primary, fontSize: 32, letterSpacing: 2, marginTop: 6 },
  secBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 44, borderRadius: RADIUS.pill, backgroundColor: COLORS.surfaceElevated, borderWidth: 1, borderColor: COLORS.border },
  secText: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 13 },
  primaryBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 44, borderRadius: RADIUS.pill, backgroundColor: COLORS.primary },
  primaryText: { fontFamily: FONT.bold, color: COLORS.textInverse, fontSize: 13 },

  statsRow: { flexDirection: "row", gap: SPACING.md, marginTop: SPACING.lg },
  stat: { flex: 1, padding: SPACING.md, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, alignItems: "center", gap: 4 },
  statValue: { fontFamily: FONT.data, color: COLORS.textPrimary, fontSize: 22 },
  statLabel: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, textAlign: "center" },

  how: { marginTop: SPACING.xl, padding: SPACING.md, borderRadius: RADIUS.lg, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  howTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 14, marginBottom: SPACING.sm },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  num: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.primaryMuted, borderWidth: 1, borderColor: COLORS.primary },
  numText: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 12 },
  rowText: { flex: 1, fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 13, lineHeight: 18 },
});
