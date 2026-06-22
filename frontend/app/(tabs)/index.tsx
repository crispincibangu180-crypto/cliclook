import React, { useState, useRef, useCallback, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  Dimensions,
  FlatList,
  ActivityIndicator,
  ViewToken,
  RefreshControl,
} from "react-native";
import Animated, { useSharedValue, useAnimatedStyle, withSpring, withSequence, withTiming } from "react-native-reanimated";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Heart, MessageCircle, Share2, DollarSign, Bookmark, Flame, Lock, Coins, Bell } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../src/api";
import { COLORS, FONT, RADIUS, SPACING } from "../../src/theme";
import { TierPill, FundingProgress } from "../../src/components/Badges";
import { useI18n } from "../../src/i18n";

const { width, height } = Dimensions.get("window");
const FEED_ITEM_HEIGHT = height; // full-screen

const DOMAINS = ["Tous", "Science", "Culture", "Sport", "Technologie", "Art", "Education", "Agriculture", "Sante"];

type Project = any;

export default function Feed() {
  const router = useRouter();
  const { t } = useI18n();
  const [items, setItems] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [domain, setDomain] = useState<string>("Tous");
  const [activeIdx, setActiveIdx] = useState(0);
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [unreadCount, setUnreadCount] = useState(0);

  const load = useCallback(
    async (d: string = domain) => {
      try {
        const data: any = await api.feed(d);
        setItems(data || []);
      } catch (e) {
        // silent
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [domain]
  );

  useEffect(() => {
    load(domain);
  }, [domain, load]);

  useEffect(() => {
    // fetch unread notification count on mount + every 30s
    let active = true;
    const tick = async () => {
      try {
        const r: any = await api.notifications();
        if (active) setUnreadCount(r.unread || 0);
      } catch {}
    };
    tick();
    const interval = setInterval(tick, 30000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const v = viewableItems[0];
    if (v && typeof v.index === "number") {
      setActiveIdx(v.index);
      const proj = v.item as Project;
      // log a view (fire and forget)
      api.interact({ project_id: proj.id, type: "view" }).catch(() => {});
    }
  }).current;

  const toggleLike = async (proj: Project) => {
    if (liked[proj.id]) return;
    setLiked((s) => ({ ...s, [proj.id]: true }));
    setItems((arr) =>
      arr.map((p) => (p.id === proj.id ? { ...p, likes: (p.likes || 0) + 1, support_score: (p.support_score || 0) + 1 } : p))
    );
    api.interact({ project_id: proj.id, type: "like" }).catch(() => {});
  };

  const onShare = async (proj: Project) => {
    setItems((arr) => arr.map((p) => (p.id === proj.id ? { ...p, shares: (p.shares || 0) + 1 } : p)));
    api.interact({ project_id: proj.id, type: "share" }).catch(() => {});
  };

  if (loading) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={COLORS.primary} />
      </View>
    );
  }

  return (
    <View style={styles.root} testID="feed-screen">
      <FlatList
        data={items}
        keyExtractor={(p) => p.id}
        snapToInterval={FEED_ITEM_HEIGHT}
        snapToAlignment="start"
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 70 }}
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
        ListEmptyComponent={
          <View style={[styles.empty, { height: FEED_ITEM_HEIGHT }]} testID="feed-empty">
            <Text style={styles.emptyTitle}>Aucun projet pour ce filtre.</Text>
            <Text style={styles.emptySub}>Essaie une autre catégorie ou crée le premier.</Text>
          </View>
        }
        renderItem={({ item, index }) => (
          <FeedItem
            item={item}
            active={index === activeIdx}
            liked={!!liked[item.id]}
            onLike={() => toggleLike(item)}
            onShare={() => onShare(item)}
            onComment={() => router.push(`/project/${item.id}`)}
            onDonate={() => router.push(`/donate/${item.id}`)}
            onOpen={() => router.push(`/project/${item.id}`)}
          />
        )}
      />

      <SafeAreaView edges={["top"]} pointerEvents="box-none" style={styles.topOverlay}>
        <View style={styles.brandRow}>
          <Text style={styles.brand}>cliclook</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Text style={styles.brandTag}>{domain}</Text>
            <TouchableOpacity
              testID="feed-bell"
              onPress={() => router.push("/notifications")}
              style={styles.bellBtn}
              hitSlop={8}
            >
              <Bell color={COLORS.textPrimary} size={18} />
              {unreadCount > 0 ? (
                <View style={styles.bellBadge}>
                  <Text style={styles.bellBadgeText}>{unreadCount > 9 ? "9+" : String(unreadCount)}</Text>
                </View>
              ) : null}
            </TouchableOpacity>
          </View>
        </View>
        <FlatList
          data={DOMAINS}
          keyExtractor={(d) => d}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: SPACING.md, gap: 8 }}
          renderItem={({ item }) => {
            const active = domain === item;
            return (
              <TouchableOpacity
                testID={`domain-chip-${item}`}
                onPress={() => setDomain(item)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{item}</Text>
              </TouchableOpacity>
            );
          }}
        />
      </SafeAreaView>
    </View>
  );
}

function FeedItem({
  item,
  active,
  liked,
  onLike,
  onShare,
  onComment,
  onDonate,
  onOpen,
}: {
  item: any;
  active: boolean;
  liked: boolean;
  onLike: () => void;
  onShare: () => void;
  onComment: () => void;
  onDonate: () => void;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  return (
    <TouchableOpacity
      testID={`feed-item-${item.id}`}
      activeOpacity={0.95}
      onPress={onOpen}
      style={{ width, height: FEED_ITEM_HEIGHT, backgroundColor: COLORS.bg }}
    >
      <Image source={{ uri: item.cover_image }} style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={["rgba(0,0,0,0.0)", "rgba(0,0,0,0.4)", "rgba(11,12,16,0.92)"]}
        locations={[0, 0.4, 0.95]}
        style={StyleSheet.absoluteFill}
      />

      {/* Right action stack */}
      <SafeAreaView edges={["bottom"]} style={styles.rightActions} pointerEvents="box-none">
        <View style={styles.creatorChip}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{(item.creator_name || "?").slice(0, 1).toUpperCase()}</Text>
          </View>
        </View>
        <ActionBtn
          testID={`like-${item.id}`}
          active={liked}
          icon={<Heart color={liked ? COLORS.error : COLORS.textPrimary} fill={liked ? COLORS.error : "transparent"} size={26} />}
          label={String(item.likes || 0)}
          onPress={onLike}
          pulseOnPress
        />
        <ActionBtn
          testID={`comment-${item.id}`}
          icon={<MessageCircle color={COLORS.textPrimary} size={26} />}
          label={String(item.comments_count || 0)}
          onPress={onComment}
        />
        <ActionBtn
          testID={`share-${item.id}`}
          icon={<Share2 color={COLORS.textPrimary} size={24} />}
          label={String(item.shares || 0)}
          onPress={onShare}
        />
        <ActionBtn
          testID={`donate-${item.id}`}
          icon={<DollarSign color={COLORS.primary} size={26} strokeWidth={2.6} />}
          label={t("feed.donate")}
          onPress={onDonate}
          highlight
          pulseOnPress
        />
      </SafeAreaView>

      {/* Bottom info */}
      <SafeAreaView edges={["bottom"]} style={styles.bottomInfo} pointerEvents="box-none">
        <View style={styles.tagsRow}>
          <View style={styles.domainPill}>
            <Text style={styles.domainText}>{item.domain}</Text>
          </View>
          {item.tier_unlocked ? <TierPill tier={item.tier_unlocked} /> : null}
          {item.locked ? (
            <View style={styles.lockPill}>
              <Lock color={COLORS.textSecondary} size={11} />
              <Text style={styles.lockText}>{t("feed.locked")}</Text>
            </View>
          ) : (
            <View style={styles.unlockPill}>
              <Text style={styles.unlockText}>{t("feed.unlocked")}</Text>
            </View>
          )}
        </View>
        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.creator}>par {item.creator_name}</Text>
        {!!item.description && (
          <Text style={styles.feedDescription} numberOfLines={2}>
            {item.description}
          </Text>
        )}

        <View style={styles.scoreRow}>
          <Flame color={COLORS.primary} size={14} fill={COLORS.primary} />
          <Text style={styles.score}>{Math.round(item.support_score || 0)} {t("common.points")}</Text>
          <Text style={styles.scoreSub}>{t("feed.support_score")}</Text>
        </View>

        <FundingProgress
          raised={item.raised_amount}
          objective={item.objective_amount}
          locked={item.locked}
          isOwner={item.is_owner}
          progressPct={item.progress_pct}
          style={{ marginTop: 8, paddingRight: 80 }}
        />
      </SafeAreaView>
    </TouchableOpacity>
  );
}

function ActionBtn({
  icon,
  label,
  onPress,
  active,
  highlight,
  testID,
  pulseOnPress,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  active?: boolean;
  highlight?: boolean;
  testID?: string;
  pulseOnPress?: boolean;
}) {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const handle = () => {
    if (pulseOnPress) {
      scale.value = withSequence(
        withTiming(1.35, { duration: 90 }),
        withSpring(1, { damping: 8, stiffness: 220 })
      );
    } else {
      scale.value = withSequence(withTiming(0.9, { duration: 80 }), withSpring(1, { damping: 10 }));
    }
    onPress();
  };
  return (
    <TouchableOpacity
      testID={testID}
      onPress={handle}
      style={styles.action}
      activeOpacity={0.7}
      hitSlop={8}
    >
      <Animated.View style={[styles.actionCircle, highlight && styles.actionCircleHighlight, active && styles.actionCircleActive, animStyle]}>
        {icon}
      </Animated.View>
      <Text style={styles.actionLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  topOverlay: { position: "absolute", top: 0, left: 0, right: 0 },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
  },
  brand: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 22, letterSpacing: -0.5 },
  brandTag: { fontFamily: FONT.semibold, color: COLORS.primary, fontSize: 13 },
  bellBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.5)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  bellBadge: { position: "absolute", top: -2, right: -2, minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 8, backgroundColor: COLORS.error, alignItems: "center", justifyContent: "center" },
  bellBadgeText: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 9 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: "rgba(0,0,0,0.45)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontFamily: FONT.semibold, color: COLORS.textPrimary, fontSize: 12 },
  chipTextActive: { color: COLORS.textInverse },

  rightActions: {
    position: "absolute",
    right: SPACING.md,
    bottom: 110,
    alignItems: "center",
    gap: 18,
  },
  creatorChip: { marginBottom: 6 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 18 },
  action: { alignItems: "center", gap: 4 },
  actionCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  actionCircleActive: { borderColor: COLORS.error, backgroundColor: "rgba(239,68,68,0.18)" },
  actionCircleHighlight: { borderColor: COLORS.primary, backgroundColor: COLORS.primaryMuted },
  actionLabel: { fontFamily: FONT.semibold, color: COLORS.textPrimary, fontSize: 11 },

  bottomInfo: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 100,
    paddingHorizontal: SPACING.lg,
  },
  tagsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 },
  domainPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.primaryMuted,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  domainText: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 11, letterSpacing: 0.4 },
  lockPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  lockText: { fontFamily: FONT.semibold, color: COLORS.textSecondary, fontSize: 11 },
  unlockPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    backgroundColor: "rgba(34,197,94,0.18)",
    borderWidth: 1,
    borderColor: COLORS.success,
  },
  unlockText: { fontFamily: FONT.bold, color: COLORS.success, fontSize: 11 },
  title: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 24, lineHeight: 28, letterSpacing: -0.5, marginRight: 80 },
  creator: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 13, marginTop: 4 },
  feedDescription: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 8, marginRight: 80 },
  scoreRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 },
  score: { fontFamily: FONT.data, color: COLORS.primary, fontSize: 16 },
  scoreSub: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, marginLeft: 2 },

  empty: { width, alignItems: "center", justifyContent: "center", padding: SPACING.xl },
  emptyTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 18 },
  emptySub: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 14, marginTop: 6, textAlign: "center" },
});
