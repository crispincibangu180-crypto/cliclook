import React from "react";
import { View, Image, StyleSheet, Text } from "react-native";
import { COLORS, FONT } from "../theme";

const LOGO_URL =
  "https://customer-assets.emergentagent.com/job_compliance-hub-666/artifacts/2gxs5t7v_ChatGPT%20Image%209%20mai%202026%2C%2018_28_10.png";

/**
 * cliclook official brand mark — blue & yellow "CL" on navy with the
 * Congolese flag accent (founder: Crispin Cibangu).
 */
export function Logo({ size = 64, radius }: { size?: number; radius?: number }) {
  const r = radius ?? Math.max(8, size * 0.22);
  return (
    <View style={[styles.wrap, { width: size, height: size, borderRadius: r }]}>
      <Image
        source={{ uri: LOGO_URL }}
        style={[styles.img, { width: size, height: size, borderRadius: r }]}
        resizeMode="cover"
      />
    </View>
  );
}

export function WordMark({ size = 22 }: { size?: number }) {
  return (
    <View style={styles.row}>
      <Logo size={size + 8} />
      <Text style={[styles.brand, { fontSize: size }]}>cliclook</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  img: { backgroundColor: "#0E1A40" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  brand: { fontFamily: FONT.display, color: COLORS.textPrimary, letterSpacing: -0.8 },
});
