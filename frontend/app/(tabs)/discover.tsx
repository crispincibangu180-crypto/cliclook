import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  TextInput,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Search, Sparkles, Flame } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../src/api";
import { COLORS, FONT, RADIUS, SPACING } from "../../src/theme";
import { TierPill, FundingProgress } from "../../src/components/Badges";
import { Top3Carousel } from "../../src/components/Top3Carousel";
import { useI18n } from "../../src/i18n";

export default function Discover() {
  const router = useRouter();
  const { t } = useI18n();
  const [data, setData] = useState<any>({ trending: [], by_domain: {} });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [q, setQ] = useState("");
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      const d: any = await api.discover();
      setData(d || { trending: [], by_domain: {} });
    } catch {}
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const askAI = async () => {
    setAiLoading(true);
    try {
      const r: any = await api.aiRecommend({ user_text: q || undefined });
      setAiAnswer(r.answer);
    } catch (e: any) {
      setAiAnswer("L’assistant IA est temporairement indisponible.");
    } finally {
      setAiLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={COLORS.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="discover-screen">
      <ScrollView
        contentContainerStyle={{ paddingBottom: 140 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={COLORS.primary}
          />
        }
      >
        <View style={styles.header}>
          <Text style={styles.h1}>{t("discover.title")}</Text>
          <Text style={styles.sub}>{t("discover.sub")}</Text>
        </View>

        <View style={styles.searchWrap}>
          <Search color={COLORS.textTertiary} size={18} />
          <TextInput
            testID="discover-search"
            value={q}
            onChangeText={setQ}
            placeholder={t("discover.search")}
            placeholderTextColor={COLORS.textTertiary}
            style={styles.searchInput}
            onSubmitEditing={askAI}
            returnKeyType="search"
          />
          <TouchableOpacity testID="discover-ai-button" onPress={askAI} style={styles.aiBtn}>
            <Sparkles color={COLORS.textInverse} size={16} strokeWidth={2.6} />
          </TouchableOpacity>
        </View>

        {aiLoading ? (
          <View style={styles.aiCard}>
            <ActivityIndicator color={COLORS.primary} />
            <Text style={styles.aiLabel}>{t("discover.thinking")}</Text>
          </View>
        ) : aiAnswer ? (
          <View style={styles.aiCard} testID="discover-ai-answer">
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
              <Sparkles color={COLORS.primary} size={14} />
              <Text style={styles.aiTitle}>{t("discover.aiTitle")}</Text>
            </View>
            <Text style={styles.aiText}>{aiAnswer}</Text>
          </View>
        ) : null}

        {/* Top 3 of the month */}
        <Top3Carousel onOpen={(id) => router.push(`/project/${id}`)} />

        {/* Trending */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Flame color={COLORS.primary} size={18} fill={COLORS.primary} />
            <Text style={styles.sectionTitle}>{t("discover.trends")}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: SPACING.lg }}>
            {(data.trending || []).map((p: any) => (
              <TouchableOpacity
                key={p.id}
                testID={`trending-${p.id}`}
                style={styles.trendCard}
                onPress={() => router.push(`/project/${p.id}`)}
                activeOpacity={0.85}
              >
                <Image source={{ uri: p.cover_image }} style={StyleSheet.absoluteFill} />
                <LinearGradient
                  colors={["transparent", "rgba(0,0,0,0.95)"]}
                  style={StyleSheet.absoluteFill}
                />
                <View style={styles.trendInner}>
                  {p.tier_unlocked ? <TierPill tier={p.tier_unlocked} /> : null}
                  <Text style={styles.trendTitle} numberOfLines={2}>{p.title}</Text>
                  <View style={styles.trendMeta}>
                    <Text style={styles.trendScore}>{Math.round(p.support_score)} pts</Text>
                    <Text style={styles.trendDomain}>{p.domain}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* By domain */}
        {Object.keys(data.by_domain || {}).map((dom) => {
          const list: any[] = data.by_domain[dom] || [];
          if (list.length === 0) return null;
          return (
            <View key={dom} style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{dom}</Text>
                <Text style={styles.sectionCount}>{list.length}</Text>
              </View>
              <View style={{ paddingHorizontal: SPACING.lg, gap: 12 }}>
                {list.map((p) => (
                  <TouchableOpacity
                    key={p.id}
                    testID={`domain-${dom}-${p.id}`}
                    style={styles.row}
                    onPress={() => router.push(`/project/${p.id}`)}
                    activeOpacity={0.85}
                  >
                    <Image source={{ uri: p.cover_image }} style={styles.rowImg} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle} numberOfLines={2}>{p.title}</Text>
                      <Text style={styles.rowCreator}>par {p.creator_name}</Text>
                      <FundingProgress
                        raised={p.raised_amount}
                        objective={p.objective_amount}
                        locked={p.locked}
                        isOwner={p.is_owner}
                        progressPct={p.progress_pct}
                        style={{ marginTop: 6 }}
                      />
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  header: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.md, paddingBottom: SPACING.sm },
  h1: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 32, letterSpacing: -1 },
  sub: { fontFamily: FONT.body, color: COLORS.textSecondary, fontSize: 13, marginTop: 4 },

  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginHorizontal: SPACING.lg,
    paddingHorizontal: SPACING.md,
    height: 50,
    borderRadius: RADIUS.pill,
    marginTop: SPACING.md,
  },
  searchInput: { flex: 1, color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 14 },
  aiBtn: {
    width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.primary,
  },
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

  section: { marginTop: SPACING.xl },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
  },
  sectionTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 18, letterSpacing: -0.4 },
  sectionCount: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 12, marginLeft: 6 },

  trendCard: {
    width: 220,
    height: 280,
    borderRadius: RADIUS.lg,
    overflow: "hidden",
    backgroundColor: COLORS.surface,
  },
  trendInner: { flex: 1, justifyContent: "flex-end", padding: SPACING.md, gap: 6 },
  trendTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 16, lineHeight: 19 },
  trendMeta: { flexDirection: "row", justifyContent: "space-between" },
  trendScore: { fontFamily: FONT.data, color: COLORS.primary, fontSize: 12 },
  trendDomain: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 11 },

  row: {
    flexDirection: "row",
    gap: SPACING.md,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowImg: { width: 86, height: 86, borderRadius: RADIUS.sm, backgroundColor: COLORS.surfaceElevated },
  rowTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 14, lineHeight: 17 },
  rowCreator: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, marginTop: 2 },
});
