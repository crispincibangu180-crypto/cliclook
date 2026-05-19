import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { SafeAreaView } from "react-native-safe-area-context";
import { Camera, CheckCircle, ChevronRight, ChevronLeft, ShieldCheck, FileText, X } from "lucide-react-native";
import { api } from "../../src/api";
import { COLORS, FONT, RADIUS, SPACING } from "../../src/theme";

const DOMAINS = ["Science", "Culture", "Sport", "Technologie", "Art", "Education", "Agriculture", "Sante"];
const FUNDING_MODELS = [
  { key: "A", label: "A — Conversion directe", desc: "100 pts = 0,1 USD" },
  { key: "B", label: "B — Audience (YouTube)", desc: "Vues, likes payants" },
  { key: "C", label: "C — Paliers", desc: "Bronze / Argent / Or / Platine" },
  { key: "D", label: "D — Hybride (recommandé)", desc: "Tout combiné" },
];

type DocItem = { name: string; type: string; data_url: string; size: number };

export default function Create() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [domain, setDomain] = useState<string>("Technologie");
  const [objective, setObjective] = useState("");
  const [models, setModels] = useState<string[]>(["D"]);
  const [cover, setCover] = useState<string | null>(null);
  const [documents, setDocuments] = useState<DocItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const toggleModel = (k: string) =>
    setModels((arr) => (arr.includes(k) ? arr.filter((m) => m !== k) : [...arr, k]));

  const pickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission requise", "Active l'accès aux photos pour ajouter une couverture.");
      return;
    }
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
      base64: true,
    });
    if (!r.canceled && r.assets[0]) {
      const a = r.assets[0];
      const data = a.base64 ? `data:image/jpeg;base64,${a.base64}` : a.uri;
      setCover(data);
    }
  };

  const pickDocument = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/*", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/plain"],
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (r.canceled || !r.assets?.[0]) return;
      const f = r.assets[0];
      if (f.size && f.size > 4 * 1024 * 1024) {
        Alert.alert("Fichier trop lourd", "Maximum 4 Mo par document.");
        return;
      }
      // Read as base64
      let dataUrl: string;
      try {
        const resp = await fetch(f.uri);
        const blob = await resp.blob();
        dataUrl = await new Promise<string>((res, rej) => {
          const fr = new FileReader();
          fr.onload = () => res(String(fr.result || ""));
          fr.onerror = () => rej(fr.error);
          fr.readAsDataURL(blob);
        });
      } catch (e) {
        Alert.alert("Erreur", "Impossible de lire ce fichier.");
        return;
      }
      setDocuments((arr) => [...arr, { name: f.name, type: f.mimeType || "application/octet-stream", data_url: dataUrl, size: f.size || 0 }]);
    } catch (e: any) {
      Alert.alert("Erreur", e?.message || "Impossible de sélectionner ce document.");
    }
  };

  const removeDocument = (idx: number) =>
    setDocuments((arr) => arr.filter((_, i) => i !== idx));

  const submit = async () => {
    if (!title || !description || !objective) {
      Alert.alert("Champs manquants", "Remplis le titre, la description et l’objectif.");
      return;
    }
    const obj = parseFloat(objective);
    if (isNaN(obj) || obj <= 0) {
      Alert.alert("Objectif invalide", "Entre un montant en USD supérieur à 0.");
      return;
    }
    setSubmitting(true);
    try {
      const r: any = await api.createProject({
        title,
        description,
        domain,
        objective_amount: obj,
        funding_models: models.length ? models : ["D"],
        cover_image: cover,
        documents: documents.length ? documents : undefined,
      });
      Alert.alert("Projet publié 🎉", `« ${r.title} » est en ligne et modéré: ${r.moderation_status}`);
      reset();
      router.replace("/(tabs)");
    } catch (e: any) {
      Alert.alert("Erreur", e?.message || "Impossible de publier ce projet.");
    } finally {
      setSubmitting(false);
    }
  };

  const reset = () => {
    setStep(0);
    setTitle("");
    setDescription("");
    setDomain("Technologie");
    setObjective("");
    setModels(["D"]);
    setCover(null);
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="create-screen">
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: SPACING.lg, paddingBottom: 200 }}>
          <View style={styles.header}>
            <Text style={styles.h1}>Nouveau projet</Text>
            <Text style={styles.sub}>Étape {step + 1} sur 3</Text>
          </View>

          <View style={styles.steps}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={[styles.stepDot, i <= step && styles.stepDotActive]} />
            ))}
          </View>

          {step === 0 && (
            <View>
              <Text style={styles.label}>Titre du projet</Text>
              <TextInput
                testID="create-title"
                value={title}
                onChangeText={setTitle}
                placeholder="Ex: Cartographie géologique Kivu"
                placeholderTextColor={COLORS.textTertiary}
                style={styles.input}
              />

              <Text style={[styles.label, { marginTop: SPACING.lg }]}>Description</Text>
              <TextInput
                testID="create-description"
                value={description}
                onChangeText={setDescription}
                placeholder="Explique ton idée, ton équipe, ton impact…"
                placeholderTextColor={COLORS.textTertiary}
                style={[styles.input, styles.textarea]}
                multiline
                numberOfLines={6}
              />

              <Text style={[styles.label, { marginTop: SPACING.lg }]}>Domaine</Text>
              <View style={styles.chipRow}>
                {DOMAINS.map((d) => {
                  const active = domain === d;
                  return (
                    <TouchableOpacity
                      key={d}
                      testID={`create-domain-${d}`}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => setDomain(d)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{d}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {step === 1 && (
            <View>
              <Text style={styles.label}>Image de couverture</Text>
              <TouchableOpacity testID="create-pick-cover" style={styles.imgPick} onPress={pickImage} activeOpacity={0.8}>
                {cover ? (
                  <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} />
                ) : (
                  <View style={{ alignItems: "center", gap: 8 }}>
                    <Camera color={COLORS.textSecondary} size={28} />
                    <Text style={styles.imgPickText}>Toucher pour choisir une image</Text>
                  </View>
                )}
              </TouchableOpacity>

              <Text style={[styles.label, { marginTop: SPACING.lg }]}>Objectif (USD)</Text>
              <TextInput
                testID="create-objective"
                value={objective}
                onChangeText={setObjective}
                placeholder="5000"
                placeholderTextColor={COLORS.textTertiary}
                keyboardType="numeric"
                style={styles.input}
              />

              <Text style={[styles.label, { marginTop: SPACING.lg }]}>Documents (PDF, DOC, images…)</Text>
              <Text style={styles.help}>Ajoute jusqu'à 5 documents (max 4 Mo chacun)</Text>
              {documents.map((d, i) => (
                <View key={i} style={styles.docRow} testID={`create-doc-${i}`}>
                  <FileText color={COLORS.primary} size={16} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.docName} numberOfLines={1}>{d.name}</Text>
                    <Text style={styles.docMeta}>{(d.size / 1024).toFixed(0)} Ko · {d.type.split("/").pop()}</Text>
                  </View>
                  <TouchableOpacity testID={`create-doc-remove-${i}`} onPress={() => removeDocument(i)} hitSlop={8}>
                    <X color={COLORS.error} size={16} />
                  </TouchableOpacity>
                </View>
              ))}
              {documents.length < 5 ? (
                <TouchableOpacity testID="create-pick-doc" style={styles.docPick} onPress={pickDocument} activeOpacity={0.85}>
                  <FileText color={COLORS.textSecondary} size={18} />
                  <Text style={styles.docPickText}>+ Ajouter un document</Text>
                </TouchableOpacity>
              ) : null}

              <View style={styles.lockNotice}>
                <ShieldCheck color={COLORS.success} size={14} />
                <Text style={styles.lockNoticeText}>
                  Les fonds sont verrouillés tant que ton objectif n'est pas atteint. Sécurité maximale.
                </Text>
              </View>
            </View>
          )}

          {step === 2 && (
            <View>
              <Text style={styles.label}>Modèles de financement</Text>
              <Text style={styles.help}>
                Tu peux activer plusieurs modèles. Le hybride D combine tout.
              </Text>
              <View style={{ marginTop: SPACING.md, gap: 10 }}>
                {FUNDING_MODELS.map((m) => {
                  const active = models.includes(m.key);
                  return (
                    <TouchableOpacity
                      key={m.key}
                      testID={`create-model-${m.key}`}
                      style={[styles.modelCard, active && styles.modelCardActive]}
                      onPress={() => toggleModel(m.key)}
                      activeOpacity={0.85}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.modelTitle, active && { color: COLORS.primary }]}>{m.label}</Text>
                        <Text style={styles.modelDesc}>{m.desc}</Text>
                      </View>
                      {active ? <CheckCircle color={COLORS.primary} size={22} /> : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          <View style={{ flexDirection: "row", gap: SPACING.md, marginTop: SPACING.xl }}>
            {step > 0 ? (
              <TouchableOpacity testID="create-prev" style={styles.secBtn} onPress={() => setStep(step - 1)}>
                <ChevronLeft color={COLORS.textPrimary} size={18} />
                <Text style={styles.secText}>Précédent</Text>
              </TouchableOpacity>
            ) : (
              <View style={{ flex: 1 }} />
            )}
            {step < 2 ? (
              <TouchableOpacity testID="create-next" style={styles.cta} onPress={() => setStep(step + 1)}>
                <Text style={styles.ctaText}>Continuer</Text>
                <ChevronRight color={COLORS.textInverse} size={18} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                testID="create-submit"
                style={[styles.cta, submitting && { opacity: 0.7 }]}
                onPress={submit}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator color={COLORS.textInverse} />
                ) : (
                  <>
                    <Text style={styles.ctaText}>Publier</Text>
                    <CheckCircle color={COLORS.textInverse} size={18} />
                  </>
                )}
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  header: { marginBottom: SPACING.md },
  h1: { fontFamily: FONT.display, color: COLORS.textPrimary, fontSize: 30, letterSpacing: -1 },
  sub: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 13, marginTop: 4 },
  steps: { flexDirection: "row", gap: 6, marginBottom: SPACING.lg },
  stepDot: { flex: 1, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.08)" },
  stepDotActive: { backgroundColor: COLORS.primary },

  label: { fontFamily: FONT.semibold, color: COLORS.textSecondary, fontSize: 12, letterSpacing: 1, textTransform: "uppercase" },
  help: { fontFamily: FONT.body, color: COLORS.textTertiary, fontSize: 12, marginTop: 4 },
  input: {
    marginTop: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    color: COLORS.textPrimary,
    fontFamily: FONT.medium,
    fontSize: 15,
  },
  textarea: { minHeight: 110, textAlignVertical: "top" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.primaryMuted, borderColor: COLORS.primary },
  chipText: { fontFamily: FONT.semibold, color: COLORS.textSecondary, fontSize: 13 },
  chipTextActive: { color: COLORS.primary },

  imgPick: {
    marginTop: 8,
    height: 180,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: "dashed",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  imgPickText: { fontFamily: FONT.medium, color: COLORS.textSecondary, fontSize: 13 },
  docRow: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, padding: SPACING.sm, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, marginTop: 6 },
  docName: { fontFamily: FONT.semibold, color: COLORS.textPrimary, fontSize: 12 },
  docMeta: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 10, marginTop: 1 },
  docPick: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 8, paddingVertical: 12, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderStyle: "dashed" },
  docPickText: { fontFamily: FONT.semibold, color: COLORS.textSecondary, fontSize: 13 },

  lockNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
    padding: 12,
    borderRadius: RADIUS.md,
    backgroundColor: "rgba(34,197,94,0.1)",
    borderWidth: 1,
    borderColor: "rgba(34,197,94,0.25)",
  },
  lockNoticeText: { flex: 1, fontFamily: FONT.medium, color: COLORS.success, fontSize: 12 },

  modelCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modelCardActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primaryMuted },
  modelTitle: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 14 },
  modelDesc: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 12, marginTop: 2 },

  cta: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: COLORS.primary,
    height: 52,
    borderRadius: RADIUS.pill,
  },
  ctaText: { fontFamily: FONT.bold, color: COLORS.textInverse, fontSize: 14 },
  secBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: SPACING.lg,
    height: 52,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  secText: { fontFamily: FONT.semibold, color: COLORS.textPrimary, fontSize: 14 },
});
