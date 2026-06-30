import React from "react";
import { View, StyleSheet, Dimensions, Text, ActivityIndicator } from "react-native";
import Pdf from "react-native-pdf";
import { WebView } from "react-native-webview";

export default function DocumentViewer({ uri, mimeType, fileName }) {
  if (mimeType === "application/pdf") {
    return (
      <Pdf source={{ uri, cache: true }} style={styles.pdf} trustAllCerts={false} activityIndicatorProps={{ size: "large" }} />
    );
  }
  if (mimeType.includes("word") || mimeType.includes("document")) {
    const officeUrl = `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(uri)}`;
    return (
      <WebView source={{ uri: officeUrl }} style={styles.webview} startInLoadingState renderLoading={() => <ActivityIndicator size="large" />} />
    );
  }
  return (
    <View style={styles.fallback}>
      <Text>📄 {fileName}</Text>
      <Text>Format non pris en charge dans l’application.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pdf: { flex: 1, width: Dimensions.get("window").width },
  webview: { flex: 1 },
  fallback: { flex: 1, justifyContent: "center", alignItems: "center", padding: 20 },
});
