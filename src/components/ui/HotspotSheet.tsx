/**
 * HotspotSheet
 *
 * Bottom-sheet modal shown when a Discover-feed hotspot dot is tapped.
 * Two primary actions:
 *   - Try on {garment.label}  → navigates the caller to TryOn with the
 *     garment payload (caller wires the navigation; this component is
 *     navigation-agnostic so it works from any screen)
 *   - Shop similar             → triggers a SearchScreen jump using the
 *     garment.description as the initial query
 *
 * Stubbed save/dislike actions are included so the personalization
 * feedback loop can be wired later without redesigning this sheet.
 */
import React from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { Sparkles, Search, Heart, ThumbsDown, X } from 'lucide-react-native';
import type { Hotspot } from '../../services/hotspotService';
import { AppText, Heading } from './Typography';
import { colors } from '../../constants/colors';

interface HotspotSheetProps {
  visible: boolean;
  hotspot: Hotspot | null;
  sourceImage?: string;
  onClose: () => void;
  onTryOn: (hotspot: Hotspot, sourceImage?: string) => void;
  onShopSimilar: (hotspot: Hotspot) => void;
  onSave?: (hotspot: Hotspot) => void;
  onDislike?: (hotspot: Hotspot) => void;
}

function prettifyLabel(label: string): string {
  if (!label) return 'this piece';
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export default function HotspotSheet({
  visible,
  hotspot,
  sourceImage,
  onClose,
  onTryOn,
  onShopSimilar,
  onSave,
  onDislike,
}: HotspotSheetProps) {
  if (!hotspot) return null;

  const label = prettifyLabel(hotspot.label);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />

          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <AppText variant="small" color="secondary" style={styles.kicker}>
                DETECTED IN THIS LOOK
              </AppText>
              <Heading level={3} style={styles.title}>
                {label}
              </Heading>
              {hotspot.description ? (
                <AppText variant="small" color="secondary" style={styles.description}>
                  {hotspot.description}
                </AppText>
              ) : null}
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={8} style={styles.closeBtn}>
              <X size={18} color={colors.text.secondary} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.primaryCta}
            activeOpacity={0.85}
            onPress={() => onTryOn(hotspot, sourceImage)}
          >
            <Sparkles size={16} color="#FFFFFF" />
            <AppText variant="body" style={styles.primaryCtaText}>
              Try on {label.toLowerCase()}
            </AppText>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryCta}
            activeOpacity={0.85}
            onPress={() => onShopSimilar(hotspot)}
          >
            <Search size={16} color={colors.text.primary} />
            <AppText variant="body" style={styles.secondaryCtaText}>
              Shop similar
            </AppText>
          </TouchableOpacity>

          <View style={styles.tertiaryRow}>
            <TouchableOpacity
              style={styles.tertiaryBtn}
              activeOpacity={0.7}
              onPress={() => onSave?.(hotspot)}
            >
              <Heart size={16} color={colors.text.secondary} />
              <AppText variant="small" color="secondary" style={styles.tertiaryText}>
                Save
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.tertiaryBtn}
              activeOpacity={0.7}
              onPress={() => onDislike?.(hotspot)}
            >
              <ThumbsDown size={16} color={colors.text.secondary} />
              <AppText variant="small" color="secondary" style={styles.tertiaryText}>
                Not for me
              </AppText>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.background.main,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 28,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(0,0,0,0.15)',
    alignSelf: 'center',
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 18,
  },
  kicker: {
    letterSpacing: 1,
    marginBottom: 4,
  },
  title: {
    marginBottom: 4,
  },
  description: {
    lineHeight: 18,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#111827',
    borderRadius: 14,
    paddingVertical: 14,
    marginBottom: 10,
  },
  primaryCtaText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  secondaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.12)',
    marginBottom: 14,
  },
  secondaryCtaText: {
    color: colors.text.primary,
    fontWeight: '500',
  },
  tertiaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 4,
  },
  tertiaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  tertiaryText: {
    fontWeight: '500',
  },
});
