import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  ChevronLeft,
  Users,
  FolderHeart,
  TrendingUp,
  Wallet,
  CheckCircle2,
  Globe,
  Clock,
} from "lucide-react-native";
import { api } from "../src/api";
import { useAuth } from "../src/auth";
import { COLORS, FONT, RADIUS, SPACING } from "../src/theme";

const SPLIT_LABELS: Record<string, string> = {
  creator: "Créateurs",
  platform: "cliclook",
  telecom: "Telecom",
  government: "Gouvernement",
  maintenance: "Maintenance",
  developer: "Développeurs",
  community_pool: "Communauté",
  investor_pool: "Investisseurs",
  ambassador: "Ambassadeurs",
  ai_moderation: "IA / Modération",
  reserve: "Réserve",
};

export default function AdminDashboard() {
  const router = useRouter();
  const { user } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try {
      const s = await api.adminStats();
      setStats(s);
    } catch (e: any) {
      console.warn(e?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (user && user.role !== "admin") {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()}>
            <ChevronLeft color={COLORS.textPrimary} size={26} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Tableau de bord</Text>
          <View style={{ width: 26 }} />
        </View>
        <View style={styles.center}>
          <Text style={styles.deniedTitle}>Accès réservé</Text>
          <Text style={styles.deniedSub}>Cette page est réservée aux comptes administrateurs.</Text>
        </View>
      </SafeAreaView>
    );
  }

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
    <SafeAreaView style={styles.root} testID="admin-screen">
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} testID="admin-back">
          <ChevronLeft color={COLORS.textPrimary} size={26} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Tableau de bord dev</Text>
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
        {stats?.premium_active === false && (
          <View style={styles.banner}>
            <Clock color={COLORS.warning} size={16} />
            <Text style={styles.bannerText}>
              Période de pré-lancement — premium activé le {new Date(stats.app_launch_date).toLocaleDateString("fr")}.
            </Text>
          </View>
        )}

        <View style={styles.cardsRow}>
          <StatCard
            icon={<Users color={COLORS.primary} size={22} />}
            label="Utilisateurs"
            value={stats?.users?.total ?? 0}
            sub={`${stats?.users?.verified ?? 0} vérifiés`}
          />
          <StatCard
            icon={<FolderHeart color={COLORS.success} size={22} />}
            label="Projets"
            value={stats?.projects?.total ?? 0}
          />
        </View>
        <View style={styles.cardsRow}>
          <StatCard
            icon={<Wallet color="#E6A841" size={22} />}
            label="Dons reçus"
            value={`$${(stats?.donations?.total_usd || 0).toFixed(2)}`}
            sub={`${stats?.donations?.count ?? 0} transactions`}
          />
          <StatCard
            icon={<TrendingUp color={COLORS.primary} size={22} />}
            label="CP en circulation"
            value={(stats?.credits?.total_circulating || 0).toLocaleString()}
            sub={`1 USD = ${stats?.credits?.rate_per_usd} CP`}
          />
        </View>

        {/* Revenue split 11-parts */}
        <Text style={styles.sectionTitle}>Répartition revenus (11 parts)</Text>
        <View style={styles.splitCard}>
          {Object.entries(stats?.current_split_projection || {}).map(([k, v]) => {
            const pct = (stats?.revenue_split_11?.[k] ?? 0) * 100;
            return (
              <View key={k} style={styles.splitRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.splitLabel}>{SPLIT_LABELS[k] || k}</Text>
                  <View style={styles.bar}>
                    <View style={[styles.barFill, { width: `${Math.min(pct, 100)}%` }]} />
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

        {/* Countries breakdown */}
        {!!stats?.by_country?.length && (
          <>
            <Text style={styles.sectionTitle}>Utilisateurs par pays</Text>
            <View style={styles.splitCard}>
              {stats.by_country.map((c: any) => (
                <View key={c.country} style={styles.countryRow}>
                  <Globe color={COLORS.textTertiary} size={14} />
                  <Text style={styles.countryLabel}>{c.country}</Text>
                  <Text style={styles.countryCount}>{c.count}</Text>
                </View>
              ))}
            </View>
          </>
        )}

        {/* Recent donations */}
        {!!stats?.recent_donations?.length && (
          <>
            <Text style={styles.sectionTitle}>Dons récents</Text>
            <View style={styles.splitCard}>
              {stats.recent_donations.slice(0, 8).map((d: any) => (
                <View key={d.id} style={styles.donationRow}>
                  <CheckCircle2 color={COLORS.success} size={14} />
                  <Text style={styles.donationAmount}>${Number(d.amount).toFixed(2)}</Text>
                  <Text style={styles.donationMethod} numberOfLines={1}>
                    {d.method}
                  </Text>
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function StatCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  sub?: string;
}) {
  return (
    <View style={styles.statCard}>
      <View style={styles.statIcon}>{icon}</View>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {sub ? <Text style={styles.statSub}>{sub}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: SPACING.xl },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: SPACING.lg,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  headerTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 17 },
  deniedTitle: { fontFamily: FONT.bold, fontSize: 18, color: COLORS.textPrimary, marginBottom: 6 },
  deniedSub: { fontFamily: FONT.medium, fontSize: 13, color: COLORS.textSecondary, textAlign: "center" },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: "#FBE9C7",
    borderWidth: 1,
    borderColor: "#F1C97A",
    marginBottom: SPACING.lg,
  },
  bannerText: { color: "#7A4A0A", fontFamily: FONT.medium, fontSize: 12, flex: 1 },
  cardsRow: { flexDirection: "row", gap: SPACING.md, marginBottom: SPACING.md },
  statCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  statIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surfaceElevated,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  statLabel: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, textTransform: "uppercase", letterSpacing: 1 },
  statValue: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 22, marginTop: 4 },
  statSub: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  sectionTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 15, marginTop: SPACING.lg, marginBottom: SPACING.sm },
  splitCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
  },
  splitRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8 },
  splitLabel: { fontFamily: FONT.semibold, color: COLORS.textPrimary, fontSize: 13, marginBottom: 4 },
  splitValue: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 13 },
  splitPct: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, marginTop: 2 },
  bar: { height: 6, backgroundColor: COLORS.surfaceElevated, borderRadius: 3, overflow: "hidden" },
  barFill: { height: 6, backgroundColor: COLORS.primary, borderRadius: 3 },
  countryRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  countryLabel: { flex: 1, fontFamily: FONT.semibold, color: COLORS.textPrimary, fontSize: 13 },
  countryCount: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 13 },
  donationRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  donationAmount: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 13 },
  donationMethod: { flex: 1, fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, marginLeft: 6 },
});
