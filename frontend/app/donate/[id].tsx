import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronLeft, CreditCard, Smartphone, ShieldCheck, CheckCircle2, Coins } from "lucide-react-native";
import { api } from "../../src/api";
import { useAuth } from "../../src/auth";
import { useI18n } from "../../src/i18n";
import { COLORS, FONT, RADIUS, SPACING } from "../../src/theme";

const PRESETS = [2, 5, 10, 25, 50, 100];
const CREDIT_PRESETS = [200, 500, 1000, 2500, 5000];

type Method = "stripe" | "mobile_money" | "demo" | "credits";

export default function Donate() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user, refresh } = useAuth();
  const { t } = useI18n();
  const [project, setProject] = useState<any>(null);
  const [amount, setAmount] = useState<string>("5");
  const [credits, setCredits] = useState<string>("1000");
  const [method, setMethod] = useState<Method>("credits");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    (async () => {
      if (!id) return;
      try {
        const p: any = await api.getProject(id as string);
        setProject(p);
      } catch {}
    })();
  }, [id]);

  const submit = async () => {
    if (!project) return;
    setLoading(true);
    try {
      if (method === "credits") {
        const c = parseInt(credits, 10);
        if (isNaN(c) || c <= 0) {
          Alert.alert(t("common.error"), "Crédits invalides");
          setLoading(false);
          return;
        }
        await api.creditDonate({ project_id: project.id, credits: c });
        await refresh();
      } else {
        const v = parseFloat(amount);
        if (isNaN(v) || v <= 0) {
          Alert.alert(t("common.error"), "Montant invalide");
          setLoading(false);
          return;
        }
        const body: any = {
          project_id: project.id,
          amount: v,
          method,
        };
        if (method === "stripe") body.card_label = "•••• 2512";
        if (method === "mobile_money") body.mobile_label = "+243 *** *** 935";
        await api.donate(body);
      }
      setSuccess(true);
      setTimeout(() => router.back(), 1400);
    } catch (e: any) {
      Alert.alert(t("common.error"), e?.message || "fail");
    } finally {
      setLoading(false);
    }
  };

  if (!project) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={COLORS.primary} />
      </View>
    );
  }

  const balance = user?.credit_balance ?? 0;
  const cVal = parseInt(credits || "0", 10) || 0;
  const insufficient = method === "credits" && cVal > balance;

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="donate-screen">
      <LinearGradient colors={["rgba(230,168,65,0.15)", "transparent"]} style={StyleSheet.absoluteFill} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <View style={styles.headerBar}>
          <TouchableOpacity onPress={() => router.back()} testID="donate-close" style={styles.iconBtn}>
            <ChevronLeft color={COLORS.textPrimary} size={24} />
          </TouchableOpacity>
          <Text style={styles.h1}>{t("donate.title")}</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView contentContainerStyle={{ padding: SPACING.lg, paddingBottom: SPACING.xl * 2 }}>
          <View style={styles.projectCard}>
            <Text style={styles.projectDomain}>{project.domain}</Text>
            <Text style={styles.projectTitle} numberOfLines={2}>{project.title}</Text>
            <Text style={styles.projectCreator}>par {project.creator_name}</Text>
          </View>

          {success ? (
            <View style={styles.successBox} testID="donate-success">
              <CheckCircle2 color={COLORS.success} size={42} />
              <Text style={styles.successTitle}>{t("donate.thanks")}</Text>
              <Text style={styles.successSub}>{t("donate.thanksSub")}</Text>
            </View>
          ) : (
            <>
              <Text style={styles.label}>{t("donate.method")}</Text>
              <View style={{ gap: 10 }}>
                <MethodOption
                  testID="donate-method-credits"
                  active={method === "credits"}
                  onPress={() => setMethod("credits")}
                  icon={<Coins color={COLORS.primary} size={18} />}
                  title={t("donate.creditsLabel")}
                  subtitle={`${balance.toLocaleString()} ${t("common.credits")} · ${t("donate.creditsSub")}`}
                />
                <MethodOption
                  testID="donate-method-stripe"
                  active={method === "stripe"}
                  onPress={() => setMethod("stripe")}
                  icon={<CreditCard color={COLORS.primary} size={18} />}
                  title={t("donate.stripe")}
                  subtitle={t("donate.stripeSub")}
                />
                <MethodOption
                  testID="donate-method-mobile"
                  active={method === "mobile_money"}
                  onPress={() => setMethod("mobile_money")}
                  icon={<Smartphone color={COLORS.success} size={18} />}
                  title={t("donate.mobile")}
                  subtitle={t("donate.mobileSub")}
                />
                <MethodOption
                  testID="donate-method-demo"
                  active={method === "demo"}
                  onPress={() => setMethod("demo")}
                  icon={<ShieldCheck color={COLORS.textSecondary} size={18} />}
                  title={t("donate.demo")}
                  subtitle={t("donate.demoSub")}
                />
              </View>

              {method === "credits" ? (
                <>
                  <Text style={[styles.label, { marginTop: SPACING.lg }]}>
                    {t("common.credits").toUpperCase()}
                  </Text>
                  <TextInput
                    testID="donate-credits-amount"
                    value={credits}
                    onChangeText={setCredits}
                    keyboardType="numeric"
                    placeholder="1000"
                    placeholderTextColor={COLORS.textTertiary}
                    style={styles.amountInput}
                  />
                  <View style={styles.presets}>
                    {CREDIT_PRESETS.map((v) => (
                      <TouchableOpacity
                        key={v}
                        testID={`donate-credit-preset-${v}`}
                        onPress={() => setCredits(String(v))}
                        style={[styles.preset, credits === String(v) && styles.presetActive]}
                        disabled={v > balance}
                      >
                        <Text style={[styles.presetText, credits === String(v) && styles.presetTextActive, v > balance && { opacity: 0.4 }]}>{v}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  {insufficient ? (
                    <Text style={styles.insufficient}>{t("credits.insufficient")} ({balance})</Text>
                  ) : (
                    <Text style={styles.eq}>≈ ${(cVal / 1000).toFixed(2)} {t("common.usd")}</Text>
                  )}
                </>
              ) : (
                <>
                  <Text style={[styles.label, { marginTop: SPACING.lg }]}>{t("donate.amount")}</Text>
                  <TextInput
                    testID="donate-amount"
                    value={amount}
                    onChangeText={setAmount}
                    keyboardType="numeric"
                    placeholder="5"
                    placeholderTextColor={COLORS.textTertiary}
                    style={styles.amountInput}
                  />
                  <View style={styles.presets}>
                    {PRESETS.map((v) => (
                      <TouchableOpacity
                        key={v}
                        testID={`donate-preset-${v}`}
                        onPress={() => setAmount(String(v))}
                        style={[styles.preset, amount === String(v) && styles.presetActive]}
                      >
                        <Text style={[styles.presetText, amount === String(v) && styles.presetTextActive]}>${v}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              <View style={styles.legal}>
                <ShieldCheck color={COLORS.success} size={14} />
                <Text style={styles.legalText}>{t("donate.lockNotice")}</Text>
              </View>

              <TouchableOpacity
                testID="donate-submit"
                style={[styles.cta, (loading || insufficient) && { opacity: 0.5 }]}
                onPress={submit}
                disabled={loading || insufficient}
              >
                {loading ? (
                  <ActivityIndicator color={COLORS.textInverse} />
                ) : (
                  <Text style={styles.ctaText}>
                    {method === "credits"
                      ? t("donate.creditsCta", { n: cVal })
                      : t("donate.cta", { amount: parseFloat(amount || "0").toFixed(2) })}
                  </Text>
                )}
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function MethodOption({
  active,
  onPress,
  icon,
  title,
  subtitle,
  testID,
}: {
  active: boolean;
  onPress: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  testID?: string;
}) {
  return (
    <TouchableOpacity
      testID={testID}
      onPress={onPress}
      style={[styles.method, active && styles.methodActive]}
      activeOpacity={0.85}
    >
      <View style={styles.methodIcon}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.methodTitle, active && { color: COLORS.primary }]}>{title}</Text>
        <Text style={styles.methodSub}>{subtitle}</Text>
      </View>
      <View style={[styles.radio, active && styles.radioActive]}>{active ? <View style={styles.radioDot} /> : null}</View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  headerBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: SPACING.md },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surface },
  h1: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 18 },

  projectCard: { padding: SPACING.md, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, marginBottom: SPACING.lg },
  projectDomain: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 11, letterSpacing: 1, textTransform: "uppercase" },
  projectTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 16, marginTop: 4 },
  projectCreator: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 12, marginTop: 2 },

  label: { fontFamily: FONT.semibold, color: COLORS.textSecondary, fontSize: 12, letterSpacing: 1, textTransform: "uppercase", marginBottom: 8 },
  amountInput: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 42, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COLORS.border, letterSpacing: -1 },
  eq: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 12, marginTop: 6 },
  insufficient: { fontFamily: FONT.bold, color: COLORS.error, fontSize: 12, marginTop: 6 },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: SPACING.md },
  preset: { paddingHorizontal: SPACING.md, paddingVertical: 8, borderRadius: RADIUS.pill, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  presetActive: { backgroundColor: COLORS.primaryMuted, borderColor: COLORS.primary },
  presetText: { fontFamily: FONT.semibold, color: COLORS.textSecondary, fontSize: 13 },
  presetTextActive: { color: COLORS.primary },

  method: { flexDirection: "row", alignItems: "center", gap: SPACING.md, padding: SPACING.md, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  methodActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primaryMuted },
  methodIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surfaceElevated },
  methodTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 13 },
  methodSub: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, marginTop: 2 },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: COLORS.borderStrong, alignItems: "center", justifyContent: "center" },
  radioActive: { borderColor: COLORS.primary },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.primary },

  legal: { flexDirection: "row", gap: 6, alignItems: "flex-start", marginTop: SPACING.lg, padding: 12, borderRadius: RADIUS.md, backgroundColor: "rgba(34,197,94,0.1)", borderWidth: 1, borderColor: "rgba(34,197,94,0.25)" },
  legalText: { flex: 1, fontFamily: FONT.medium, color: COLORS.success, fontSize: 12, lineHeight: 17 },

  cta: { marginTop: SPACING.lg, height: 52, borderRadius: RADIUS.pill, backgroundColor: COLORS.primary, alignItems: "center", justifyContent: "center" },
  ctaText: { fontFamily: FONT.bold, color: COLORS.textInverse, fontSize: 15 },

  successBox: { alignItems: "center", padding: SPACING.xl, gap: 10 },
  successTitle: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 28, letterSpacing: -0.5 },
  successSub: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 14, textAlign: "center" },
});
