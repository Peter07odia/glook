/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { Palette, ChevronDown, ChevronUp } from 'lucide-react-native';

// Available colors from Gemini virtual try-on system
export const COLOR_SWATCHES = [
  { hex: '#FFFFFF', name: 'White' },
  { hex: '#FFF3D6', name: 'Cream' },
  { hex: '#D6C3A5', name: 'Beige' },
  { hex: '#C19A6B', name: 'Camel' },
  { hex: '#8B5E3C', name: 'Brown' },
  { hex: '#8E8E93', name: 'Gray' },
  { hex: '#36454F', name: 'Charcoal' },
  { hex: '#000000', name: 'Black' },
  { hex: '#FF3B30', name: 'Red' },
  { hex: '#800020', name: 'Burgundy' },
  { hex: '#FF9500', name: 'Orange' },
  { hex: '#FF6F61', name: 'Coral' },
  { hex: '#FFCC00', name: 'Yellow' },
  { hex: '#34C759', name: 'Green' },
  { hex: '#708238', name: 'Olive' },
  { hex: '#008080', name: 'Teal' },
  { hex: '#007AFF', name: 'Blue' },
  { hex: '#0B1F3A', name: 'Navy' },
  { hex: '#5856D6', name: 'Indigo' },
  { hex: '#AF52DE', name: 'Purple' },
  { hex: '#B57EDC', name: 'Lavender' },
  { hex: '#FF2D55', name: 'Pink' },
];

// NEW: Layer information for cascading selection
export interface LayerInfo {
  category: string;
  displayName: string;
  currentColor: string;
  isAlreadySelectedColor: boolean;
}

interface ColorPickerProps {
  currentColor?: string;
  onSelectColor: (color: string) => void; // DEPRECATED: Use onLayerSelect for scoped changes
  onLayerSelect?: (color: string, targetCategory: string) => void; // NEW: Scoped color change
  isLoading: boolean;
  visible: boolean; // Only enable when garment is selected or layers available
  availableLayers?: LayerInfo[]; // NEW: Layers that can be recolored
  expandedColor?: string | null; // NEW: Which color's dropdown is expanded
  onColorTap?: (color: string | null) => void; // NEW: First-level tap (expand/collapse)
}

const ColorPicker: React.FC<ColorPickerProps> = ({
  currentColor,
  onSelectColor,
  onLayerSelect,
  isLoading,
  visible,
  availableLayers = [],
  expandedColor = null,
  onColorTap,
}) => {
  const [internalExpandedColor, setInternalExpandedColor] = useState<string | null>(null);

  // Use external expandedColor if provided, otherwise use internal state
  const activeExpandedColor = expandedColor !== undefined ? expandedColor : internalExpandedColor;

  const handleColorTap = (color: string) => {
    if (onColorTap) {
      // Controlled mode: parent manages expanded state
      onColorTap(color);
    } else {
      // Uncontrolled mode: internal state management
      if (availableLayers.length > 0) {
        // Toggle expansion
        setInternalExpandedColor(activeExpandedColor === color ? null : color);
      } else {
        // Legacy behavior: direct color change (backward compatibility)
        onSelectColor(color);
      }
    }
  };

  const handleLayerSelect = (color: string, category: string) => {
    if (onLayerSelect) {
      onLayerSelect(color, category);
      // Collapse after selection
      if (onColorTap) {
        onColorTap(null); // Signal collapse to parent
      } else {
        setInternalExpandedColor(null);
      }
    }
  };

  const isDisabled = isLoading || !visible;
  const hasLayers = availableLayers.length > 0;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Palette size={18} color="#6B7280" />
        <Text style={styles.headerText}>Color</Text>
        {hasLayers && (
          <Text style={styles.helperTextInline}>
            Tap color → select layer
          </Text>
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.colorRow}
      >
        {COLOR_SWATCHES.map((color) => {
          const isSelected = visible && currentColor === color.hex;
          const isExpanded = activeExpandedColor === color.hex;
          const isWhite = color.hex === '#FFFFFF';

          return (
            <View key={color.hex} style={styles.colorSwatchContainer}>
              <TouchableOpacity
                style={[
                  styles.colorSwatch,
                  { backgroundColor: color.hex },
                  isWhite && styles.whiteColorSwatch,
                  isSelected && styles.colorSwatchActive,
                  isExpanded && styles.colorSwatchExpanded,
                  (isDisabled && !isSelected) && styles.colorSwatchDisabled,
                ]}
                onPress={() => handleColorTap(color.hex)}
                disabled={isDisabled}
                accessibilityLabel={hasLayers ? `Select ${color.name} for a layer` : `Change color to ${color.name}`}
              >
                {isSelected && <View style={styles.selectedRing} />}
                {hasLayers && isExpanded && (
                  <View style={styles.expandedIndicator}>
                    <ChevronUp size={12} color="#fff" />
                  </View>
                )}
              </TouchableOpacity>
            </View>
          );
        })}
      </ScrollView>

      {/* NEW: Cascading layer dropdown (rendered outside ScrollView to avoid clipping) */}
      {hasLayers && activeExpandedColor && (
        <View style={styles.layerDropdown}>
          {availableLayers.map((layer) => (
            <TouchableOpacity
              key={layer.category}
              style={[
                styles.layerOption,
                layer.isAlreadySelectedColor && styles.layerOptionDisabled
              ]}
              onPress={() => handleLayerSelect(activeExpandedColor, layer.category)}
              disabled={isLoading || layer.isAlreadySelectedColor}
              accessibilityLabel={`Change ${layer.displayName} to ${COLOR_SWATCHES.find(c => c.hex === activeExpandedColor)?.name}`}
            >
              <Text style={[
                styles.layerDisplayName,
                layer.isAlreadySelectedColor && styles.layerTextDisabled
              ]}>
                {layer.displayName}
              </Text>
              {layer.isAlreadySelectedColor && (
                <Text style={styles.alreadySelectedBadge}>✓</Text>
              )}
            </TouchableOpacity>
          ))}
        </View>
      )}

      {!visible && (
        <Text style={styles.helperText}>
          {hasLayers
            ? 'Add an item to your outfit to change colors.'
            : 'Generate a try-on result to explore color variations.'}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  headerText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#374151',
  },
  helperTextInline: {
    fontSize: 12,
    color: '#9CA3AF',
    fontStyle: 'italic',
  },
  colorRow: {
    paddingRight: 12,
    paddingVertical: 4,
  },
  colorSwatchContainer: {
    position: 'relative',
    marginRight: 12,
  },
  colorSwatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#D1D5DB',
  },
  whiteColorSwatch: {
    borderColor: '#9CA3AF',
  },
  colorSwatchActive: {
    borderColor: '#3B82F6',
    shadowColor: '#3B82F6',
    shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 2,
  },
  colorSwatchExpanded: {
    borderColor: '#10B981',
    shadowColor: '#10B981',
    shadowOpacity: 0.3,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 3,
  },
  colorSwatchDisabled: {
    opacity: 0.35,
  },
  selectedRing: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#fff',
  },
  expandedIndicator: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#10B981',
    justifyContent: 'center',
    alignItems: 'center',
  },
  layerDropdown: {
    marginTop: 12,
    backgroundColor: '#fff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 4,
    paddingVertical: 4,
  },
  layerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  layerOptionDisabled: {
    opacity: 0.5,
  },
  layerDisplayName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#374151',
  },
  layerTextDisabled: {
    color: '#9CA3AF',
  },
  alreadySelectedBadge: {
    fontSize: 14,
    color: '#10B981',
    fontWeight: 'bold',
  },
  helperText: {
    marginTop: 8,
    fontSize: 12,
    color: '#6B7280',
  },
});

export default ColorPicker;
