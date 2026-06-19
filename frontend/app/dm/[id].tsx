import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, Send } from "lucide-react-native";
import { api } from "../../src/api";
import { useAuth } from "../../src/auth";
import { COLORS, FONT, RADIUS, SPACING } from "../../src/theme";

export default function DM() {
  const router = useRouter();
  const { id, name } = useLocalSearchParams<{ id?: string; name?: string }>();
  const peerId = (id as string) || "";
  const peerName = (name as string) || "Utilisateur";
  const { user } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const listRef = useRef<FlatList>(null);

  const load = useCallback(async () => {
    try {
      const r: any = await api.thread(peerId);
      setItems(r.items || []);
    } catch (e: any) {
      console.warn(e?.message);
    } finally {
      setLoading(false);
    }
  }, [peerId]);

  useEffect(() => {
    if (peerId) load();
  }, [peerId, load]);

  const send = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    try {
      const m: any = await api.sendMessage(peerId, t);
      setItems((prev) => [...prev, m]);
      setText("");
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
    } catch (e: any) {
      console.warn(e?.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} testID="dm-screen">
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} testID="dm-back">
          <ChevronLeft color={COLORS.textPrimary} size={26} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{peerName}</Text>
        <View style={{ width: 26 }} />
      </View>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        {loading ? (
          <View style={styles.center}><ActivityIndicator color={COLORS.primary} /></View>
        ) : (
          <FlatList
            ref={listRef}
            data={items}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ padding: SPACING.lg, gap: 8 }}
            renderItem={({ item }) => {
              const mine = item.from_user_id === user?.id;
              return (
                <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheir]}>
                  <Text style={[styles.bubbleText, mine && { color: COLORS.textInverse }]}>{item.text}</Text>
                </View>
              );
            }}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={
              <View style={styles.center}>
                <Text style={styles.empty}>Démarre la conversation avec {peerName} 👋</Text>
              </View>
            }
          />
        )}
        <View style={styles.inputRow}>
          <TextInput
            testID="dm-input"
            value={text}
            onChangeText={setText}
            placeholder="Écris un message…"
            placeholderTextColor={COLORS.textTertiary}
            style={styles.input}
            multiline
            maxLength={1000}
          />
          <TouchableOpacity testID="dm-send" style={styles.sendBtn} onPress={send} disabled={!text.trim() || sending}>
            <Send color={COLORS.textInverse} size={18} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: SPACING.lg, borderBottomWidth: 1, borderColor: COLORS.border },
  headerTitle: { flex: 1, textAlign: "center", fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 16 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: SPACING.xl },
  empty: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 13, textAlign: "center" },
  bubble: { maxWidth: "80%", padding: SPACING.sm, paddingHorizontal: SPACING.md, borderRadius: RADIUS.md },
  bubbleMine: { alignSelf: "flex-end", backgroundColor: COLORS.primary },
  bubbleTheir: { alignSelf: "flex-start", backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  bubbleText: { fontFamily: FONT.medium, color: COLORS.textPrimary, fontSize: 14, lineHeight: 19 },
  inputRow: { flexDirection: "row", alignItems: "flex-end", padding: SPACING.md, gap: SPACING.sm, borderTopWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface },
  input: { flex: 1, maxHeight: 120, minHeight: 44, padding: SPACING.sm, borderRadius: RADIUS.md, backgroundColor: COLORS.surfaceElevated, color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 14 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.primary, alignItems: "center", justifyContent: "center" },
});
