import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ChevronLeft,
  Coins,
  Gift,
  Sparkles,
  Heart,
  MessageCircle,
  Share2,
  Bell,
  Calendar,
  Send,
  CheckCircle2,
  Lock,
  Crown,
} from "lucide-react-native";
import { api } from "../src/api";
import { useAuth } from "../src/auth";
import { useI18n } from "../src/i18n";
import { COLORS, FONT, RADIUS, SPACING } from "../src/theme";

const TAG_LABEL: Record<string, string> = {
  solidarity: "credits.solidarity",
  popular: "credits.popular",
  best_value: "credits.bestValue",
  pro: "credits.pro",
  vip: "credits.vip",
};

const TAG_COLOR: Record<string, string> = {
  solidarity: COLORS.success,
  popular: COLORS.primary,
  best_value: COLORS.gold,
  pro: COLORS.secondary,
  vip: COLORS.platinum,
};

export default function CreditsScreen() {
  const router = useRouter();
  const { user, refresh } = useAuth();
  const { t } = useI18n();
  const [data, setData] = useState<any>(null);
  const [packages, setPackages] = useState<any[]>([]);
  const [earnRules, setEarnRules] = useState<Record<string, number>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const [giftEmail, setGiftEmail] = useState("");
  const [giftAmount, setGiftAmount] = useState("100");
  const [giftNote, setGiftNote] = useState("");
  const [giftSending, setGiftSending] = useState(false);
  const [giftDone, setGiftDone] = useState(false);
  const [bonusMsg, setBonusMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [me, pkgs]: any = await Promise.all([api.myCredits(), api.creditPackages()]);
      setData(me);
      setPackages(pkgs.packages || []);
      setEarnRules(pkgs.earn_rules || {});
    } catch {}
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const purchase = async (pkg: any) => {
    setPurchasing(pkg.key);
    try {
      // Open Stripe Checkout via expo-web-browser when on a real device, else
      // fall back to the demo (instant) flow.
      const origin =
        (typeof window !== "undefined" && window.location ? window.location.origin : null) ||
        process.env.EXPO_PUBLIC_BACKEND_URL ||
        "https://compliance-hub-666.preview.emergentagent.com";
      try {
        const sess: any = await api.stripeCheckoutSession({ package_key: pkg.key, origin_url: origin });
        if (sess?.url) {
          if (Platform.OS === "web") {
            // open in a new tab
            (window as any).location.href = sess.url;
          } else {
            const WebBrowser = await import("expo-web-browser");
            await WebBrowser.openAuthSessionAsync(sess.url, `${origin}/credits?session_id=${sess.session_id}`);
            // poll status
            for (let i = 0; i < 6; i++) {
              try {
                const st: any = await api.stripeCheckoutStatus(sess.session_id);
                if (st.payment_status === "paid") {
                  Alert.alert("✨", `+${pkg.credits} ${t("common.credits")}`);
                  break;
                }
              } catch {}
              await new Promise((r) => setTimeout(r, 1500));
            }
            await Promise.all([refresh(), load()]);
          }
          return;
        }
      } catch (stripeErr: any) {
        // Stripe not configured or error -> fall back to demo
        console.warn("stripe fallback to demo:", stripeErr?.message);
      }
      // demo fallback
      const r: any = await api.creditPurchase({ package_key: pkg.key, method: "demo" });
      Alert.alert("✨", `+${r.credits_added} ${t("common.credits")}`);
      await Promise.all([refresh(), load()]);
    } catch (e: any) {
      Alert.alert(t("common.error"), e?.message || "fail");
    } finally {
      setPurchasing(null);
    }
  };

  const sendGift = async () => {
    if (!giftEmail || !giftAmount) {
      Alert.alert(t("common.error"), "Email + crédits");
      return;
    }
    const n = parseInt(giftAmount, 10);
    if (isNaN(n) || n <= 0) return;
    setGiftSending(true);
    try {
      await api.creditGift({ to_email: giftEmail.trim().toLowerCase(), credits: n, note: giftNote });
      setGiftDone(true);
      setGiftEmail("");
      setGiftAmount("100");
      setGiftNote("");
      await Promise.all([refresh(), load()]);
      setTimeout(() => setGiftDone(false), 2500);
    } catch (e: any) {
      Alert.alert(t("common.error"), e?.message || "fail");
    } finally {
      setGiftSending(false);
    }
  };

  const claimBonus = async () => {
    try {
      const r: any = await api.dailyBonus();
      if (r.already_claimed) {
        setBonusMsg(t("credits.dailyClaimed"));
      } else {
        setBonusMsg(t("credits.dailyAdded", { n: r.credits_added }));
        await Promise.all([refresh(), load()]);
      }
      setTimeout(() => setBonusMsg(null), 2500);
    } catch {}
  };

  if (loading) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={COLORS.primary} />
      </View>
    );
  }

  const balance = data?.balance ?? 0;
  const txns = data?.transactions || [];

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="credits-screen">
      <LinearGradient colors={["rgba(230,168,65,0.18)", "transparent"]} style={styles.headerBg} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ paddingBottom: SPACING.xxl * 2 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={COLORS.primary} />}
        >
          <View style={styles.headerRow}>
            <TouchableOpacity testID="credits-back" onPress={() => router.back()} style={styles.iconBtn}>
              <ChevronLeft color={COLORS.textPrimary} size={22} />
            </TouchableOpacity>
            <Text style={styles.h1}>{t("credits.title")}</Text>
            <View style={{ width: 40 }} />
          </View>

          {/* Balance hero */}
          <View style={styles.heroWrap}>
            <View style={styles.hero}>
              <View style={styles.heroRow}>
                <Coins color={COLORS.primary} size={20} />
                <Text style={styles.heroLabel}>{t("credits.balance")}</Text>
              </View>
              <Text style={styles.heroBalance} testID="credits-balance">{balance.toLocaleString()}</Text>
              <Text style={styles.heroEq}>≈ ${(balance / 100).toFixed(2)} {t("common.usd")} · 1 CP = 1 Mo</Text>
              <TouchableOpacity testID="credits-bonus" style={styles.bonusBtn} onPress={claimBonus} activeOpacity={0.85}>
                <Calendar color={COLORS.textInverse} size={14} />
                <Text style={styles.bonusBtnText}>{t("credits.daily")}</Text>
              </TouchableOpacity>
              {bonusMsg ? <Text style={styles.bonusMsg}>{bonusMsg}</Text> : null}
            </View>
          </View>

          {/* Buy section */}
          <Text style={styles.section}>{t("credits.buy")}</Text>
          <Text style={styles.sectionSub}>{t("credits.buySub")}</Text>
          <View style={{ paddingHorizontal: SPACING.lg, gap: 10, marginTop: SPACING.md }}>
            {packages.map((pkg: any) => {
              const tagKey = (pkg.tag || "popular") as string;
              const tagColor = TAG_COLOR[tagKey] || COLORS.primary;
              const isBuying = purchasing === pkg.key;
              return (
                <TouchableOpacity
                  key={pkg.key}
                  testID={`credits-pkg-${pkg.key}`}
                  style={styles.pkgCard}
                  onPress={() => purchase(pkg)}
                  disabled={isBuying}
                  activeOpacity={0.85}
                >
                  <View style={styles.pkgIcon}>
                    {pkg.key === "spark" ? <Heart color={tagColor} size={18} /> :
                     pkg.key === "patron" ? <Crown color={tagColor} size={18} /> :
                     <Coins color={tagColor} size={18} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={styles.pkgName}>{pkg.label_fr}</Text>
                      <View style={[styles.tag, { borderColor: tagColor, backgroundColor: tagColor + "1A" }]}>
                        <Text style={[styles.tagText, { color: tagColor }]}>{t(TAG_LABEL[tagKey] as any)}</Text>
                      </View>
                    </View>
                    <Text style={styles.pkgCredits}>{pkg.credits.toLocaleString()} {t("common.credits")}</Text>
                    {pkg.bonus_pct > 0 ? (
                      <Text style={styles.pkgBonus}>{t("credits.bonusPct", { n: pkg.bonus_pct })}</Text>
                    ) : null}
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={styles.pkgPrice}>${pkg.price_usd.toFixed(2)}</Text>
                    {isBuying ? (
                      <ActivityIndicator color={COLORS.primary} size="small" />
                    ) : (
                      <Text style={styles.pkgCta}>{t("credits.checkout")} →</Text>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Earn rules */}
          <Text style={styles.section}>{t("credits.earn")}</Text>
          <Text style={styles.sectionSub}>{t("credits.earnSub")}</Text>
          <View style={styles.earnGrid}>
            <EarnTile icon={<Heart color={COLORS.error} size={16} />} value={`+${earnRules.like ?? 1}`} label={t("project.like")} />
            <EarnTile icon={<MessageCircle color={COLORS.primary} size={16} />} value={`+${earnRules.comment ?? 2}`} label={t("project.comments", { n: "" }).replace("(  )", "").trim()} />
            <EarnTile icon={<Share2 color={COLORS.gold} size={16} />} value={`+${earnRules.share ?? 5}`} label="Share" />
            <EarnTile icon={<Bell color={COLORS.secondary} size={16} />} value={`+${earnRules.subscribe ?? 3}`} label={t("project.subscribe")} />
            <EarnTile icon={<Calendar color={COLORS.success} size={16} />} value={`+${earnRules.daily_login ?? 50}`} label={t("credits.daily")} />
            <EarnTile icon={<Sparkles color={COLORS.platinum} size={16} />} value={`+${earnRules.tier_unlock ?? 100}`} label="Tier" />
          </View>

          {/* Gift */}
          <Text style={styles.section}>{t("credits.gift")}</Text>
          <Text style={styles.sectionSub}>{t("credits.giftSub")}</Text>
          <View style={styles.giftCard}>
            {giftDone ? (
              <View style={styles.giftDone} testID="credits-gift-done">
                <CheckCircle2 color={COLORS.success} size={32} />
                <Text style={styles.giftDoneText}>{t("credits.giftDone")}</Text>
              </View>
            ) : (
              <>
                <View style={styles.giftField}>
                  <Gift color={COLORS.primary} size={16} />
                  <TextInput
                    testID="credits-gift-email"
                    value={giftEmail}
                    onChangeText={setGiftEmail}
                    placeholder={t("credits.giftEmail")}
                    placeholderTextColor={COLORS.textTertiary}
                    style={styles.giftInput}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </View>
                <View style={styles.giftField}>
                  <Coins color={COLORS.primary} size={16} />
                  <TextInput
                    testID="credits-gift-amount"
                    value={giftAmount}
                    onChangeText={setGiftAmount}
                    placeholder={t("credits.giftAmount")}
                    placeholderTextColor={COLORS.textTertiary}
                    style={styles.giftInput}
                    keyboardType="numeric"
                  />
                </View>
                <View style={[styles.giftField, { alignItems: "flex-start", paddingVertical: 10 }]}>
                  <MessageCircle color={COLORS.textTertiary} size={16} />
                  <TextInput
                    testID="credits-gift-note"
                    value={giftNote}
                    onChangeText={setGiftNote}
                    placeholder={t("credits.giftNote")}
                    placeholderTextColor={COLORS.textTertiary}
                    style={[styles.giftInput, { minHeight: 36 }]}
                    multiline
                  />
                </View>
                <TouchableOpacity
                  testID="credits-gift-send"
                  style={[styles.giftBtn, giftSending && { opacity: 0.6 }]}
                  onPress={sendGift}
                  disabled={giftSending}
                >
                  {giftSending ? (
                    <ActivityIndicator color={COLORS.textInverse} />
                  ) : (
                    <>
                      <Send color={COLORS.textInverse} size={14} />
                      <Text style={styles.giftBtnText}>{t("credits.giftSend")}</Text>
                    </>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>

          {/* History */}
          <Text style={styles.section}>{t("credits.transactions")}</Text>
          <View style={{ paddingHorizontal: SPACING.lg }}>
            {txns.length === 0 ? (
              <Text style={styles.empty}>—</Text>
            ) : (
              txns.map((t2: any) => (
                <View key={t2.id} style={styles.txn} testID={`credits-txn-${t2.id}`}>
                  <View style={styles.txnIcon}>
                    {t2.delta > 0 ? <Sparkles color={COLORS.success} size={14} /> : <Lock color={COLORS.warning} size={14} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.txnReason}>{t2.reason.replace(/_/g, " ")}</Text>
                    <Text style={styles.txnDate}>{new Date(t2.created_at).toLocaleDateString()}</Text>
                  </View>
                  <Text style={[styles.txnDelta, { color: t2.delta > 0 ? COLORS.success : COLORS.error }]}>
                    {t2.delta > 0 ? "+" : ""}{t2.delta}
                  </Text>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function EarnTile({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <View style={styles.earnTile}>
      {icon}
      <Text style={styles.earnVal}>{value}</Text>
      <Text style={styles.earnLab} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  headerBg: { position: "absolute", top: 0, left: 0, right: 0, height: 280 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: SPACING.md, paddingTop: SPACING.sm },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  h1: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 18 },

  heroWrap: { paddingHorizontal: SPACING.lg, marginTop: SPACING.md },
  hero: { padding: SPACING.lg, borderRadius: RADIUS.xl, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: "rgba(230,168,65,0.3)", alignItems: "center" },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  heroLabel: { fontFamily: FONT.semibold, color: COLORS.textSecondary, fontSize: 12, letterSpacing: 1, textTransform: "uppercase" },
  heroBalance: { fontFamily: FONT.display, color: COLORS.primary, fontSize: 56, letterSpacing: -2, marginTop: 8 },
  heroEq: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 12 },
  bonusBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: SPACING.md, backgroundColor: COLORS.primary, paddingHorizontal: SPACING.md, paddingVertical: 8, borderRadius: RADIUS.pill },
  bonusBtnText: { fontFamily: FONT.bold, color: COLORS.textInverse, fontSize: 12 },
  bonusMsg: { fontFamily: FONT.semibold, color: COLORS.success, fontSize: 12, marginTop: 6 },

  section: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 16, marginTop: SPACING.xl, paddingHorizontal: SPACING.lg, marginBottom: 4 },
  sectionSub: { fontFamily: FONT.body, color: COLORS.textTertiary, fontSize: 12, paddingHorizontal: SPACING.lg, marginBottom: SPACING.sm },

  pkgCard: { flexDirection: "row", alignItems: "center", gap: SPACING.md, padding: SPACING.md, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  pkgIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surfaceElevated },
  pkgName: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 14 },
  pkgCredits: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  pkgBonus: { fontFamily: FONT.bold, color: COLORS.success, fontSize: 11, marginTop: 2 },
  pkgPrice: { fontFamily: FONT.data, color: COLORS.textPrimary, fontSize: 16 },
  pkgCta: { fontFamily: FONT.semibold, color: COLORS.primary, fontSize: 11, marginTop: 4 },
  tag: { borderWidth: 1, borderRadius: RADIUS.pill, paddingHorizontal: 6, paddingVertical: 1 },
  tagText: { fontFamily: FONT.bold, fontSize: 9, letterSpacing: 0.5, textTransform: "uppercase" },

  earnGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: SPACING.lg, marginTop: SPACING.md },
  earnTile: { width: "31%", padding: SPACING.sm, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, alignItems: "center", gap: 4 },
  earnVal: { fontFamily: FONT.data, color: COLORS.textPrimary, fontSize: 14 },
  earnLab: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 10, textAlign: "center" },

  giftCard: { marginHorizontal: SPACING.lg, padding: SPACING.md, borderRadius: RADIUS.lg, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, gap: 10 },
  giftField: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: SPACING.md, paddingVertical: 12, borderRadius: RADIUS.md, backgroundColor: COLORS.surfaceElevated, borderWidth: 1, borderColor: COLORS.border },
  giftInput: { flex: 1, color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 14 },
  giftBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 46, borderRadius: RADIUS.pill, backgroundColor: COLORS.primary, marginTop: 4 },
  giftBtnText: { fontFamily: FONT.bold, color: COLORS.textInverse, fontSize: 14 },
  giftDone: { alignItems: "center", paddingVertical: SPACING.lg, gap: 8 },
  giftDoneText: { fontFamily: FONT.bold, color: COLORS.success, fontSize: 16 },

  txn: { flexDirection: "row", alignItems: "center", gap: SPACING.md, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: COLORS.border },
  txnIcon: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  txnReason: { fontFamily: FONT.semibold, color: COLORS.textPrimary, fontSize: 13, textTransform: "capitalize" },
  txnDate: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11 },
  txnDelta: { fontFamily: FONT.data, fontSize: 14 },

  empty: { fontFamily: FONT.medium, color: COLORS.textTertiary, textAlign: "center", paddingVertical: SPACING.lg },
});
