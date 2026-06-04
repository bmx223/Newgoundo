import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { TrackingBadge, TrackingStatus } from './TrackingBadge';

interface StatusCardProps {
  title: string;
  description: string;
  date: string;
  status: TrackingStatus;
  onPress?: () => void;
}

export const StatusCard: React.FC<StatusCardProps> = ({
  title,
  description,
  date,
  status,
  onPress,
}) => {
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={!onPress}
      style={styles.card}
    >
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <TrackingBadge status={status} />
      </View>
      
      <Text style={styles.description} numberOfLines={2}>
        {description}
      </Text>
      
      <View style={styles.footer}>
        <Text style={styles.date}>{date}</Text>
        {onPress && (
          <Text style={styles.actionText}>Détails →</Text>
        )}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginVertical: 8,
    marginHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
    borderWidth: 1,
    borderColor: '#F3F4F6',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1F2937',
    flex: 1,
    marginRight: 8,
  },
  description: {
    fontSize: 14,
    color: '#4B5563',
    lineHeight: 20,
    marginBottom: 12,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 12,
  },
  date: {
    fontSize: 12,
    color: '#9CA3AF',
  },
  actionText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0B6E5F', // Teal
  },
});
