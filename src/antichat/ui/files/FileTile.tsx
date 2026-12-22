/**
 * One file, drawn the same everywhere: a coloured badge for its type, its
 * name, and one quiet line about it. Used in the composer's tray, in the
 * user's message and on the card of a file the assistant made.
 */
import React from 'react';
import {ActivityIndicator, View} from 'react-native';
import {StyleSheet, useUnistyles} from 'react-native-unistyles';

import {Icon, Text, type IconName} from '../primitives';
import {familyOf, type FileFamily} from './words';

const LOOK: Record<FileFamily, {color: string; icon: IconName}> = {
  pdf: {color: '#E5484D', icon: 'document'},
  word: {color: '#2F6FED', icon: 'document'},
  excel: {color: '#1F9D57', icon: 'table'},
  slides: {color: '#E8700A', icon: 'slides'},
  page: {color: '#0E9AA7', icon: 'web'},
  image: {color: '#8E5CF7', icon: 'image'},
  text: {color: '#6B7280', icon: 'document'},
};

export function FileBadge({name, busy}: {name: string; busy?: boolean}) {
  const {color, icon} = LOOK[familyOf(name)];
  return (
    <View style={[styles.badge, {backgroundColor: color}]}>
      {busy ? (
        <ActivityIndicator size="small" color="#FFFFFF" />
      ) : (
        <Icon name={icon} size={20} tint="#FFFFFF" />
      )}
    </View>
  );
}

export function FileTile({
  name,
  detail,
  busy,
  failed,
}: {
  name: string;
  detail: string;
  busy?: boolean;
  failed?: boolean;
}) {
  useUnistyles();
  return (
    <View style={styles.tile}>
      <FileBadge name={name} busy={busy} />
      <View style={styles.texts}>
        <Text
          variant="footnote"
          numberOfLines={1}
          ellipsizeMode="middle"
          style={styles.name}>
          {name}
        </Text>
        <Text
          variant="caption"
          numberOfLines={1}
          color={failed ? 'danger' : 'textSecondary'}>
          {detail}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create(theme => ({
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    flexShrink: 1,
  },
  badge: {
    width: 40,
    height: 40,
    borderRadius: theme.radii.sm,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  texts: {
    flexShrink: 1,
  },
  name: {
    fontWeight: '600',
  },
}));
