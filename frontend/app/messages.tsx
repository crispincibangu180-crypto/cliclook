import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft, MessageCircle } from "lucide-react-native";
import { api } from "../src/api";
import { COLORS, FONT, SPACING } from "../src/theme";

type Thread = {
  peer: { id: string; name: string; picture?: string | null };
  last_message: { text: string; created_at: string; read: boolean; from_user_id: string; to_user_id: string };
};

export default function MessagesInbox() {
  const router = useRouter();
  const [items, setItems] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const r: any = await api.inbox();
      setItems(r.threads || []);
    } catch (e: any) {
      console.warn(e?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <SafeAreaView style={styles.root} testID="messages-screen">
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} testID="messages-back">
          <ChevronLeft color={COLORS.textPrimary} size={26} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Messages</Text>
        <View style={{ width: 26 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.primary} />
        </View>
      ) : items.length === 0 ? (
        <View style={styles.center}>
          <MessageCircle color={COLORS.textTertiary} size={48} />
          <Text style={styles.emptyTitle}>Aucun message pour l'instant</Text>
          <Text style={styles.emptySub}>Démarre une conversation avec un créateur ou un soutien.</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(t) => t.peer.id}
          renderItem={({ item }) => <ThreadRow item={item} />}
          contentContainerStyle={{ padding: SPACING.lg }}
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
        />
      )}
    </SafeAreaView>
  );
}

function ThreadRow({ item }: { item: Thread }) {
  const router = useRouter();
  const last = item.last_message;
  const isUnread = !last.read && last.to_user_id === last.to_user_id; // recipient view
  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.85}
      onPress={() => router.push({ pathname: "/dm/[id]", params: { id: item.peer.id, name: item.peer.name } })}
    >
      {item.peer.picture ? (
        <Image source={{ uri: item.peer.picture }} style={styles.avatar} />
      ) : (
        <View style={[styles.avatar, styles.avatarFallback]}>
          <Text style={styles.avatarLetter}>{(item.peer.name || "?").charAt(0).toUpperCase()}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={styles.peerName} numberOfLines={1}>{item.peer.name}</Text>
        <Text style={[styles.lastMsg, isUnread && { color: COLORS.textPrimary, fontFamily: FONT.semibold }]} numberOfLines={1}>
          {last.text}
        </Text>
      </View>
      {isUnread && <View style={styles.unreadDot} />}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: SPACING.lg, borderBottomWidth: 1, borderColor: COLORS.border },
  headerTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 17 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: SPACING.xl },
  emptyTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 16, marginTop: SPACING.md },
  emptySub: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 13, textAlign: "center", marginTop: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.md, paddingVertical: SPACING.md },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: COLORS.surfaceElevated },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  avatarLetter: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 18 },
  peerName: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 14 },
  lastMsg: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 12, marginTop: 4 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.primary },
});
