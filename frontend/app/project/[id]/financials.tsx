import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, Wallet, Target, Users } from "lucide-react-native";
import { api } from "../../../src/api";
import { COLORS, FONT, RADIUS, SPACING } from "../../../src/theme";

const SPLIT_LABELS: Record<string, string> = {
  creator_share: "Créateurs",
  platform_share: "cliclook",
  telecom_share: "Telecom",
  government_share: "Gouvernement",
  maintenance_share: "Maintenance",
  developer_share: "Développeurs",
  community_pool_share: "Communauté",
  investor_pool_share: "Investisseurs",
  ambassador_share: "Ambassadeurs",
  ai_moderation_share: "IA / Modération",
  reserve_share: "Réserve",
};

const SPLIT_PCT_KEY: Record<string, string> = {
  creator_share: "creator",
  platform_share: "platform",
  telecom_share: "telecom",
  government_share: "government",
  maintenance_share: "maintenance",
  developer_share: "developer",
  community_pool_share: "community_pool",
  investor_pool_share: "investor_pool",
  ambassador_share: "ambassador",
  ai_moderation_share: "ai_moderation",
  reserve_share: "reserve",
};

export default function ProjectFinancials() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const projectId = (id as string) || "";
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      const r: any = await api.projectFinancials(projectId);
      setData(r);
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Accès refusé");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()}>
            <ChevronLeft color={COLORS.textPrimary} size={26} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Finances projet</Text>
          <View style={{ width: 26 }} />
        </View>
        <View style={styles.center}>
          <Text style={styles.errorTitle}>Accès réservé</Text>
          <Text style={styles.errorSub}>{error}</Text>
        </View>
      </SafeAreaView>
    );
  }

  const summary = data?.summary || {};
  const totalUsd = summary.total_usd || 0;

  return (
    <SafeAreaView style={styles.root} testID="financials-screen">
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} testID="financials-back">
          <ChevronLeft color={COLORS.textPrimary} size={26} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>Finances</Text>
        <View style={{ width: 26 }} />
      </View>
      <ScrollView
        contentContainerStyle={{ padding: SPACING.lg, paddingBottom: 60 }}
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
        <Text style={styles.projTitle}>{data?.title}</Text>

        <View style={styles.heroRow}>
          <View style={styles.heroCard}>
            <Wallet color={COLORS.primary} size={20} />
            <Text style={styles.heroLabel}>Revenus totaux</Text>
            <Text style={styles.heroValue}>${totalUsd.toFixed(2)}</Text>
            <Text style={styles.heroSub}>{summary.count || 0} dons</Text>
          </View>
          <View style={styles.heroCard}>
            <Target color={COLORS.success} size={20} />
            <Text style={styles.heroLabel}>Objectif</Text>
            <Text style={styles.heroValue}>${(data?.objective_amount || 0).toFixed(0)}</Text>
            <Text style={styles.heroSub}>{(data?.progress_pct || 0).toFixed(1)}%</Text>
          </View>
        </View>

        {/* Ta part créateur (35%) en gros */}
        <View style={styles.creatorBox}>
          <Text style={styles.creatorLabel}>TA PART CRÉATEUR (35%)</Text>
          <Text style={styles.creatorValue}>${(summary.creator_share || 0).toFixed(2)}</Text>
          <Text style={styles.creatorSub}>versée automatiquement (filtre KYC + activation premium)</Text>
        </View>

        <Text style={styles.sectionTitle}>Répartition des revenus</Text>
        <View style={styles.splitCard}>
          {Object.keys(SPLIT_LABELS).map((key) => {
            const v = summary[key] || 0;
            const pctKey = SPLIT_PCT_KEY[key];
            const pct = (data?.splits_pct?.[pctKey] || 0) * 100;
            return (
              <View key={key} style={styles.splitRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.splitLabel}>{SPLIT_LABELS[key]}</Text>
                  <View style={styles.bar}>
                    <View style={[styles.barFill, { width: `${Math.min(pct * 2.5, 100)}%` }]} />
                  </View>
                </View>
                <View style={{ alignItems: "flex-end", marginLeft: 12 }}>
                  <Text style={styles.splitValue}>${Number(v).toFixed(2)}</Text>
                  <Text style={styles.splitPct}>{pct.toFixed(0)}%</Text>
                </View>
              </View>
            );
          })}
        </View>

        {/* Top backers */}
        {!!data?.top_backers?.length && (
          <>
            <Text style={styles.sectionTitle}>
              <Users color={COLORS.textPrimary} size={14} /> Top supporters
            </Text>
            <View style={styles.splitCard}>
              {data.top_backers.map((b: any) => (
                <View key={b.user_id} style={styles.backerRow}>
                  {b.picture ? (
                    <Image source={{ uri: b.picture }} style={styles.avatar} />
                  ) : (
                    <View style={[styles.avatar, styles.avatarFallback]}>
                      <Text style={styles.avatarLetter}>{(b.name || "?").charAt(0).toUpperCase()}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.backerName}>{b.name}</Text>
                    <Text style={styles.backerSub}>{b.country} · {b.donations_count} don(s)</Text>
                  </View>
                  <Text style={styles.backerAmt}>${b.total_usd.toFixed(2)}</Text>
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: SPACING.xl },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: SPACING.lg, borderBottomWidth: 1, borderColor: COLORS.border },
  headerTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 17 },
  errorTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 18 },
  errorSub: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 13, marginTop: 8, textAlign: "center" },
  projTitle: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 22, marginBottom: SPACING.md },

  heroRow: { flexDirection: "row", gap: SPACING.md },
  heroCard: { flex: 1, backgroundColor: COLORS.surface, padding: SPACING.md, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.border },
  heroLabel: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, textTransform: "uppercase", letterSpacing: 1, marginTop: 8 },
  heroValue: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 22, marginTop: 4 },
  heroSub: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },

  creatorBox: { marginTop: SPACING.md, padding: SPACING.lg, borderRadius: RADIUS.lg, backgroundColor: COLORS.primaryMuted, borderWidth: 1, borderColor: COLORS.primary },
  creatorLabel: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 11, letterSpacing: 1.5 },
  creatorValue: { fontFamily: FONT.display, color: COLORS.primary, fontSize: 36, marginTop: 6 },
  creatorSub: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 11, marginTop: 6 },

  sectionTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 15, marginTop: SPACING.lg, marginBottom: SPACING.sm },
  splitCard: { backgroundColor: COLORS.surface, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.md },
  splitRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8 },
  splitLabel: { fontFamily: FONT.semibold, color: COLORS.textPrimary, fontSize: 13, marginBottom: 4 },
  splitValue: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 13 },
  splitPct: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, marginTop: 2 },
  bar: { height: 6, backgroundColor: COLORS.surfaceElevated, borderRadius: 3, overflow: "hidden" },
  barFill: { height: 6, backgroundColor: COLORS.primary, borderRadius: 3 },

  backerRow: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, paddingVertical: 8 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.surfaceElevated },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  avatarLetter: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 14 },
  backerName: { fontFamily: FONT.semibold, color: COLORS.textPrimary, fontSize: 13 },
  backerSub: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, marginTop: 2 },
  backerAmt: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 14 },
});
