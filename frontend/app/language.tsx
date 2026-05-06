import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, FlatList } from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Check, X } from "lucide-react-native";
import { LANGUAGES, useI18n, LangKey } from "../src/i18n";
import { COLORS, FONT, RADIUS, SPACING } from "../src/theme";

export default function LanguageScreen() {
  const router = useRouter();
  const { lang, setLang, t } = useI18n();

  const onPick = async (k: LangKey) => {
    await setLang(k);
    router.back();
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="language-screen">
      <LinearGradient colors={["rgba(230,168,65,0.15)", "transparent"]} style={StyleSheet.absoluteFill} />
      <View style={styles.headerRow}>
        <TouchableOpacity testID="language-close" onPress={() => router.back()} style={styles.iconBtn}>
          <X color={COLORS.textPrimary} size={20} />
        </TouchableOpacity>
        <Text style={styles.h1}>{t("profile.language")}</Text>
        <View style={{ width: 40 }} />
      </View>

      <FlatList
        data={LANGUAGES}
        keyExtractor={(l) => l.key}
        contentContainerStyle={{ padding: SPACING.lg, gap: 8 }}
        renderItem={({ item }) => {
          const active = item.key === lang;
          return (
            <TouchableOpacity
              testID={`language-pick-${item.key}`}
              style={[styles.row, active && styles.rowActive]}
              onPress={() => onPick(item.key)}
              activeOpacity={0.85}
            >
              <Text style={styles.flag}>{item.flag}</Text>
              <Text style={[styles.label, active && { color: COLORS.primary }]}>{item.label}</Text>
              {active ? <Check color={COLORS.primary} size={18} /> : null}
            </TouchableOpacity>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: SPACING.md },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  h1: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.md, paddingVertical: 14, paddingHorizontal: SPACING.md, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  rowActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primaryMuted },
  flag: { fontSize: 24 },
  label: { flex: 1, fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 15 },
});
