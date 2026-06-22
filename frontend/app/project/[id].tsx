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
import { ChevronLeft, Heart, Share2, MessageCircle, DollarSign, Send, Bell, Video, Users as UsersIcon, Megaphone, Radio, FileText, Image as ImageIcon, Activity as ActivityIcon, BarChart3, Info, Plus, ExternalLink, Trash2 } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as WebBrowser from "expo-web-browser";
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
  const [activeTab, setActiveTab] = useState<"about" | "docs" | "videos" | "images" | "activity" | "stats">("about");
  const [activities, setActivities] = useState<any[]>([]);
  const [interactions30d, setInteractions30d] = useState<Record<string, number>>({});
  const [media, setMedia] = useState<{ images: any[]; videos: any[]; documents: any[] }>({ images: [], videos: [], documents: [] });
  const [mediaLoading, setMediaLoading] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<null | "image" | "video" | "document">(null);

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

  const loadActivities = useCallback(async () => {
    if (!id) return;
    try {
      const r: any = await api.projectActivities(id as string);
      setActivities(r.events || []);
      setInteractions30d(r.interactions_30d || {});
    } catch {}
  }, [id]);

  const loadMedia = useCallback(async () => {
    if (!id) return;
    setMediaLoading(true);
    try {
      const r: any = await api.projectMedia(id as string);
      setMedia({ images: r.images || [], videos: r.videos || [], documents: r.documents || [] });
    } catch {} finally {
      setMediaLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!project) return;
    if (activeTab === "activity" || activeTab === "stats") loadActivities();
    if (activeTab === "docs" || activeTab === "videos" || activeTab === "images") loadMedia();
  }, [activeTab, project, loadActivities, loadMedia]);

  const startConference = async () => {
    if (!project) return;
    const room = `cliclook-${project.id}`.replace(/[^a-zA-Z0-9-]/g, "");
    const url = `https://meet.jit.si/${room}#config.subject=%22${encodeURIComponent(project.title)}%22`;
    try {
      await WebBrowser.openBrowserAsync(url);
    } catch {
      Linking.openURL(url);
    }
  };

  const pickAndUpload = async (kind: "image" | "video" | "document") => {
    if (!project?.is_owner) {
      Alert.alert("Réservé au créateur", "Seul le créateur du projet peut ajouter des médias.");
      return;
    }
    try {
      let dataUrl: string | null = null;
      let label: string | undefined;
      if (kind === "document") {
        const res = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "text/plain", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], copyToCacheDirectory: true });
        if (res.canceled || !res.assets?.[0]) return;
        const file = res.assets[0];
        label = file.name;
        const resp = await fetch(file.uri);
        const blob = await resp.blob();
        if (blob.size > 3_000_000) {
          Alert.alert("Fichier trop volumineux", "Max 3 Mo pour cette version.");
          return;
        }
        dataUrl = await new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(fr.result as string);
          fr.onerror = reject;
          fr.readAsDataURL(blob);
        });
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert("Permission requise", "Active l'accès aux médias pour publier.");
          return;
        }
        const res = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: kind === "video" ? ImagePicker.MediaTypeOptions.Videos : ImagePicker.MediaTypeOptions.Images,
          base64: true,
          quality: 0.7,
          videoMaxDuration: 60,
        });
        if (res.canceled || !res.assets?.[0]) return;
        const a = res.assets[0];
        if (kind === "image") {
          dataUrl = a.base64 ? `data:image/jpeg;base64,${a.base64}` : a.uri;
        } else {
          // For videos on web we just keep the URI; on native we need base64 but file size becomes huge.
          dataUrl = a.uri;
        }
        label = a.fileName || (kind === "video" ? "Vidéo" : "Image");
      }
      if (!dataUrl) return;
      setUploadingKind(kind);
      await api.addProjectMedia(project.id, { url: dataUrl, kind, label });
      await loadMedia();
      // refresh counts on the project doc
      const fresh: any = await api.getProject(project.id);
      setProject(fresh);
    } catch (e: any) {
      Alert.alert("Erreur upload", e?.message || "Impossible d'ajouter ce média.");
    } finally {
      setUploadingKind(null);
    }
  };

  const removeMedia = async (item_id: string) => {
    if (!project) return;
    try {
      await api.deleteProjectMedia(project.id, item_id);
      await loadMedia();
      const fresh: any = await api.getProject(project.id);
      setProject(fresh);
    } catch (e: any) {
      Alert.alert("Erreur", e?.message || "Suppression impossible");
    }
  };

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

            {/* TAB BAR — comprehension du projet */}
            <View style={styles.tabBar}>
              {[
                { key: "about", label: "À propos", icon: <Info color={activeTab === "about" ? COLORS.primary : COLORS.textTertiary} size={16} /> },
                { key: "docs", label: `Docs ${project.documents_count > 0 ? `(${project.documents_count})` : ""}`, icon: <FileText color={activeTab === "docs" ? COLORS.primary : COLORS.textTertiary} size={16} /> },
                { key: "videos", label: `Vidéos ${project.videos_count > 0 ? `(${project.videos_count})` : ""}`, icon: <Video color={activeTab === "videos" ? COLORS.primary : COLORS.textTertiary} size={16} /> },
                { key: "images", label: `Images ${project.images_count > 0 ? `(${project.images_count})` : ""}`, icon: <ImageIcon color={activeTab === "images" ? COLORS.primary : COLORS.textTertiary} size={16} /> },
                { key: "activity", label: "Activités", icon: <ActivityIcon color={activeTab === "activity" ? COLORS.primary : COLORS.textTertiary} size={16} /> },
                { key: "stats", label: "Interactions", icon: <BarChart3 color={activeTab === "stats" ? COLORS.primary : COLORS.textTertiary} size={16} /> },
              ].map((t) => (
                <TouchableOpacity
                  key={t.key}
                  testID={`tab-${t.key}`}
                  style={[styles.tabBtn, activeTab === t.key && styles.tabBtnActive]}
                  onPress={() => setActiveTab(t.key as any)}
                  activeOpacity={0.85}
                >
                  {t.icon}
                  <Text style={[styles.tabLabel, activeTab === t.key && styles.tabLabelActive]} numberOfLines={1}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* TAB CONTENT */}
            {activeTab === "about" && (
              <View>
                <Text style={styles.tabSectionTitle}>Description</Text>
                <Text style={styles.desc}>{project.description}</Text>

                {/* Actions principales — toujours visibles dans À propos */}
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

                <Text style={styles.tabSectionTitle}>Fonctionnalités du projet</Text>
                <View style={styles.featureGrid}>
                  <FeatureBtn testID="feat-conference" icon={<UsersIcon color={COLORS.success} size={20} />} label="Conférence vidéo" sub="Jitsi Meet · Salon dédié" onPress={startConference} />
                  <FeatureBtn testID="feat-video-comment" icon={<Video color={COLORS.primary} size={20} />} label="Commentaire vidéo" sub="30s · 1min" onPress={() => pickAndUpload("video")} />
                  <FeatureBtn testID="feat-awareness" icon={<Megaphone color={COLORS.secondary} size={20} />} label="Sensibilisation" sub="Vidéo campagne" onPress={() => pickAndUpload("video")} />
                  <FeatureBtn testID="feat-live" icon={<Radio color={COLORS.error} size={20} />} label="Live direct" sub="Illimité" onPress={startConference} />
                  <FeatureBtn testID="feat-add-doc" icon={<FileText color={COLORS.gold} size={20} />} label="Document projet" sub="PDF · Word · Texte" onPress={() => pickAndUpload("document")} />
                  <FeatureBtn testID="feat-add-image" icon={<ImageIcon color={COLORS.gold} size={20} />} label="Ajouter image" sub="Photo / illustration" onPress={() => pickAndUpload("image")} />
                </View>

                <Text style={styles.tabSectionTitle}>Partager ce projet</Text>
                <View style={styles.shareRow}>
                  <ShareBtn testID="share-tiktok" label="TikTok" letter="T" color="#FE2C55" onPress={() => onSocialShare("tiktok", project)} />
                  <ShareBtn testID="share-facebook" label="Facebook" letter="f" color="#1877F2" onPress={() => onSocialShare("facebook", project)} />
                  <ShareBtn testID="share-instagram" label="Instagram" letter="IG" color="#E4405F" onPress={() => onSocialShare("instagram", project)} />
                  <ShareBtn testID="share-whatsapp" label="WhatsApp" letter="W" color="#25D366" onPress={() => onSocialShare("whatsapp", project)} />
                </View>
              </View>
            )}

            {activeTab === "docs" && (
              <View>
                <View style={styles.tabHeaderRow}>
                  <Text style={styles.tabSectionTitle}>Documents projet</Text>
                  {project.is_owner && (
                    <TouchableOpacity testID="add-doc" style={styles.addBtn} onPress={() => pickAndUpload("document")} disabled={uploadingKind === "document"}>
                      {uploadingKind === "document" ? <ActivityIndicator color={COLORS.textInverse} size="small" /> : <><Plus color={COLORS.textInverse} size={14} /><Text style={styles.addBtnText}>Ajouter</Text></>}
                    </TouchableOpacity>
                  )}
                </View>
                {mediaLoading ? <ActivityIndicator color={COLORS.primary} style={{ marginTop: 12 }} /> : media.documents.length === 0 ? (
                  <Text style={styles.empty}>Aucun document publié{project.is_owner ? " — ajoute le business plan, étude de marché, etc." : ""}</Text>
                ) : (
                  media.documents.map((d, i) => <MediaRow key={d.id || i} item={d} icon={<FileText color={COLORS.gold} size={20} />} canDelete={project.is_owner} onDelete={() => removeMedia(d.id)} />)
                )}
              </View>
            )}

            {activeTab === "videos" && (
              <View>
                <View style={styles.tabHeaderRow}>
                  <Text style={styles.tabSectionTitle}>Vidéos publiées</Text>
                  {project.is_owner && (
                    <TouchableOpacity testID="add-video" style={styles.addBtn} onPress={() => pickAndUpload("video")} disabled={uploadingKind === "video"}>
                      {uploadingKind === "video" ? <ActivityIndicator color={COLORS.textInverse} size="small" /> : <><Plus color={COLORS.textInverse} size={14} /><Text style={styles.addBtnText}>Ajouter</Text></>}
                    </TouchableOpacity>
                  )}
                </View>
                {mediaLoading ? <ActivityIndicator color={COLORS.primary} style={{ marginTop: 12 }} /> : media.videos.length === 0 ? (
                  <Text style={styles.empty}>Aucune vidéo publiée{project.is_owner ? " — sensibilisation, démo, témoignages…" : ""}</Text>
                ) : (
                  media.videos.map((v, i) => <MediaRow key={v.id || i} item={v} icon={<Video color={COLORS.primary} size={20} />} canDelete={project.is_owner} onDelete={() => removeMedia(v.id)} />)
                )}
              </View>
            )}

            {activeTab === "images" && (
              <View>
                <View style={styles.tabHeaderRow}>
                  <Text style={styles.tabSectionTitle}>Galerie images</Text>
                  {project.is_owner && (
                    <TouchableOpacity testID="add-image" style={styles.addBtn} onPress={() => pickAndUpload("image")} disabled={uploadingKind === "image"}>
                      {uploadingKind === "image" ? <ActivityIndicator color={COLORS.textInverse} size="small" /> : <><Plus color={COLORS.textInverse} size={14} /><Text style={styles.addBtnText}>Ajouter</Text></>}
                    </TouchableOpacity>
                  )}
                </View>
                {mediaLoading ? <ActivityIndicator color={COLORS.primary} style={{ marginTop: 12 }} /> : media.images.length === 0 ? (
                  <Text style={styles.empty}>Aucune image publiée.</Text>
                ) : (
                  <View style={styles.imagesGrid}>
                    {media.images.map((img, i) => (
                      <View key={img.id || i} style={styles.imageCell}>
                        <Image source={{ uri: img.url }} style={styles.imageThumb} />
                        {img.label && <Text style={styles.imageCaption} numberOfLines={1}>{img.label}</Text>}
                        {project.is_owner && img.id && (
                          <TouchableOpacity style={styles.imageDelete} onPress={() => removeMedia(img.id)}>
                            <Trash2 color={COLORS.textInverse} size={12} />
                          </TouchableOpacity>
                        )}
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}

            {activeTab === "activity" && (
              <View>
                <Text style={styles.tabSectionTitle}>Activités du projet</Text>
                {activities.length === 0 ? (
                  <Text style={styles.empty}>Pas encore d'activités enregistrées.</Text>
                ) : (
                  activities.map((evt, i) => (
                    <View key={evt.id || i} style={styles.eventRow}>
                      <Text style={styles.eventIcon}>{evt.icon}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.eventTitle}>{evt.title}</Text>
                        {!!evt.subtitle && <Text style={styles.eventSub} numberOfLines={2}>{evt.subtitle}</Text>}
                        {!!evt.at && <Text style={styles.eventTime}>{new Date(evt.at).toLocaleString("fr")}</Text>}
                      </View>
                    </View>
                  ))
                )}
              </View>
            )}

            {activeTab === "stats" && (
              <View>
                <Text style={styles.tabSectionTitle}>Interactions enregistrées</Text>
                <View style={styles.statsGrid}>
                  <StatCard label="Likes (total)" value={project.likes} color={COLORS.error} />
                  <StatCard label="Commentaires" value={project.comments_count} color={COLORS.primary} />
                  <StatCard label="Partages" value={project.shares} color={COLORS.secondary} />
                  <StatCard label="Abonnés" value={project.subscribers} color={COLORS.gold} />
                  <StatCard label="Vues" value={project.views} color={COLORS.success} />
                  <StatCard label="CP cumulés" value={Math.round(project.support_score || 0)} color="#0EA5A4" />
                </View>
                <Text style={[styles.tabSectionTitle, { marginTop: SPACING.lg }]}>Derniers 30 jours</Text>
                <View style={styles.statsGrid}>
                  {Object.keys(interactions30d).length === 0 ? (
                    <Text style={styles.empty}>Aucune interaction sur les 30 derniers jours.</Text>
                  ) : (
                    Object.entries(interactions30d).map(([k, v]) => (
                      <StatCard key={k} label={k} value={v as number} color={COLORS.primary} />
                    ))
                  )}
                </View>
              </View>
            )}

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

function StatCard({ label, value, color }: { label: string; value: number | string; color: string }) {
  return (
    <View style={[styles.statCard, { borderLeftColor: color }]}>
      <Text style={styles.statCardValue}>{typeof value === "number" ? value.toLocaleString() : value}</Text>
      <Text style={styles.statCardLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function MediaRow({ item, icon, canDelete, onDelete }: { item: any; icon: React.ReactNode; canDelete?: boolean; onDelete?: () => void }) {
  const openItem = async () => {
    if (!item.url) return;
    try {
      if (item.url.startsWith("data:")) {
        // base64 — open in WebBrowser if HTTP, else show alert (cannot navigate to data: URL directly)
        Alert.alert("Aperçu", item.label || "Document", [{ text: "OK" }]);
        return;
      }
      await WebBrowser.openBrowserAsync(item.url);
    } catch {
      Linking.openURL(item.url);
    }
  };
  return (
    <View style={styles.mediaRow}>
      <View style={styles.mediaIcon}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.mediaLabel} numberOfLines={1}>{item.label || "Sans titre"}</Text>
        {!!item.uploaded_at && <Text style={styles.mediaDate}>{new Date(item.uploaded_at).toLocaleDateString("fr")}</Text>}
      </View>
      <TouchableOpacity onPress={openItem} style={styles.mediaOpen}>
        <ExternalLink color={COLORS.primary} size={16} />
      </TouchableOpacity>
      {canDelete && onDelete && (
        <TouchableOpacity onPress={onDelete} style={styles.mediaDelete}>
          <Trash2 color={COLORS.error} size={16} />
        </TouchableOpacity>
      )}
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

  // Tab navigation
  tabBar: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: SPACING.lg, padding: 4, backgroundColor: COLORS.surface, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.border },
  tabBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 8, borderRadius: RADIUS.sm, flexGrow: 1 },
  tabBtnActive: { backgroundColor: COLORS.primaryMuted },
  tabLabel: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11 },
  tabLabelActive: { color: COLORS.primary, fontFamily: FONT.bold },
  tabSectionTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 16, marginTop: SPACING.lg, marginBottom: SPACING.sm },
  tabHeaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: SPACING.lg },

  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: SPACING.md, paddingVertical: 8, borderRadius: RADIUS.pill, backgroundColor: COLORS.primary },
  addBtnText: { fontFamily: FONT.bold, color: COLORS.textInverse, fontSize: 12 },

  // Media row (docs / videos list)
  mediaRow: { flexDirection: "row", alignItems: "center", gap: SPACING.md, paddingVertical: 10, paddingHorizontal: SPACING.sm, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, marginBottom: 6 },
  mediaIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.surfaceElevated, alignItems: "center", justifyContent: "center" },
  mediaLabel: { fontFamily: FONT.semibold, color: COLORS.textPrimary, fontSize: 13 },
  mediaDate: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 10, marginTop: 2 },
  mediaOpen: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.primaryMuted },
  mediaDelete: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(239,68,68,0.12)", marginLeft: 6 },

  // Images grid
  imagesGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  imageCell: { flexBasis: "31%", flexGrow: 1, position: "relative" },
  imageThumb: { width: "100%", aspectRatio: 1, borderRadius: RADIUS.sm, backgroundColor: COLORS.surfaceElevated },
  imageCaption: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 10, marginTop: 4 },
  imageDelete: { position: "absolute", top: 4, right: 4, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.6)" },

  // Activity events
  eventRow: { flexDirection: "row", gap: SPACING.md, paddingVertical: 10, borderBottomWidth: 1, borderColor: COLORS.border },
  eventIcon: { fontSize: 20 },
  eventTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 13 },
  eventSub: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  eventTime: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 10, marginTop: 4 },

  // Stats grid
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  statCard: { flexBasis: "48%", flexGrow: 1, padding: SPACING.sm, paddingLeft: SPACING.md, borderRadius: RADIUS.sm, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderLeftWidth: 4 },
  statCardValue: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 22 },
  statCardLabel: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, marginTop: 2, textTransform: "capitalize" },
});
