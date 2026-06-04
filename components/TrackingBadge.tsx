import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

export type TrackingStatus =
  | 'pending'
  | 'active'
  | 'completed'
  | 'cancelled'
  | 'emergency'
  | 'en cours'
  | 'traité avec succès';

interface TrackingBadgeProps {
  status: TrackingStatus;
}

const statusConfig = {
  pending: {
    label: 'En attente',
    bg: '#FEF3C7',
    text: '#D97706',
    dot: '#F59E0B',
  },
  active: {
    label: 'Actif',
    bg: '#E0F2FE',
    text: '#0284C7',
    dot: '#0EA5E9',
  },
  completed: {
    label: 'Terminé',
    bg: '#D1FAE5',
    text: '#059669',
    dot: '#10B981',
  },
  cancelled: {
    label: 'Annulé',
    bg: '#F3F4F6',
    text: '#4B5563',
    dot: '#6B7280',
  },
  emergency: {
    label: 'Urgence',
    bg: '#FEE2E2',
    text: '#DC2626',
    dot: '#EF4444',
  },
  'en cours': {
    label: 'En cours',
    bg: '#E0F2FE',
    text: '#0284C7',
    dot: '#0EA5E9',
  },
  'traité avec succès': {
    label: 'Traité',
    bg: '#D1FAE5',
    text: '#059669',
    dot: '#10B981',
  },
};

export const TrackingBadge: React.FC<TrackingBadgeProps> = ({ status }) => {
  const config = statusConfig[status] || statusConfig.pending;

  return (
    <View style={[styles.badge, { backgroundColor: config.bg }]}>
      <View style={[styles.dot, { backgroundColor: config.dot }]} />
      <Text style={[styles.text, { color: config.text }]}>{config.label}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    alignSelf: 'flex-start',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});
