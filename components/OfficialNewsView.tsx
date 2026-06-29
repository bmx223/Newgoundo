/**
 * Vue intégrable des actualités officielles du Ministère (securite.gouv.ml),
 * en « mode lecture » : on n'altère pas le texte, on améliore seulement la mise
 * en forme (typographie, images responsives, retrait du menu/pied/cookies) et on
 * applique les couleurs du thème GOUNDO. Conçue pour remplir l'espace disponible.
 */
import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, ActivityIndicator, Linking, Platform } from 'react-native';
import { WebView } from 'react-native-webview';
import { spacing, radius, useTheme, Palette, Typography } from '../theme';

export const OFFICIAL_NEWS_URL = 'https://securite.gouv.ml/actualites';

export function OfficialNewsView({ url }: { url?: string }) {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const webRef = useRef<WebView>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const target = url || OFFICIAL_NEWS_URL;
  const openExternally = () => Linking.openURL(target).catch(() => {});

  const readerJs = useMemo(
    () => `
    (function() {
      try {
        var vp = document.querySelector('meta[name=viewport]');
        if (!vp) { vp = document.createElement('meta'); vp.name = 'viewport'; document.head.appendChild(vp); }
        vp.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=5');
        var css = document.createElement('style');
        css.innerHTML = ${JSON.stringify(`
          html, body { background: ${colors.background} !important; color: ${colors.text} !important; }
          body {
            font-family: -apple-system, Roboto, "Segoe UI", system-ui, sans-serif !important;
            font-size: 17px !important; line-height: 1.7 !important;
            padding: 14px 18px !important; max-width: 760px; margin: 0 auto !important;
            -webkit-text-size-adjust: 100%;
          }
          h1, h2, h3 { line-height: 1.3 !important; color: ${colors.text} !important; margin: 18px 0 8px !important; }
          p, li { color: ${colors.text} !important; }
          img, video, iframe, figure { max-width: 100% !important; height: auto !important; border-radius: 12px; margin: 10px 0; }
          a { color: ${colors.primary} !important; text-decoration: none !important; }
          hr, .sidebar, aside, nav, header nav, footer,
          [class*="cookie"], [id*="cookie"], [class*="consent"], [class*="breadcrumb"],
          [class*="newsletter"], [class*="social"] { display: none !important; }
          table { max-width: 100% !important; display: block; overflow-x: auto; }
        `)};
        document.head.appendChild(css);
      } catch (e) {}
      true;
    })();
  `,
    [colors.background, colors.text, colors.primary]
  );

  if (Platform.OS === 'web') {
    return (
      <View style={styles.center}>
        <Text style={styles.msg}>Les actualités officielles s'ouvrent dans le navigateur.</Text>
        <TouchableOpacity style={styles.btn} onPress={openExternally}>
          <Text style={styles.btnText}>Ouvrir securite.gouv.ml →</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {error ? (
        <View style={styles.center}>
          <Text style={styles.msgEmoji}>📰</Text>
          <Text style={styles.msg}>Impossible de charger les actualités officielles.</Text>
          <Text style={styles.msgSub}>Vérifiez votre connexion, puis réessayez.</Text>
          <View style={styles.actions}>
            <TouchableOpacity style={styles.btnGhost} onPress={() => { setError(false); setLoading(true); webRef.current?.reload(); }}>
              <Text style={styles.btnGhostText}>Réessayer</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.btn} onPress={openExternally}>
              <Text style={styles.btnText}>Ouvrir dans le navigateur</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <WebView
          ref={webRef}
          source={{ uri: target }}
          injectedJavaScript={readerJs}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => { setLoading(false); webRef.current?.injectJavaScript(readerJs); }}
          onError={() => { setError(true); setLoading(false); }}
          onHttpError={() => { setError(true); setLoading(false); }}
          startInLoadingState={false}
          allowsBackForwardNavigationGestures
          nestedScrollEnabled
          scrollEnabled
          style={styles.web}
        />
      )}

      {loading && !error && (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Chargement des actualités officielles…</Text>
        </View>
      )}
    </View>
  );
}

const makeStyles = (colors: Palette, typography: Typography) =>
  StyleSheet.create({
    wrap: { flex: 1 },
    web: { flex: 1, backgroundColor: colors.background },
    loadingOverlay: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.background,
    },
    loadingText: { ...typography.caption, marginTop: spacing.md },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
    msgEmoji: { fontSize: 40, marginBottom: spacing.md },
    msg: { ...typography.h3, textAlign: 'center' },
    msgSub: { ...typography.caption, textAlign: 'center', marginTop: 6, marginBottom: spacing.xl },
    actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.lg },
    btn: { backgroundColor: colors.primary, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.pill },
    btnText: { color: colors.white, fontWeight: '700', fontSize: 14 },
    btnGhost: { borderWidth: 1.5, borderColor: colors.primary, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.pill },
    btnGhostText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  });
