import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { TrackingBadge, TrackingStatus } from './TrackingBadge';
import { radius, shadows, spacing, useTheme } from '../theme';

interface StatusCardProps {
  title: string;
  description: string;
  date: string;
  status: TrackingStatus;
  onPress?: () => void;
}

export const StatusCard: React.FC<StatusCardProps> = ({ title, description, date, status, onPress }) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={!onPress}
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        <TrackingBadge status={status} />
      </View>

      <Text style={[styles.description, { color: colors.textMuted }]} numberOfLines={2}>
        {description}
      </Text>

      <View style={[styles.footer, { borderTopColor: colors.border }]}>
        <Text style={[styles.date, { color: colors.textFaint }]}>{date}</Text>
        {onPress && <Text style={[styles.actionText, { color: colors.primary }]}>Détails →</Text>}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginVertical: spacing.sm,
    marginHorizontal: spacing.lg,
    borderWidth: 1,
    ...shadows.sm,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  title: { fontSize: 16, fontWeight: '700', flex: 1, marginRight: spacing.sm },
  description: { fontSize: 14, lineHeight: 20, marginBottom: spacing.md },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: spacing.md,
  },
  date: { fontSize: 12 },
  actionText: { fontSize: 12, fontWeight: '600' },
});
