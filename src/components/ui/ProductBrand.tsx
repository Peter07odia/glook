import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { getBrandsCached } from '../../lib/services/brandsService';
import { findBrandLogo } from '../../lib/brandLogos';
import { colors } from '../../constants/colors';

/** Reuses the onboarding logo library and its shared, deduplicated cache. */
export default function ProductBrand({ name, compact = false, header = false }: { name: string; compact?: boolean; header?: boolean }) {
  const [logo, setLogo] = useState<{ name: string; uri: string } | null>(null);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (name) void getBrandsCached().then(brands => {
      const uri = findBrandLogo(brands, name);
      if (active) setLogo(uri ? { name, uri } : null);
    }).catch(() => { if (active) setLogo(null); });
    return () => { active = false; };
  }, [name]);
  if (!name) return null;
  const uri = logo?.name === name && logo.uri !== failedUri ? logo.uri : undefined;
  if (header) return <View style={styles.headerMark} accessible accessibilityLabel={name}>
    {uri ? <Image source={{ uri }} style={[styles.headerLogo, /^meshki$/i.test(name.trim()) && styles.paddedWordmark]} contentFit="contain" cachePolicy="memory-disk"
      accessible={false} onError={() => setFailedUri(uri)} />
      : <Text style={styles.headerName} numberOfLines={1}>{name}</Text>}
  </View>;
  return (
    <View style={styles.row}>
      {uri ? <Image source={{ uri }} style={[styles.logo, compact && styles.compactLogo]}
        contentFit="contain" cachePolicy="memory-disk" accessible={false}
        onError={() => setFailedUri(uri)} /> : null}
      <Text style={[styles.name, compact && styles.compactName]} numberOfLines={1}>{name}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  headerMark: { width: 100, height: 44, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  headerLogo: { width: 88, height: 36 },
  // This existing square asset has generous vertical padding around its wordmark.
  paddedWordmark: { width: 72, height: 72 },
  headerName: { fontFamily: 'System', fontSize: 15, lineHeight: 22, fontWeight: '600', color: colors.text.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, minWidth: 0 },
  logo: { width: 30, height: 30, backgroundColor: '#FFFFFF', borderRadius: 15 },
  compactLogo: { width: 20, height: 20, borderRadius: 10 },
  name: { fontFamily: 'System', fontSize: 12, lineHeight: 18, fontWeight: '600', color: colors.text.secondary, flexShrink: 1 },
  compactName: { fontSize: 11, lineHeight: 16, color: colors.text.primary },
});
