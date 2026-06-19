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
import { useRouter } from "expo-router";
import {
  ChevronLeft,
  TrendingUp,
  DollarSign,
  Target,
  Briefcase,
  Info,
} from "lucide-react-native";
import { api } from "../src/api";
import { COLORS, FONT, RADIUS, SPACING } from "../src/theme";

export default function InvestorPortfolio() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const r: any = await api.investorPortfolio();
      setData(r);
    } catch (e: any) {
      console.warn(e?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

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

  return (
    <SafeAreaView style={styles.root} testID="investor-screen">
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} testID="investor-back">
          <ChevronLeft color={COLORS.textPrimary} size={26} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Mon portefeuille</Text>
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
        {/* Hero KPIs */}
        <View style={styles.heroRow}>
          <View style={styles.heroCard}>
            <DollarSign color={COLORS.primary} size={20} />
            <Text style={styles.heroLabel}>Total investi</Text>
            <Text style={styles.heroValue}>${(data?.total_contributed_usd || 0).toFixed(2)}</Text>
          </View>
          <View style={styles.heroCard}>
            <TrendingUp color={COLORS.success} size={20} />
            <Text style={styles.heroLabel}>ROI projeté</Text>
            <Text style={[styles.heroValue, { color: COLORS.success }]}>${(data?.total_projected_roi_usd || 0).toFixed(2)}</Text>
          </View>
        </View>
        <View style={styles.heroRow}>
          <View style={styles.heroCard}>
            <Briefcase color={COLORS.gold} size={20} />
            <Text style={styles.heroLabel}>Projets soutenus</Text>
            <Text style={styles.heroValue}>{data?.projects_supported || 0}</Text>
          </View>
          <View style={styles.heroCard}>
            <Target color={COLORS.secondary} size={20} />
            <Text style={styles.heroLabel}>Contributions</Text>
            <Text style={styles.heroValue}>{data?.donations_count || 0}</Text>
          </View>
        </View>

        {/* Premium banner */}
        {data?.premium_active === false && (
          <View style={styles.banner}>
            <Info color={COLORS.warning} size={16} />
            <Text style={styles.bannerText}>
              {data?.note || "ROI cash-out après activation premium + KYC."}
            </Text>
          </View>
        )}

        {/* Projects list */}
        <Text style={styles.sectionTitle}>Mes projets</Text>
        {!data?.portfolio?.length ? (
          <View style={styles.emptyBlock}>
            <Text style={styles.emptyTitle}>Aucun investissement encore</Text>
            <Text style={styles.emptySub}>Soutiens un projet et il apparaîtra ici avec son ROI projeté.</Text>
            <TouchableOpacity style={styles.exploreBtn} onPress={() => router.push("/(tabs)/discover")}>
              <Text style={styles.exploreBtnText}>Découvrir des projets</Text>
            </TouchableOpacity>
          </View>
        ) : (
          data.portfolio.map((p: any) => (
            <TouchableOpacity
              key={p.project_id}
              style={styles.projCard}
              activeOpacity={0.9}
              onPress={() => router.push(`/project/${p.project_id}`)}
            >
              {p.project_cover ? (
                <Image source={{ uri: p.project_cover }} style={styles.projCover} />
              ) : (
                <View style={[styles.projCover, { backgroundColor: COLORS.surfaceElevated }]} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.projTitle} numberOfLines={2}>{p.project_title}</Text>
                <View style={{ flexDirection: "row", gap: 14, marginTop: 6 }}>
                  <View>
                    <Text style={styles.kpiLabel}>Investi</Text>
                    <Text style={styles.kpiValue}>${p.my_contribution.toFixed(2)}</Text>
                  </View>
                  <View>
                    <Text style={styles.kpiLabel}>Part</Text>
                    <Text style={styles.kpiValue}>{p.my_share_pct.toFixed(1)}%</Text>
                  </View>
                  <View>
                    <Text style={styles.kpiLabel}>ROI projeté</Text>
                    <Text style={[styles.kpiValue, { color: COLORS.success }]}>${p.projected_roi_usd.toFixed(2)}</Text>
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: SPACING.lg, borderBottomWidth: 1, borderColor: COLORS.border },
  headerTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 17 },

  heroRow: { flexDirection: "row", gap: SPACING.md, marginBottom: SPACING.md },
  heroCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  heroLabel: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, textTransform: "uppercase", letterSpacing: 1, marginTop: 8 },
  heroValue: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 22, marginTop: 4 },

  banner: { flexDirection: "row", alignItems: "center", gap: 8, padding: SPACING.md, borderRadius: RADIUS.md, backgroundColor: "#FBE9C7", borderWidth: 1, borderColor: "#F1C97A", marginTop: SPACING.sm },
  bannerText: { color: "#7A4A0A", fontFamily: FONT.medium, fontSize: 12, flex: 1 },

  sectionTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 15, marginTop: SPACING.lg, marginBottom: SPACING.sm },
  emptyBlock: { padding: SPACING.xl, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, alignItems: "center" },
  emptyTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 15 },
  emptySub: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 13, marginTop: 4, textAlign: "center" },
  exploreBtn: { marginTop: SPACING.md, backgroundColor: COLORS.primary, paddingHorizontal: SPACING.lg, paddingVertical: 10, borderRadius: RADIUS.pill },
  exploreBtnText: { fontFamily: FONT.bold, color: COLORS.textInverse, fontSize: 13 },

  projCard: { flexDirection: "row", gap: SPACING.md, padding: SPACING.sm, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, marginBottom: 8 },
  projCover: { width: 80, height: 80, borderRadius: RADIUS.md, backgroundColor: COLORS.surfaceElevated },
  projTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 14 },
  kpiLabel: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 10, textTransform: "uppercase", letterSpacing: 1 },
  kpiValue: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 13, marginTop: 2 },
});
