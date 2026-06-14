import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity, SafeAreaView } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from '../../lib/i18n';

export default function WelcomeScreen() {
  const router = useRouter();
  const { t } = useTranslation();

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        {/* Logo / Header Section */}
        <View style={styles.logoContainer}>
          <View style={styles.logoBadge}>
            <Text style={styles.logoText}>G</Text>
          </View>
          <Text style={styles.brandName}>GOUNDO</Text>
          <Text style={styles.tagline}>{t('welcome.tagline')}</Text>
        </View>

        {/* Feature Cards Section */}
        <View style={styles.featuresContainer}>
          <View style={styles.featureCard}>
            <Text style={styles.featureEmoji}>🚨</Text>
            <View style={styles.featureTextContainer}>
              <Text style={styles.featureTitle}>{t('welcome.feature.report.title')}</Text>
              <Text style={styles.featureDesc}>{t('welcome.feature.report.desc')}</Text>
            </View>
          </View>

          <View style={styles.featureCard}>
            <Text style={styles.featureEmoji}>📍</Text>
            <View style={styles.featureTextContainer}>
              <Text style={styles.featureTitle}>{t('welcome.feature.track.title')}</Text>
              <Text style={styles.featureDesc}>{t('welcome.feature.track.desc')}</Text>
            </View>
          </View>

          <View style={styles.featureCard}>
            <Text style={styles.featureEmoji}>💬</Text>
            <View style={styles.featureTextContainer}>
              <Text style={styles.featureTitle}>{t('welcome.feature.news.title')}</Text>
              <Text style={styles.featureDesc}>{t('welcome.feature.news.desc')}</Text>
            </View>
          </View>
        </View>

        {/* Footer Button Section */}
        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.button}
            activeOpacity={0.9}
            onPress={() => router.push('/(auth)/phone-auth')}
          >
            <Text style={styles.buttonText}>{t('welcome.cta')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF9F6', // Off-white
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'space-between',
    paddingVertical: 40,
  },
  logoContainer: {
    alignItems: 'center',
    marginTop: 20,
  },
  logoBadge: {
    width: 80,
    height: 80,
    borderRadius: 24,
    backgroundColor: '#0B6E5F', // Teal (marque GOUNDO)
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#0B6E5F',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 6,
    marginBottom: 16,
  },
  logoText: {
    fontSize: 40,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  brandName: {
    fontSize: 28,
    fontWeight: '800',
    color: '#111827', // Charcoal
    letterSpacing: 1.5,
  },
  tagline: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 6,
    textAlign: 'center',
  },
  featuresContainer: {
    marginVertical: 40,
    gap: 16,
  },
  featureCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
  },
  featureEmoji: {
    fontSize: 32,
    marginRight: 16,
  },
  featureTextContainer: {
    flex: 1,
  },
  featureTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 4,
  },
  featureDesc: {
    fontSize: 13,
    color: '#6B7280',
    lineHeight: 18,
  },
  footer: {
    alignItems: 'center',
    marginBottom: 10,
  },
  button: {
    width: '100%',
    height: 56,
    backgroundColor: '#0B6E5F', // Teal (marque GOUNDO)
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 4,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
