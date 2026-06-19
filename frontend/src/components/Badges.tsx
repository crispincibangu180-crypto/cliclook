import React from "react";
import { View, Text, StyleSheet, ViewStyle } from "react-native";
import { COLORS, FONT, RADIUS, SPACING, TIER_COLORS, TIER_LABELS } from "../theme";
import { Award } from "lucide-react-native";

export function TierBadge({ tier, size = 28 }: { tier?: string | null; size?: number }) {
  if (!tier) return null;
  const color = TIER_COLORS[tier] || COLORS.primary;
  return (
    <View
      testID={`tier-badge-${tier}`}
      style={[
        styles.badge,
        {
          borderColor: color,
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: `${color}1A`,
        },
      ]}
    >
      <Award size={size * 0.55} color={color} strokeWidth={2.4} />
    </View>
  );
}

export function TierPill({ tier }: { tier?: string | null }) {
  if (!tier) return null;
  const color = TIER_COLORS[tier] || COLORS.primary;
  return (
    <View
      testID={`tier-pill-${tier}`}
      style={[styles.pill, { borderColor: color, backgroundColor: `${color}1A` }]}
    >
      <Award size={12} color={color} strokeWidth={2.4} />
      <Text style={[styles.pillText, { color }]}>{TIER_LABELS[tier] || tier}</Text>
    </View>
  );
}

export function FundingProgress({
  raised,
  objective,
  locked,
  style,
  isOwner = false,
  progressPct,
}: {
  raised: number | null | undefined;
  objective: number;
  locked: boolean;
  style?: ViewStyle;
  isOwner?: boolean;
  progressPct?: number;
}) {
  // When raised is null (visitor mode), use the server-provided progressPct
  // so the visitor still sees the momentum (%) but never the actual USD raised.
  const hasAmount = typeof raised === "number" && !isNaN(raised);
  const pct = typeof progressPct === "number"
    ? Math.max(0, Math.min(100, progressPct))
    : Math.max(0, Math.min(100, ((raised || 0) / Math.max(objective, 1)) * 100));
  return (
    <View style={style}>
      <View style={styles.track} testID="funding-progress-track">
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: locked ? COLORS.primary : COLORS.success }]} />
      </View>
      <View style={styles.row}>
        {isOwner && hasAmount ? (
          <>
            <Text style={styles.amount}>${(raised as number).toFixed(0)}</Text>
            <Text style={styles.objective}>/ ${objective.toFixed(0)}</Text>
          </>
        ) : (
          <Text style={styles.objective}>Objectif ${objective.toFixed(0)}</Text>
        )}
        <View style={{ flex: 1 }} />
        <Text style={[styles.pct, { color: locked ? COLORS.primary : COLORS.success }]}>{pct.toFixed(0)}%</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  pillText: { fontFamily: FONT.bold, fontSize: 11, letterSpacing: 0.5 },
  track: { height: 6, borderRadius: RADIUS.pill, backgroundColor: "rgba(255,255,255,0.08)", overflow: "hidden" },
  fill: { height: "100%", borderRadius: RADIUS.pill },
  row: { flexDirection: "row", alignItems: "center", marginTop: SPACING.xs },
  amount: { color: COLORS.textPrimary, fontFamily: FONT.data, fontSize: 14 },
  objective: { color: COLORS.textTertiary, fontFamily: FONT.medium, fontSize: 12, marginLeft: 4 },
  pct: { fontFamily: FONT.bold, fontSize: 12 },
});
