import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ChevronLeft,
  Bell,
  Gift,
  DollarSign,
  Award,
  Sparkles,
  CheckCheck,
} from "lucide-react-native";
import { api } from "../src/api";
import { useI18n } from "../src/i18n";
import { COLORS, FONT, RADIUS, SPACING } from "../src/theme";

const KIND_ICON: Record<string, any> = {
  donation_received: (c: string) => <DollarSign color={c} size={18} />,
  tier_unlock: (c: string) => <Award color={c} size={18} />,
  gift_received: (c: string) => <Gift color={c} size={18} />,
  referral_bonus: (c: string) => <Sparkles color={c} size={18} />,
};

const KIND_COLOR: Record<string, string> = {
  donation_received: COLORS.success,
  tier_unlock: COLORS.gold,
  gift_received: COLORS.primary,
  referral_bonus: COLORS.secondary,
};

export default function Notifications() {
  const router = useRouter();
  const { t } = useI18n();
  const [items, setItems] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const r: any = await api.notifications();
      setItems(r.items || []);
      setUnread(r.unread || 0);
    } catch {}
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markAll = async () => {
    try {
      await api.markNotifsRead();
      await load();
    } catch {}
  };

  if (loading) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={COLORS.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="notifications-screen">
      <LinearGradient colors={["rgba(230,168,65,0.15)", "transparent"]} style={styles.bg} />
      <View style={styles.headerRow}>
        <TouchableOpacity testID="notifs-back" onPress={() => router.back()} style={styles.iconBtn}>
          <ChevronLeft color={COLORS.textPrimary} size={22} />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text style={styles.h1}>Notifications</Text>
          {unread > 0 ? <Text style={styles.unreadBadge}>{unread} non lu{unread > 1 ? "es" : "e"}</Text> : null}
        </View>
        <TouchableOpacity
          testID="notifs-mark-all"
          onPress={markAll}
          disabled={unread === 0}
          style={[styles.iconBtn, unread === 0 && { opacity: 0.3 }]}
        >
          <CheckCheck color={COLORS.primary} size={18} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: SPACING.lg, paddingBottom: SPACING.xxl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={COLORS.primary} />}
      >
        {items.length === 0 ? (
          <View style={styles.empty}>
            <Bell color={COLORS.textTertiary} size={32} />
            <Text style={styles.emptyText}>Aucune notification</Text>
            <Text style={styles.emptySub}>Les nouveaux dons, paliers et cadeaux apparaîtront ici.</Text>
          </View>
        ) : (
          items.map((n) => {
            const color = KIND_COLOR[n.kind] || COLORS.primary;
            const IconFn = KIND_ICON[n.kind];
            return (
              <View
                key={n.id}
                testID={`notif-${n.id}`}
                style={[styles.card, !n.read && styles.cardUnread]}
              >
                <View style={[styles.icon, { backgroundColor: color + "1A", borderColor: color }]}>
                  {IconFn ? IconFn(color) : <Bell color={color} size={18} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title} numberOfLines={1}>{n.title}</Text>
                  <Text style={styles.body} numberOfLines={2}>{n.body}</Text>
                  <Text style={styles.date}>{new Date(n.created_at).toLocaleString()}</Text>
                </View>
                {!n.read ? <View style={styles.dot} /> : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  bg: { position: "absolute", top: 0, left: 0, right: 0, height: 280 },
  headerRow: { flexDirection: "row", alignItems: "center", padding: SPACING.md, gap: SPACING.md },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  h1: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 18 },
  unreadBadge: { fontFamily: FONT.semibold, color: COLORS.primary, fontSize: 11, marginTop: 2 },

  empty: { alignItems: "center", paddingVertical: SPACING.xxl, gap: 10 },
  emptyText: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 16 },
  emptySub: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 13, textAlign: "center" },

  card: { flexDirection: "row", alignItems: "center", gap: SPACING.md, padding: SPACING.md, marginBottom: SPACING.sm, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  cardUnread: { backgroundColor: COLORS.primaryMuted, borderColor: "rgba(230,168,65,0.35)" },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  title: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 14 },
  body: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 12, marginTop: 2, lineHeight: 17 },
  date: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 10, marginTop: 4 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.primary },
});
