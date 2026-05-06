import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, Dimensions } from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Crown, Flame } from "lucide-react-native";
import { api } from "../api";
import { useI18n } from "../i18n";
import { COLORS, FONT, RADIUS, SPACING } from "../theme";

const { width } = Dimensions.get("window");
const CARD_W = width - SPACING.lg * 2;

const RANK_COLORS = [COLORS.gold, COLORS.silver, COLORS.bronze];

export function Top3Carousel({ onOpen }: { onOpen: (id: string) => void }) {
  const router = useRouter();
  const { t } = useI18n();
  const [items, setItems] = useState<any[]>([]);

  useEffect(() => {
    (async () => {
      try {
        const r: any = await api.topOfMonth();
        setItems((r.items || []).slice(0, 3));
      } catch {}
    })();
  }, []);

  if (items.length === 0) return null;

  return (
    <View style={styles.wrap} testID="top3-carousel">
      <View style={styles.header}>
        <Crown color={COLORS.gold} size={18} fill={COLORS.gold} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t("feed.top3")}</Text>
          <Text style={styles.sub}>{t("feed.top3.sub")}</Text>
        </View>
      </View>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        snapToInterval={CARD_W + SPACING.md}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: SPACING.lg, gap: SPACING.md }}
      >
        {items.map((p, i) => (
          <TouchableOpacity
            key={p.id}
            testID={`top3-${i}`}
            style={[styles.card, { width: CARD_W }]}
            onPress={() => onOpen(p.id)}
            activeOpacity={0.9}
          >
            <Image source={{ uri: p.cover_image }} style={StyleSheet.absoluteFill} />
            <LinearGradient colors={["rgba(0,0,0,0.1)", "rgba(0,0,0,0.85)"]} style={StyleSheet.absoluteFill} />
            <View style={[styles.rank, { backgroundColor: RANK_COLORS[i] || COLORS.primary }]}>
              <Text style={styles.rankText}>#{i + 1}</Text>
            </View>
            <View style={styles.cardBottom}>
              <View style={styles.flame}>
                <Flame color={COLORS.primary} size={11} fill={COLORS.primary} />
                <Text style={styles.score}>{Math.round(p.recent_score || p.support_score)} pts</Text>
              </View>
              <Text style={styles.cardTitle} numberOfLines={2}>{p.title}</Text>
              <Text style={styles.creator}>{p.domain} · {p.creator_name}</Text>
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: SPACING.md },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: SPACING.lg, marginBottom: SPACING.sm },
  title: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 16, letterSpacing: -0.3 },
  sub: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11 },
  card: { height: 220, borderRadius: RADIUS.lg, overflow: "hidden", backgroundColor: COLORS.surface },
  rank: { position: "absolute", top: 12, left: 12, width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  rankText: { fontFamily: FONT.display, color: COLORS.textInverse, fontSize: 14 },
  cardBottom: { position: "absolute", bottom: 0, left: 0, right: 0, padding: SPACING.md },
  flame: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 3, borderRadius: RADIUS.pill, backgroundColor: "rgba(0,0,0,0.55)", marginBottom: 6 },
  score: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 11 },
  cardTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 16, lineHeight: 19 },
  creator: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },
});
