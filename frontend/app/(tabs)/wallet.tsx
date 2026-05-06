import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  Lock,
  TrendingUp,
  ArrowDownRight,
  ArrowUpRight,
  CreditCard,
  Smartphone,
  ShieldCheck,
  Eye,
  EyeOff,
  Coins,
  ChevronRight,
} from "lucide-react-native";
import { useRouter } from "expo-router";
import { api } from "../../src/api";
import { useAuth } from "../../src/auth";
import { useI18n } from "../../src/i18n";
import { COLORS, FONT, RADIUS, SPACING } from "../../src/theme";

export default function Wallet() {
  const { user } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCard, setShowCard] = useState(false);

  const load = useCallback(async () => {
    try {
      const w: any = await api.wallet();
      setData(w);
    } catch {}
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={COLORS.primary} />
      </View>
    );
  }

  const w = data || {};
  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="wallet-screen">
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
          <Text style={styles.h1}>{t("wallet.title")}</Text>
          <Text style={styles.sub}>{user?.name}</Text>
        </View>

        {/* Credits quick link */}
        <TouchableOpacity testID="wallet-credits-link" style={styles.creditsLink} onPress={() => router.push("/credits")} activeOpacity={0.85}>
          <View style={styles.creditsIcon}>
            <Coins color={COLORS.primary} size={22} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.creditsLabel}>{t("credits.title")}</Text>
            <Text style={styles.creditsBalance}>{(user?.credit_balance ?? 0).toLocaleString()} {t("common.credits")}</Text>
            <Text style={styles.creditsHint}>≈ ${((user?.credit_balance ?? 0) / 1000).toFixed(2)} {t("common.usd")}</Text>
          </View>
          <ChevronRight color={COLORS.primary} size={18} />
        </TouchableOpacity>

        {/* Visa-like card — masked, never shows real card number */}
        <View style={styles.cardWrap}>
          <LinearGradient
            colors={["#2a1908", "#43240b", "#1a0f06"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.card}
          >
            <View style={styles.cardTop}>
              <Text style={styles.cardBrand}>cliclook</Text>
              <View style={styles.cardChip} />
            </View>

            <Text style={styles.cardLabel}>Solde déblocable</Text>
            <Text style={styles.cardBalance} testID="wallet-unlocked">
              ${(w.unlocked_balance || 0).toFixed(2)}
            </Text>

            <View style={styles.cardLockRow}>
              <Lock color={COLORS.warning} size={14} />
              <Text style={styles.cardLockText}>
                ${(w.locked_balance || 0).toFixed(2)} verrouillés (objectifs en cours)
              </Text>
            </View>

            <View style={styles.cardBottom}>
              <View>
                <Text style={styles.cardSmallLabel}>Carte démo</Text>
                <Text style={styles.cardNumber} testID="wallet-card-masked">
                  {showCard ? "•••• •••• •••• 2512" : "•••• •••• •••• ••••"}
                </Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.md }}>
                <TouchableOpacity testID="wallet-card-toggle" onPress={() => setShowCard((s) => !s)} hitSlop={8}>
                  {showCard ? <EyeOff color={COLORS.textPrimary} size={18} /> : <Eye color={COLORS.textPrimary} size={18} />}
                </TouchableOpacity>
                <Text style={styles.visa}>VISA</Text>
              </View>
            </View>
          </LinearGradient>
          <View style={styles.pciNote}>
            <ShieldCheck color={COLORS.success} size={12} />
            <Text style={styles.pciText}>
              Conformité PCI : aucun numéro de carte n’est stocké côté serveur. Le label « 2512 » est purement visuel.
            </Text>
          </View>
        </View>

        {/* Stats */}
        <View style={styles.statsRow}>
          <Stat
            label="Levés (créateur)"
            value={`$${(w.total_raised || 0).toFixed(0)}`}
            icon={<TrendingUp color={COLORS.success} size={16} />}
          />
          <Stat
            label="Donné (soutien)"
            value={`$${(w.total_donated || 0).toFixed(0)}`}
            icon={<ArrowUpRight color={COLORS.primary} size={16} />}
          />
        </View>
        <View style={styles.statsRow}>
          <Stat
            label="Projets actifs"
            value={String(w.projects_count || 0)}
            icon={<TrendingUp color={COLORS.textSecondary} size={16} />}
          />
          <Stat
            label="Transactions"
            value={String(w.donations_count || 0)}
            icon={<ArrowDownRight color={COLORS.textSecondary} size={16} />}
          />
        </View>

        {/* Methods (display) */}
        <Text style={styles.section}>Moyens de paiement</Text>
        <View style={styles.methodCard}>
          <CreditCard color={COLORS.primary} size={18} />
          <Text style={styles.methodLabel}>Stripe — carte bancaire</Text>
          <Text style={styles.methodTag}>Démo</Text>
        </View>
        <View style={styles.methodCard}>
          <Smartphone color={COLORS.success} size={18} />
          <Text style={styles.methodLabel}>Mobile Money (Orange / Airtel / M-Pesa)</Text>
          <Text style={styles.methodTag}>Démo</Text>
        </View>

        {/* Transactions */}
        <Text style={styles.section}>Dernières transactions</Text>
        {(w.recent_transactions || []).length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Aucune transaction pour l’instant.</Text>
          </View>
        ) : (
          (w.recent_transactions || []).map((t: any) => (
            <View key={t.id} style={styles.txn} testID={`txn-${t.id}`}>
              <View style={styles.txnIcon}>
                {t.method === "mobile_money" ? (
                  <Smartphone color={COLORS.success} size={16} />
                ) : t.method === "stripe" ? (
                  <CreditCard color={COLORS.primary} size={16} />
                ) : (
                  <ShieldCheck color={COLORS.textSecondary} size={16} />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.txnTitle}>Don envoyé</Text>
                <Text style={styles.txnSub}>
                  {t.method.toUpperCase()} • {t.card_label || t.mobile_label || "démo"}
                </Text>
              </View>
              <Text style={styles.txnAmount}>-${(t.amount || 0).toFixed(2)}</Text>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <View style={styles.statCard}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {icon}
        <Text style={styles.statLabel}>{label}</Text>
      </View>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  header: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.md },
  h1: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 32, letterSpacing: -1 },
  sub: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 13, marginTop: 4 },

  cardWrap: { paddingHorizontal: SPACING.lg, marginTop: SPACING.lg },
  creditsLink: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.primaryMuted,
    borderWidth: 1,
    borderColor: "rgba(230,168,65,0.4)",
  },
  creditsIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(230,168,65,0.18)" },
  creditsLabel: { fontFamily: FONT.semibold, color: COLORS.primary, fontSize: 11, letterSpacing: 1, textTransform: "uppercase" },
  creditsBalance: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 22, letterSpacing: -0.5, marginTop: 2 },
  creditsHint: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11 },
  card: {
    height: 200,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: "rgba(230,168,65,0.3)",
    overflow: "hidden",
  },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardBrand: { fontFamily: FONT.display, color: COLORS.primary, fontSize: 18, letterSpacing: -0.5 },
  cardChip: { width: 30, height: 22, borderRadius: 4, backgroundColor: "rgba(230,168,65,0.6)" },
  cardLabel: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 11, marginTop: SPACING.md, letterSpacing: 1, textTransform: "uppercase" },
  cardBalance: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 36, letterSpacing: -1 },
  cardLockRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  cardLockText: { fontFamily: FONT.medium, color: COLORS.warning, fontSize: 11 },
  cardBottom: { position: "absolute", bottom: SPACING.lg, left: SPACING.lg, right: SPACING.lg, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  cardSmallLabel: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 9, letterSpacing: 1, textTransform: "uppercase" },
  cardNumber: { fontFamily: FONT.data, color: COLORS.textPrimary, fontSize: 16, marginTop: 2, letterSpacing: 2 },
  visa: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 18, letterSpacing: 1 },

  pciNote: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, padding: 8, borderRadius: RADIUS.sm, backgroundColor: "rgba(34,197,94,0.08)" },
  pciText: { flex: 1, fontFamily: FONT.medium, color: COLORS.success, fontSize: 10, lineHeight: 14 },

  statsRow: { flexDirection: "row", gap: SPACING.md, paddingHorizontal: SPACING.lg, marginTop: SPACING.md },
  statCard: { flex: 1, padding: SPACING.md, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  statLabel: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 11 },
  statValue: { fontFamily: FONT.data, color: COLORS.textPrimary, fontSize: 20, marginTop: 6 },

  section: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 16, marginTop: SPACING.xl, paddingHorizontal: SPACING.lg, marginBottom: SPACING.sm },

  methodCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  methodLabel: { flex: 1, fontFamily: FONT.semibold, color: COLORS.textPrimary, fontSize: 13 },
  methodTag: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 10, letterSpacing: 1, textTransform: "uppercase" },

  txn: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    marginHorizontal: SPACING.lg,
    marginBottom: 6,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  txnIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  txnTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 13 },
  txnSub: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, marginTop: 2 },
  txnAmount: { fontFamily: FONT.data, color: COLORS.error, fontSize: 14 },

  empty: { marginHorizontal: SPACING.lg, padding: SPACING.xl, alignItems: "center", borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  emptyText: { fontFamily: FONT.medium, color: COLORS.textSecondary },
});
