import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  LogOut,
  Sparkles,
  Users,
  TrendingUp,
  Award,
  Bookmark,
  ChevronRight,
  Coins,
  Globe,
  Gift,
} from "lucide-react-native";
import { api } from "../../src/api";
import { useAuth } from "../../src/auth";
import { useI18n, LANGUAGES } from "../../src/i18n";
import { COLORS, FONT, RADIUS, SPACING } from "../../src/theme";
import { TierPill, FundingProgress } from "../../src/components/Badges";

export default function Profile() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { t, lang } = useI18n();
  const langInfo = LANGUAGES.find((l) => l.key === lang);
  const [projects, setProjects] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [insight, setInsight] = useState<string | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const p: any = await api.userProjects(user.id);
      setProjects(p || []);
    } catch {}
    setLoading(false);
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const askInsights = async () => {
    setInsightLoading(true);
    try {
      const r: any = await api.aiInsights();
      setInsight(r.answer);
    } catch (e: any) {
      setInsight("Coach IA temporairement indisponible.");
    } finally {
      setInsightLoading(false);
    }
  };

  const onLogout = () =>
    Alert.alert("Se déconnecter ?", "Tu pourras te reconnecter à tout moment.", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Déconnexion",
        style: "destructive",
        onPress: async () => {
          await logout();
          router.replace("/login");
        },
      },
    ]);

  if (!user || loading) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={COLORS.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="profile-screen">
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }}>
        {/* Header card */}
        <LinearGradient colors={["rgba(230,168,65,0.18)", "transparent"]} style={styles.headerBg} />

        <View style={styles.header}>
          <View style={styles.avatarBig}>
            {user.picture ? (
              <Image source={{ uri: user.picture }} style={StyleSheet.absoluteFill} />
            ) : (
              <Text style={styles.avatarBigText}>{user.name.slice(0, 1).toUpperCase()}</Text>
            )}
          </View>
          <Text style={styles.name}>{user.name}</Text>
          <Text style={styles.role}>{user.role.toUpperCase()} · {user.email}</Text>

          <View style={styles.statsRow}>
            <Stat icon={<Users color={COLORS.textPrimary} size={16} />} value={user.subscriber_count} label={t("profile.subscribers")} />
            <Stat icon={<TrendingUp color={COLORS.primary} size={16} />} value={Math.round(user.total_support_score)} label={t("profile.totalSS")} />
            <Stat icon={<Award color={COLORS.gold} size={16} />} value={projects.length} label={t("profile.projects")} />
          </View>
        </View>

        {/* Quick links: Credits + Language + Referral */}
        <View style={styles.linksRow}>
          <TouchableOpacity testID="profile-credits" style={styles.linkCard} onPress={() => router.push("/credits")} activeOpacity={0.85}>
            <View style={[styles.linkIcon, { backgroundColor: COLORS.primaryMuted }]}>
              <Coins color={COLORS.primary} size={18} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.linkTitle}>{t("credits.title")}</Text>
              <Text style={styles.linkSub}>{(user.credit_balance ?? 0).toLocaleString()}</Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity testID="profile-referral" style={styles.linkCard} onPress={() => router.push("/referral")} activeOpacity={0.85}>
            <View style={[styles.linkIcon, { backgroundColor: "rgba(217,96,59,0.15)" }]}>
              <Gift color={COLORS.secondary} size={18} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.linkTitle}>Parrainage</Text>
              <Text style={styles.linkSub}>×2 sur cadeaux</Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity testID="profile-language" style={styles.linkCard} onPress={() => router.push("/language")} activeOpacity={0.85}>
            <View style={[styles.linkIcon, { backgroundColor: "rgba(34,197,94,0.15)" }]}>
              <Globe color={COLORS.success} size={18} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.linkTitle}>{t("profile.language")}</Text>
              <Text style={styles.linkSub}>{langInfo?.flag} {langInfo?.label}</Text>
            </View>
          </TouchableOpacity>
        </View>

        <TouchableOpacity testID="profile-about" style={styles.aboutLink} onPress={() => router.push("/about")} activeOpacity={0.85}>
          <Text style={styles.aboutLinkText}>À propos · cliclook v1.3</Text>
        </TouchableOpacity>

        {/* AI insights */}
        <View style={styles.actionsRow}>
          <TouchableOpacity testID="profile-ask-coach" style={styles.bigBtn} onPress={askInsights} activeOpacity={0.85}>
            <Sparkles color={COLORS.primary} size={16} />
            <Text style={styles.bigBtnText}>{t("profile.coach")}</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="profile-logout" style={styles.bigBtn} onPress={onLogout} activeOpacity={0.85}>
            <LogOut color={COLORS.error} size={16} />
            <Text style={styles.bigBtnText}>{t("profile.logout")}</Text>
          </TouchableOpacity>
        </View>

        {insightLoading ? (
          <View style={styles.aiCard}>
            <ActivityIndicator color={COLORS.primary} />
            <Text style={styles.aiLabel}>{t("profile.coachThinking")}</Text>
          </View>
        ) : insight ? (
          <View style={styles.aiCard} testID="profile-ai-insight">
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
              <Sparkles color={COLORS.primary} size={14} />
              <Text style={styles.aiTitle}>{t("profile.coachInsight")}</Text>
            </View>
            <Text style={styles.aiText}>{insight}</Text>
          </View>
        ) : null}

        {/* My projects */}
        <Text style={styles.section}>{t("profile.myProjects")}</Text>
        {projects.length === 0 ? (
          <View style={styles.empty}>
            <Bookmark color={COLORS.textSecondary} size={22} />
            <Text style={styles.emptyText}>{t("profile.noProjects")}</Text>
            <TouchableOpacity testID="profile-create-first" style={styles.emptyBtn} onPress={() => router.push("/(tabs)/create")}>
              <Text style={styles.emptyBtnText}>{t("profile.firstProject")}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          projects.map((p) => (
            <TouchableOpacity
              key={p.id}
              testID={`profile-project-${p.id}`}
              style={styles.row}
              onPress={() => router.push(`/project/${p.id}`)}
              activeOpacity={0.85}
            >
              <Image source={{ uri: p.cover_image }} style={styles.rowImg} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <Text style={styles.rowDomain}>{p.domain}</Text>
                  {p.tier_unlocked ? <TierPill tier={p.tier_unlocked} /> : null}
                </View>
                <Text style={styles.rowTitle} numberOfLines={2}>{p.title}</Text>
                <FundingProgress raised={p.raised_amount} objective={p.objective_amount} locked={p.locked} style={{ marginTop: 6 }} />
              </View>
              <ChevronRight color={COLORS.textTertiary} size={18} />
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ icon, value, label }: { icon: React.ReactNode; value: number; label: string }) {
  return (
    <View style={styles.statBox}>
      {icon}
      <Text style={styles.statVal}>{value}</Text>
      <Text style={styles.statLab}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  headerBg: { position: "absolute", top: 0, left: 0, right: 0, height: 280 },
  header: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.lg, alignItems: "center" },
  avatarBig: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: COLORS.surface,
    borderWidth: 3,
    borderColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarBigText: { fontFamily: FONT.display, color: COLORS.primary, fontSize: 36 },
  name: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 24, marginTop: SPACING.md, letterSpacing: -0.5 },
  role: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 11, marginTop: 2, letterSpacing: 1 },

  statsRow: { flexDirection: "row", gap: SPACING.md, marginTop: SPACING.lg, alignSelf: "stretch" },
  statBox: { flex: 1, alignItems: "center", padding: SPACING.md, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  statVal: { fontFamily: FONT.data, color: COLORS.textPrimary, fontSize: 20, marginTop: 6 },
  statLab: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, marginTop: 2 },

  actionsRow: { flexDirection: "row", gap: SPACING.md, paddingHorizontal: SPACING.lg, marginTop: SPACING.lg },
  linksRow: { flexDirection: "row", gap: SPACING.md, paddingHorizontal: SPACING.lg, marginTop: SPACING.lg },
  linkCard: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: SPACING.md, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  linkIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  linkTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 13 },
  linkSub: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, marginTop: 2 },
  aboutLink: { alignItems: "center", paddingVertical: SPACING.md, marginHorizontal: SPACING.lg, marginTop: SPACING.md, borderRadius: RADIUS.pill, backgroundColor: "rgba(255,255,255,0.04)" },
  aboutLinkText: { fontFamily: FONT.semibold, color: COLORS.textTertiary, fontSize: 12 },
  bigBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 14, borderRadius: RADIUS.pill, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  bigBtnText: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 13 },

  aiCard: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.primaryMuted,
    borderWidth: 1,
    borderColor: "rgba(230,168,65,0.3)",
  },
  aiLabel: { fontFamily: FONT.semibold, color: COLORS.primary, marginTop: 6 },
  aiTitle: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 12, letterSpacing: 0.5, textTransform: "uppercase" },
  aiText: { fontFamily: FONT.medium, color: COLORS.textPrimary, fontSize: 14, lineHeight: 20 },

  section: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 16, marginTop: SPACING.xl, paddingHorizontal: SPACING.lg, marginBottom: SPACING.sm },

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowImg: { width: 64, height: 64, borderRadius: RADIUS.sm, backgroundColor: COLORS.surfaceElevated },
  rowDomain: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 10, letterSpacing: 1, textTransform: "uppercase" },
  rowTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 14, lineHeight: 17 },

  empty: { marginHorizontal: SPACING.lg, alignItems: "center", padding: SPACING.xl, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, gap: 10 },
  emptyText: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 13 },
  emptyBtn: { marginTop: 6, paddingHorizontal: SPACING.lg, paddingVertical: 10, borderRadius: RADIUS.pill, backgroundColor: COLORS.primary },
  emptyBtnText: { fontFamily: FONT.bold, color: COLORS.textInverse, fontSize: 13 },
});
