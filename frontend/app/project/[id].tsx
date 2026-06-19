import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Linking,
  Share,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronLeft, Heart, Share2, MessageCircle, DollarSign, Send, Bell, Video, Users as UsersIcon, Megaphone, Radio } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../src/api";
import { COLORS, FONT, RADIUS, SPACING } from "../../src/theme";
import { TierPill, FundingProgress, TierBadge } from "../../src/components/Badges";
import { useAuth } from "../../src/auth";

const { width } = Dimensions.get("window");

export default function ProjectDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [project, setProject] = useState<any>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [comment, setComment] = useState("");
  const [posting, setPosting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [liked, setLiked] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [p, c]: any = await Promise.all([api.getProject(id as string), api.projectComments(id as string)]);
      setProject(p);
      setComments(c || []);
    } catch (e) {
      Alert.alert("Erreur", "Impossible de charger ce projet.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const onLike = () => {
    if (liked || !project) return;
    setLiked(true);
    setProject((p: any) => ({ ...p, likes: p.likes + 1, support_score: p.support_score + 1 }));
    api.interact({ project_id: project.id, type: "like" }).catch(() => {});
  };

  const onSubscribe = () => {
    if (subscribed || !project) return;
    setSubscribed(true);
    setProject((p: any) => ({ ...p, subscribers: p.subscribers + 1, support_score: p.support_score + 5 }));
    api.interact({ project_id: project.id, type: "subscribe" }).catch(() => {});
  };

  const onShare = () => {
    if (!project) return;
    setProject((p: any) => ({ ...p, shares: p.shares + 1, support_score: p.support_score + 8 }));
    api.interact({ project_id: project.id, type: "share" }).catch(() => {});
  };

  const postComment = async () => {
    if (!comment.trim() || !project) return;
    setPosting(true);
    try {
      await api.interact({ project_id: project.id, type: "comment", text: comment.trim() });
      setComment("");
      const c: any = await api.projectComments(project.id);
      setComments(c || []);
      setProject((p: any) => ({ ...p, comments_count: p.comments_count + 1, support_score: p.support_score + 2 }));
    } catch (e: any) {
      Alert.alert("Erreur", e?.message || "Impossible d’envoyer le commentaire.");
    } finally {
      setPosting(false);
    }
  };

  if (loading || !project) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={COLORS.primary} />
      </View>
    );
  }

  return (
    <View style={styles.root} testID="project-detail-screen">
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingBottom: 140 }}>
          <View style={styles.hero}>
            <Image source={{ uri: project.cover_image }} style={StyleSheet.absoluteFill} />
            <LinearGradient
              colors={["rgba(0,0,0,0.45)", "transparent", "rgba(11,12,16,0.97)"]}
              locations={[0, 0.5, 1]}
              style={StyleSheet.absoluteFill}
            />
            <SafeAreaView edges={["top"]} style={styles.heroBar}>
              <TouchableOpacity onPress={() => router.back()} testID="project-back" style={styles.backBtn}>
                <ChevronLeft color={COLORS.textPrimary} size={24} />
              </TouchableOpacity>
              <TouchableOpacity onPress={onShare} testID="project-share" style={styles.backBtn}>
                <Share2 color={COLORS.textPrimary} size={20} />
              </TouchableOpacity>
            </SafeAreaView>

            <View style={styles.heroBottom}>
              <View style={styles.tagsRow}>
                <View style={styles.domainPill}>
                  <Text style={styles.domainText}>{project.domain}</Text>
                </View>
                {project.tier_unlocked ? <TierPill tier={project.tier_unlocked} /> : null}
              </View>
              <Text style={styles.title}>{project.title}</Text>
              <Text style={styles.creator}>par {project.creator_name}</Text>
            </View>
          </View>

          <View style={styles.body}>
            {/* Funding */}
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Levée de fonds</Text>
              <FundingProgress
                raised={project.raised_amount}
                objective={project.objective_amount}
                locked={project.locked}
                isOwner={project.is_owner}
                progressPct={project.progress_pct}
                style={{ marginTop: SPACING.sm }}
              />
              <View style={{ flexDirection: "row", gap: SPACING.md, marginTop: SPACING.md }}>
                <Stat label="CP" value={Math.round(project.support_score).toString()} />
                <Stat label="Likes" value={project.likes.toString()} />
                <Stat label="Vues" value={project.views.toString()} />
                <Stat label="Abonnés" value={project.subscribers.toString()} />
              </View>

              {/* Creator-only financial dashboard link */}
              {project.is_owner && (
                <TouchableOpacity
                  testID="goto-financials"
                  style={styles.financialsBtn}
                  onPress={() => router.push(`/project/${project.id}/financials`)}
                  activeOpacity={0.85}
                >
                  <DollarSign color={COLORS.primary} size={16} />
                  <Text style={styles.financialsText}>Voir mes finances</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Tier ladder */}
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Paliers de soutien</Text>
              <View style={styles.ladder}>
                {[
                  { k: "bronze", t: 1000 },
                  { k: "silver", t: 5000 },
                  { k: "gold", t: 20000 },
                  { k: "platinum", t: 50000 },
                ].map((step) => {
                  const reached = (project.support_score || 0) >= step.t;
                  return (
                    <View key={step.k} style={styles.ladderStep}>
                      <TierBadge tier={step.k} size={36} />
                      <Text style={[styles.ladderText, reached && { color: COLORS.textPrimary }]}>{step.t}</Text>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* Funding models active on this project */}
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Modèles de financement</Text>
              <View style={styles.modelsRow}>
                {(["A", "B", "C", "D"] as const).map((m) => {
                  const active = (project.funding_models || ["D"]).includes(m);
                  return (
                    <View
                      key={m}
                      testID={`project-model-${m}`}
                      style={[styles.modelChip, active && styles.modelChipActive]}
                    >
                      <Text style={[styles.modelKey, active && { color: COLORS.primary }]}>{m}</Text>
                      <Text style={[styles.modelDesc, active && { color: COLORS.textPrimary }]}>
                        {m === "A" && "SS direct"}
                        {m === "B" && "Audience"}
                        {m === "C" && "Paliers"}
                        {m === "D" && "Hybride"}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* Description */}
            <Text style={styles.section}>À propos du projet</Text>
            <Text style={styles.desc}>{project.description}</Text>

            {/* Actions principales */}
            <View style={{ flexDirection: "row", gap: SPACING.md, marginTop: SPACING.lg }}>
              <TouchableOpacity
                testID="project-like"
                onPress={onLike}
                style={[styles.actBtn, liked && styles.actBtnActive]}
                activeOpacity={0.85}
              >
                <Heart color={liked ? COLORS.error : COLORS.textPrimary} size={18} fill={liked ? COLORS.error : "transparent"} />
                <Text style={styles.actBtnText}>{liked ? "Aimé" : "J'aime"}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="project-subscribe"
                onPress={onSubscribe}
                style={[styles.actBtn, subscribed && styles.actBtnSubscribed]}
                activeOpacity={0.85}
              >
                <Bell color={subscribed ? COLORS.primary : COLORS.textPrimary} size={18} />
                <Text style={styles.actBtnText}>{subscribed ? "Abonné" : "Suivre"}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="project-donate"
                onPress={() => router.push(`/donate/${project.id}`)}
                style={[styles.actBtn, { backgroundColor: COLORS.primary, borderColor: COLORS.primary }]}
                activeOpacity={0.85}
              >
                <DollarSign color={COLORS.textInverse} size={18} strokeWidth={2.6} />
                <Text style={[styles.actBtnText, { color: COLORS.textInverse }]}>Donner</Text>
              </TouchableOpacity>
            </View>

            {/* Boutons "fonctionnalités avancées" demandés par Crispin */}
            <Text style={styles.section}>Fonctionnalités du projet</Text>
            <View style={styles.featureGrid}>
              <FeatureBtn testID="feat-video-comment" icon={<Video color={COLORS.primary} size={20} />} label="Commentaire vidéo" sub="30s · 1min" onPress={() => Alert.alert("Commentaire vidéo", "Enregistrement vidéo activé via la caméra de ton téléphone (30s à 1 min).")} />
              <FeatureBtn testID="feat-conference" icon={<UsersIcon color={COLORS.success} size={20} />} label="Conférence" sub="Salon audio/vidéo" onPress={() => Alert.alert("Conférence du projet", "Rejoindre le salon de conférence dédié à ce projet (audio + vidéo).")} />
              <FeatureBtn testID="feat-awareness" icon={<Megaphone color={COLORS.secondary} size={20} />} label="Sensibilisation" sub="Vidéo de campagne" onPress={() => Alert.alert("Vidéo de sensibilisation", "Publie une vidéo de sensibilisation liée à ce projet. Multiples vidéos autorisées.")} />
              <FeatureBtn testID="feat-live" icon={<Radio color={COLORS.error} size={20} />} label="Live direct" sub="Illimité" onPress={() => Alert.alert("Live du projet", "Démarrer un live illimité sur ce projet.")} />
              <FeatureBtn testID="feat-view-comments" icon={<MessageCircle color={COLORS.textPrimary} size={20} />} label="Tous les commentaires" sub={`${comments.length} message(s)`} onPress={() => Alert.alert("Commentaires", `${comments.length} commentaire(s) — fais défiler la page pour les consulter et toucher un profil.`)} />
              <FeatureBtn testID="feat-investor-signal" icon={<DollarSign color={COLORS.gold} size={20} />} label="Intérêt investisseur" sub="Aucun · Faible · Fort · Rachat" onPress={() => Alert.alert("Signaler ton intérêt", "Choisis ton niveau d'intérêt pour ce projet :\n• Aucun\n• Observation\n• Intérêt fort (financement)\n• Rachat total demandé\n\ncliclook arbitre entre toi et le porteur.")} />
            </View>

            {/* Partage social */}
            <Text style={styles.section}>Partager ce projet</Text>
            <View style={styles.shareRow}>
              <ShareBtn testID="share-tiktok" label="TikTok" letter="T" color="#FE2C55" onPress={() => onSocialShare("tiktok", project)} />
              <ShareBtn testID="share-facebook" label="Facebook" letter="f" color="#1877F2" onPress={() => onSocialShare("facebook", project)} />
              <ShareBtn testID="share-instagram" label="Instagram" letter="IG" color="#E4405F" onPress={() => onSocialShare("instagram", project)} />
              <ShareBtn testID="share-whatsapp" label="WhatsApp" letter="W" color="#25D366" onPress={() => onSocialShare("whatsapp", project)} />
            </View>

            {/* Comments */}
            <Text style={styles.section}>Commentaires ({project.comments_count})</Text>

            {comments.length === 0 ? (
              <Text style={styles.empty}>Sois le premier à commenter ✨</Text>
            ) : (
              comments.map((c) => (
                <View key={c.id} style={styles.comment} testID={`comment-${c.id}`}>
                  <View style={styles.cAvatar}>
                    <Text style={styles.cAvatarText}>{(c.user_name || "?").slice(0, 1).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cName}>{c.user_name}</Text>
                    <Text style={styles.cText}>{c.text}</Text>
                  </View>
                </View>
              ))
            )}
          </View>
        </ScrollView>

        <SafeAreaView edges={["bottom"]} style={styles.commentBar}>
          <TextInput
            testID="project-comment-input"
            value={comment}
            onChangeText={setComment}
            placeholder={user ? "Écris un commentaire…" : "Connecte-toi pour commenter"}
            placeholderTextColor={COLORS.textTertiary}
            editable={!!user}
            style={styles.commentInput}
          />
          <TouchableOpacity
            testID="project-comment-send"
            style={[styles.sendBtn, (posting || !comment.trim()) && { opacity: 0.5 }]}
            onPress={postComment}
            disabled={posting || !comment.trim()}
          >
            {posting ? <ActivityIndicator color={COLORS.textInverse} /> : <Send color={COLORS.textInverse} size={18} />}
          </TouchableOpacity>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, alignItems: "flex-start" }}>
      <Text style={{ fontFamily: FONT.data, color: COLORS.textPrimary, fontSize: 16 }}>{value}</Text>
      <Text style={{ fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, marginTop: 2 }}>{label}</Text>
    </View>
  );
}

function FeatureBtn({
  icon,
  label,
  sub,
  onPress,
  testID,
}: {
  icon: React.ReactNode;
  label: string;
  sub: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <TouchableOpacity testID={testID} style={styles.featureBtn} onPress={onPress} activeOpacity={0.85}>
      <View style={styles.featureIcon}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.featureLabel} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.featureSub} numberOfLines={1}>
          {sub}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

function ShareBtn({
  label,
  color,
  onPress,
  testID,
  letter,
}: {
  label: string;
  color: string;
  onPress: () => void;
  testID?: string;
  letter?: string;
}) {
  return (
    <TouchableOpacity
      testID={testID}
      onPress={onPress}
      activeOpacity={0.85}
      style={[styles.shareBtn, { borderColor: color, backgroundColor: color + "22" }]}
    >
      <View style={[styles.shareDot, { backgroundColor: color }]}>
        <Text style={styles.shareDotText}>{letter || label.charAt(0)}</Text>
      </View>
      <Text style={styles.shareLabel} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

async function onSocialShare(network: "tiktok" | "facebook" | "instagram" | "whatsapp", project: any) {
  const shareUrl = `https://cliclook.app/project/${project.id}`;
  const title = project.title || "Projet cliclook";
  const message = `🚀 ${title} — découvre ce projet sur cliclook\n\n${shareUrl}`;
  // External deep links per platform (mobile only — fallback to native Share)
  const deepLinks: Record<string, string> = {
    tiktok: "https://www.tiktok.com/upload",
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`,
    instagram: "https://www.instagram.com/",
    whatsapp: `https://wa.me/?text=${encodeURIComponent(message)}`,
  };
  try {
    if (network === "facebook" || network === "whatsapp") {
      const url = deepLinks[network];
      const can = await Linking.canOpenURL(url);
      if (can) {
        await Linking.openURL(url);
        return;
      }
    }
    // For TikTok / Instagram (no public web share), use native sheet.
    await Share.share({ message, url: shareUrl, title }, { dialogTitle: `Partager sur ${network}` });
  } catch (e: any) {
    Alert.alert("Partage", e?.message || "Impossible de partager pour le moment.");
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  hero: { width, height: 360 },
  heroBar: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: SPACING.md, paddingTop: SPACING.sm },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.5)" },
  heroBottom: { position: "absolute", bottom: SPACING.xl, left: SPACING.lg, right: SPACING.lg },
  tagsRow: { flexDirection: "row", gap: 6, marginBottom: 8 },
  domainPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADIUS.pill, backgroundColor: COLORS.primaryMuted, borderWidth: 1, borderColor: COLORS.primary },
  domainText: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 11, letterSpacing: 0.4 },
  title: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 28, lineHeight: 32, letterSpacing: -0.5 },
  creator: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 13, marginTop: 4 },

  body: { paddingHorizontal: SPACING.lg, marginTop: SPACING.lg, gap: SPACING.lg },
  card: { padding: SPACING.md, borderRadius: RADIUS.lg, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  cardLabel: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 13, letterSpacing: 0.4 },
  ladder: { flexDirection: "row", justifyContent: "space-between", marginTop: SPACING.md },
  ladderStep: { alignItems: "center", gap: 6 },
  ladderText: { fontFamily: FONT.bold, color: COLORS.textTertiary, fontSize: 11 },
  modelsRow: { flexDirection: "row", gap: 8, marginTop: SPACING.md },
  modelChip: { flex: 1, alignItems: "center", padding: SPACING.sm, borderRadius: RADIUS.md, backgroundColor: COLORS.surfaceElevated, borderWidth: 1, borderColor: COLORS.border, opacity: 0.5 },
  modelChipActive: { opacity: 1, borderColor: COLORS.primary, backgroundColor: COLORS.primaryMuted },
  modelKey: { fontFamily: FONT.display, color: COLORS.textTertiary, fontSize: 18, letterSpacing: -0.5 },
  modelDesc: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 9, marginTop: 2 },

  section: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 16, marginTop: SPACING.md, letterSpacing: -0.3 },
  desc: { fontFamily: FONT.body, color: COLORS.textSecondary, fontSize: 14, lineHeight: 22, marginTop: 6 },

  actBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: RADIUS.pill, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  actBtnActive: { backgroundColor: "rgba(239,68,68,0.12)", borderColor: COLORS.error },
  actBtnSubscribed: { backgroundColor: COLORS.primaryMuted, borderColor: COLORS.primary },
  actBtnText: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 13 },

  empty: { fontFamily: FONT.medium, color: COLORS.textTertiary, marginTop: SPACING.md, textAlign: "center", paddingVertical: SPACING.lg },

  comment: { flexDirection: "row", gap: SPACING.md, paddingVertical: SPACING.sm, marginTop: SPACING.sm, borderTopWidth: StyleSheet.hairlineWidth, borderColor: COLORS.border },
  cAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.primary, alignItems: "center", justifyContent: "center" },
  cAvatarText: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 13 },
  cName: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 13 },
  cText: { fontFamily: FONT.body, color: COLORS.textSecondary, fontSize: 13, marginTop: 2 },

  commentBar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", padding: SPACING.md, gap: SPACING.sm, backgroundColor: COLORS.surface, borderTopWidth: 1, borderColor: COLORS.border },
  commentInput: { flex: 1, height: 44, paddingHorizontal: SPACING.md, borderRadius: RADIUS.pill, backgroundColor: COLORS.surfaceElevated, color: COLORS.textPrimary, fontFamily: FONT.medium },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.primary, alignItems: "center", justifyContent: "center" },

  featureGrid: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm, marginTop: SPACING.sm },
  featureBtn: {
    flexBasis: "48%",
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  featureIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.surfaceElevated,
  },
  featureLabel: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 12 },
  featureSub: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 10, marginTop: 2 },

  shareRow: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm, marginTop: SPACING.sm },
  shareBtn: {
    flexBasis: "48%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  shareDot: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  shareDotText: { fontFamily: FONT.bold, color: "#fff", fontSize: 10 },
  shareLabel: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 12 },

  financialsBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: SPACING.md, paddingVertical: 10, borderRadius: RADIUS.pill, borderWidth: 1, borderColor: COLORS.primary, backgroundColor: COLORS.primaryMuted },
  financialsText: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 12 },
});
