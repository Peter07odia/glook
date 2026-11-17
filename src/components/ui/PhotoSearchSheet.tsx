import React from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Camera, Image as ImageIcon, X } from 'lucide-react-native';

import { wardrobePalette } from '../../constants/wardrobePalette';

export type PhotoSearchSource = 'camera' | 'library';

interface PhotoSearchSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (source: PhotoSearchSource) => void;
}

/**
 * Bottom-sheet chooser for Glook Finder (search by photo). Visually mirrors
 * the wardrobe "Add wardrobe items" source sheet so both photo entry points
 * feel like one system.
 */
export default function PhotoSearchSheet({ visible, onClose, onSelect }: PhotoSearchSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close photo search menu" />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.sheetHeader}>
            <View style={styles.headerCopy}>
              <Text style={styles.eyebrow}>GLOOK FINDER</Text>
              <Text style={styles.title}>Find it by photo</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeButton} accessibilityLabel="Close photo search">
              <X size={22} color={wardrobePalette.ink} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.sourceOption} onPress={() => onSelect('camera')} accessibilityLabel="Take Photo">
            <View style={styles.sourceIcon}><Camera size={22} color={wardrobePalette.ink} /></View>
            <View style={styles.sourceCopy}>
              <Text style={styles.sourceTitle}>Take Photo</Text>
              <Text style={styles.sourceDescription}>Snap a piece you spot in real life</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity style={styles.sourceOption} onPress={() => onSelect('library')} accessibilityLabel="Choose from Library">
            <View style={styles.sourceIcon}><ImageIcon size={22} color={wardrobePalette.ink} /></View>
            <View style={styles.sourceCopy}>
              <Text style={styles.sourceTitle}>Choose from Library</Text>
              <Text style={styles.sourceDescription}>Use a screenshot or saved photo</Text>
            </View>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { backgroundColor: wardrobePalette.backdrop, flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: wardrobePalette.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    gap: 12,
    paddingBottom: 34,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: {
    alignSelf: 'center',
    backgroundColor: wardrobePalette.silver,
    borderRadius: 3,
    height: 5,
    marginBottom: 8,
    width: 42,
  },
  sheetHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  headerCopy: { flex: 1, marginRight: 12 },
  eyebrow: { color: wardrobePalette.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: wardrobePalette.ink, fontSize: 25, fontWeight: '800', marginTop: 3 },
  closeButton: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.surfaceMuted,
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  sourceOption: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.surface,
    borderColor: wardrobePalette.border,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    padding: 16,
  },
  sourceIcon: {
    alignItems: 'center',
    backgroundColor: wardrobePalette.white,
    borderColor: wardrobePalette.border,
    borderRadius: 22,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  sourceCopy: { flex: 1, marginLeft: 13 },
  sourceTitle: { color: wardrobePalette.ink, fontSize: 16, fontWeight: '800' },
  sourceDescription: { color: wardrobePalette.muted, fontSize: 13, marginTop: 2 },
});
