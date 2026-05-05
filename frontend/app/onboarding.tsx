import React, { useState, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  Dimensions,
  FlatList,
  ViewToken,
} from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowRight } from "lucide-react-native";
import { COLORS, FONT, RADIUS, SPACING } from "../src/theme";

const { width, height } = Dimensions.get("window");

const SLIDES = [
  {
    title: "Donne vie\nà ton idée.",
    sub: "Publie tes projets — vidéo, image, document — et laisse la communauté les soutenir.",
    image:
      "https://images.unsplash.com/photo-1771412192398-d1b5f6979e89?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAzMjV8MHwxfHNlYXJjaHwyfHxhZnJpY2FuJTIweW91bmclMjBpbm5vdmF0b3IlMjB0ZWNoJTIwc3R1ZGVudHxlbnwwfHx8fDE3NzgwMTg3NDF8MA&ixlib=rb-4.1.0&q=85",
  },
  {
    title: "Support Score\nqui paie.",
    sub: "Chaque like, vue ou partage devient des points. Atteins Bronze, Argent, Or et Platine.",
    image:
      "https://images.unsplash.com/photo-1742339879400-04cae8a582a6?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1NTZ8MHwxfHNlYXJjaHwzfHxhZnJpY2FuJTIwdGVjaCUyMHN0YXJ0dXAlMjB0ZWFtfGVufDB8fHx8MTc3ODAxODc2Nnww&ixlib=rb-4.1.0&q=85",
  },
  {
    title: "Fonds verrouillés.\nSécurité d’abord.",
    sub: "Les paiements ne sont libérés qu’une fois ton objectif atteint. Aucune fraude possible.",
    image:
      "https://images.unsplash.com/photo-1640027659327-96f1043e4278?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAzMzl8MHwxfHNlYXJjaHwyfHxkYXJrJTIwcHJlbWl1bSUyMHRleHR1cmUlMjBnb2xkJTIwYWNjZW50fGVufDB8fHx8MTc3ODAxODc2Nnww&ixlib=rb-4.1.0&q=85",
  },
];

export default function Onboarding() {
  const router = useRouter();
  const [idx, setIdx] = useState(0);
  const listRef = useRef<FlatList>(null);

  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    if (viewableItems[0]) setIdx(viewableItems[0].index || 0);
  }).current;

  const next = () => {
    if (idx < SLIDES.length - 1) {
      listRef.current?.scrollToIndex({ index: idx + 1, animated: true });
    } else {
      router.replace("/login");
    }
  };

  return (
    <View style={styles.root} testID="onboarding-screen">
      <FlatList
        ref={listRef}
        data={SLIDES}
        keyExtractor={(_, i) => String(i)}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        renderItem={({ item }) => (
          <View style={{ width, height }}>
            <Image source={{ uri: item.image }} style={StyleSheet.absoluteFill} />
            <LinearGradient
              colors={["rgba(0,0,0,0.1)", "rgba(0,0,0,0.55)", "rgba(11,12,16,0.97)"]}
              locations={[0, 0.45, 0.95]}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.content}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.sub}>{item.sub}</Text>
            </View>
          </View>
        )}
      />
      <View style={styles.bottom} pointerEvents="box-none">
        <View style={styles.dots}>
          {SLIDES.map((_, i) => (
            <View key={i} style={[styles.dot, i === idx && styles.dotActive]} />
          ))}
        </View>
        <View style={styles.actions}>
          <TouchableOpacity
            testID="onboarding-skip"
            onPress={() => router.replace("/login")}
            style={styles.skip}
          >
            <Text style={styles.skipText}>Passer</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="onboarding-next" onPress={next} style={styles.cta} activeOpacity={0.85}>
            <Text style={styles.ctaText}>{idx === SLIDES.length - 1 ? "Commencer" : "Suivant"}</Text>
            <ArrowRight color={COLORS.textInverse} size={18} strokeWidth={2.6} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  content: { flex: 1, justifyContent: "flex-end", padding: SPACING.xl, paddingBottom: 200 },
  title: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 42, lineHeight: 46, letterSpacing: -1.5 },
  sub: { fontFamily: FONT.body, color: COLORS.textSecondary, fontSize: 16, marginTop: SPACING.md, lineHeight: 22 },
  bottom: { position: "absolute", bottom: 0, left: 0, right: 0, paddingBottom: 40, paddingHorizontal: SPACING.xl },
  dots: { flexDirection: "row", gap: 6, marginBottom: SPACING.lg, alignSelf: "flex-start" },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.25)" },
  dotActive: { backgroundColor: COLORS.primary, width: 24 },
  actions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  skip: { paddingVertical: SPACING.md, paddingHorizontal: SPACING.md },
  skipText: { fontFamily: FONT.semibold, color: COLORS.textSecondary, fontSize: 14 },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: RADIUS.pill,
  },
  ctaText: { fontFamily: FONT.bold, color: COLORS.textInverse, fontSize: 15 },
});
