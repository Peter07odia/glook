import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppSpinner } from '../ui/FashionLoader';

/** Uses the sheet's available width, just like Finder's image-only results. */
export default function FinderLoadingState({ message }: { message: string }) {
  return <View style={styles.container} accessible accessibilityRole="progressbar"
    accessibilityLabel={message} accessibilityState={{ busy: true }} accessibilityLiveRegion="polite">
    <View style={styles.status}>
      <AppSpinner size={20} />
      <Text style={styles.message}>{message}</Text>
    </View>
    <View style={styles.grid}>
      {[[.75, .85, .72], [.68, .78, .85]].map((ratios, column) => <View key={column} style={styles.column}>
        {ratios.map((aspectRatio, row) => <View key={row} style={[styles.photo, { aspectRatio }]} />)}
      </View>)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  container: { width: '100%' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 4, paddingBottom: 18 },
  message: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 20, color: '#6B7280' },
  grid: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  column: { flex: 1, minWidth: 0, gap: 10 },
  photo: { width: '100%', borderRadius: 18, backgroundColor: 'rgba(17,24,39,0.07)' },
});
