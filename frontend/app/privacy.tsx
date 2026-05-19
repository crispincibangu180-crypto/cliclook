import React from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronLeft, ShieldCheck } from "lucide-react-native";
import { COLORS, FONT, RADIUS, SPACING } from "../src/theme";

const SECTIONS = [
  {
    title: "1. Données collectées",
    body:
      "cliclook collecte les informations strictement nécessaires : nom, prénom, date de naissance, lieu de naissance, pays, ville, email, photo de profil, langue préférée. Aucune donnée biométrique n'est conservée. Les coordonnées bancaires/Mobile Money sont chiffrées avant stockage (ChaCha20-Poly1305) et ne sont jamais transmises en clair.",
  },
  {
    title: "2. Confidentialité par projet (CP)",
    body:
      "Les statistiques de trafic, les ClicPoints (CP) générés et les revenus liés à une page de projet sont exclusivement visibles par le porteur de ce projet et les administrateurs autorisés. Aucun tiers — y compris d'autres utilisateurs, soutiens ou investisseurs — n'y a accès.",
  },
  {
    title: "3. Modèle économique transparent",
    body:
      "Chaque interaction monétisée d'une page projet est répartie automatiquement : 10% gouvernement (impôts), 35% opérateurs télécoms, 20% écosystème cliclook (maintenance, équipe, humanitaire, marketing), 35% directement au porteur du projet. La répartition est journalisée et auditable.",
  },
  {
    title: "4. Sécurité technique",
    body:
      "Mots de passe hachés avec bcrypt, tokens JWT 7 jours stockés via expo-secure-store, chiffrement ChaCha20-Poly1305 des données sensibles, brute-force lock (5 essais / 15 min), modération IA Claude Sonnet 4.5 pré-publication, anti-bot et device fingerprinting.",
  },
  {
    title: "5. Confirmation d'identité",
    body:
      "Toute inscription requiert la vérification de l'email par code OTP. Les fonctionnalités sensibles (retrait de fonds, certification de page, publication d'un projet professionnel) peuvent exiger une vérification d'identité supplémentaire.",
  },
  {
    title: "6. Verrouillage anti-fraude",
    body:
      "Les fonds collectés ne sont libérés au porteur QU'à condition que l'objectif du projet soit atteint. Cette règle est inscrite dans le code et ne peut pas être contournée par un administrateur. C'est ta garantie contre l'arnaque.",
  },
  {
    title: "7. Modération démocratique",
    body:
      "Une page peut être signalée pour contenu illicite, immoral ou malveillant. Si 50% ou plus de ses abonnés la signalent, elle est automatiquement supprimée. Même si la page a déjà collecté des fonds, ces fonds sont gelés et les réclamations sont rejetées.",
  },
  {
    title: "8. Partage et tiers",
    body:
      "cliclook ne vend jamais tes données à des tiers. Les partages vers Facebook, TikTok, WhatsApp et autres plateformes sont initiés par toi et n'envoient que le titre + lien public du projet (jamais tes données privées).",
  },
  {
    title: "9. Conservation et suppression",
    body:
      "Tu peux demander la suppression de ton compte à tout moment depuis le menu Profil. Tes données sont alors anonymisées sous 30 jours, sauf obligations comptables et fiscales (10 ans pour les transactions financières, comme l'exige la jurisprudence FinTech).",
  },
  {
    title: "10. Tes droits",
    body:
      "Conformément au RGPD et aux jurisprudences africaines de protection des données : droit d'accès, de rectification, de portabilité, d'opposition et d'effacement. Contact : contact@cliclook.com.",
  },
  {
    title: "11. Cookies & traceurs",
    body:
      "cliclook utilise un strict minimum de traceurs : token d'authentification (obligatoire) et préférence de langue. Aucun traceur publicitaire ou de profilage commercial n'est employé.",
  },
  {
    title: "12. Mineurs",
    body:
      "cliclook est réservé aux personnes de 13 ans et plus. Les utilisateurs de moins de 18 ans doivent avoir l'autorisation d'un parent ou tuteur pour effectuer toute transaction financière.",
  },
];

export default function Privacy() {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="privacy-screen">
      <LinearGradient colors={["rgba(230,168,65,0.15)", "transparent"]} style={styles.bg} />
      <View style={styles.headerRow}>
        <TouchableOpacity testID="privacy-back" onPress={() => router.back()} style={styles.iconBtn}>
          <ChevronLeft color={COLORS.textPrimary} size={22} />
        </TouchableOpacity>
        <Text style={styles.h1}>Politique de confidentialité</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: SPACING.lg, paddingBottom: SPACING.xxl }}>
        <View style={styles.hero}>
          <ShieldCheck color={COLORS.primary} size={32} />
          <Text style={styles.intro}>
            Ta confiance est notre fondation. Voici comment cliclook protège ta vie privée
            et garantit la transparence de tout l'écosystème.
          </Text>
        </View>

        {SECTIONS.map((s, i) => (
          <View key={i} style={styles.card} testID={`privacy-section-${i}`}>
            <Text style={styles.sectionTitle}>{s.title}</Text>
            <Text style={styles.sectionBody}>{s.body}</Text>
          </View>
        ))}

        <Text style={styles.footer}>Dernière mise à jour : Mai 2026 · v1.4 · cliclook</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  bg: { position: "absolute", top: 0, left: 0, right: 0, height: 240 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: SPACING.md },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  h1: { fontFamily: FONT.bold, color: COLORS.textPrimary, fontSize: 16, flex: 1, textAlign: "center" },

  hero: { alignItems: "center", paddingVertical: SPACING.lg, gap: 10 },
  intro: { fontFamily: FONT.body, color: COLORS.textSecondary, fontSize: 14, textAlign: "center", lineHeight: 20, paddingHorizontal: SPACING.md },

  card: { padding: SPACING.md, borderRadius: RADIUS.lg, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, marginBottom: SPACING.md },
  sectionTitle: { fontFamily: FONT.bold, color: COLORS.primary, fontSize: 14, marginBottom: SPACING.sm, letterSpacing: -0.2 },
  sectionBody: { fontFamily: FONT.body, color: COLORS.textSecondary, fontSize: 13, lineHeight: 20 },

  footer: { fontFamily: FONT.medium, color: COLORS.textTertiary, fontSize: 11, textAlign: "center", marginTop: SPACING.lg },
});
