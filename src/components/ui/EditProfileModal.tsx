import React, { useState, useEffect } from 'react';
import {
  View,
  Modal,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  TextInput,
  Alert,
  Image,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  Camera,
  User,
  Upload,
  X,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';

import { Heading, AppText } from './Typography';
import { Button } from './Button';
import { colors } from '../../constants/colors';
import { useAuth } from '../../contexts/AuthContext';

interface ProfileData {
  full_name: string | null;
  avatar_url: string | null;
}

interface EditProfileModalProps {
  visible: boolean;
  onClose: () => void;
  onSave?: () => void;
}

export const EditProfileModal: React.FC<EditProfileModalProps> = ({
  visible,
  onClose,
  onSave,
}) => {
  const { user, getProfile, updateProfile } = useAuth();
  const [loading, setLoading] = useState(false);
  const [profileData, setProfileData] = useState<ProfileData>({
    full_name: '',
    avatar_url: null,
  });
  const [originalData, setOriginalData] = useState<ProfileData>({
    full_name: '',
    avatar_url: null,
  });
  const [imagePickerLoading, setImagePickerLoading] = useState(false);

  // Load profile data when modal opens
  useEffect(() => {
    if (visible && user) {
      loadProfileData();
    }
  }, [visible, user]);

  const loadProfileData = async () => {
    setLoading(true);
    try {
      const profile = await getProfile();
      if (profile) {
        const data = {
          full_name: profile.full_name || '',
          avatar_url: profile.avatar_url || null,
        };
        setProfileData(data);
        setOriginalData(data);
      }
    } catch (error) {
      console.error('Error loading profile:', error);
      Alert.alert('Error', 'Failed to load profile data');
    } finally {
      setLoading(false);
    }
  };

  const handleImagePicker = async () => {
    Alert.alert(
      'Profile Picture',
      'Choose how you want to update your profile picture',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Take Photo', onPress: () => openImagePicker('camera') },
        { text: 'Choose from Library', onPress: () => openImagePicker('library') },
        ...(profileData.avatar_url ? [{
          text: 'Remove Photo',
          style: 'destructive' as const,
          onPress: () => setProfileData(prev => ({ ...prev, avatar_url: null }))
        }] : [])
      ]
    );
  };

  const openImagePicker = async (source: 'camera' | 'library') => {
    setImagePickerLoading(true);
    try {
      // Request permissions
      if (source === 'camera') {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert('Permission Required', 'Camera permission is required to take photos');
          return;
        }
      } else {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert('Permission Required', 'Photo library permission is required to select images');
          return;
        }
      }

      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.8,
          })
        : await ImagePicker.launchImageLibraryAsync({
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.8,
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
          });

      if (!result.canceled && result.assets[0]) {
        setProfileData(prev => ({
          ...prev,
          avatar_url: result.assets[0].uri
        }));
      }
    } catch (error) {
      console.error('Error picking image:', error);
      Alert.alert('Error', 'Failed to select image');
    } finally {
      setImagePickerLoading(false);
    }
  };

  const handleSave = async () => {
    if (!user) return;

    setLoading(true);
    try {
      // Validate required fields
      if (!profileData.full_name?.trim()) {
        Alert.alert('Error', 'Full name is required');
        setLoading(false);
        return;
      }

      // Check if anything changed
      const hasChanges = Object.keys(profileData).some(
        key => profileData[key as keyof ProfileData] !== originalData[key as keyof ProfileData]
      );

      if (!hasChanges) {
        Alert.alert('No Changes', 'No changes were made to your profile');
        setLoading(false);
        return;
      }

      // Update profile
      const result = await updateProfile(profileData);

      if (result.error) {
        Alert.alert('Error', result.error.message || 'Failed to update profile');
      } else {
        Alert.alert(
          'Success',
          'Profile updated successfully!',
          [{
            text: 'OK',
            onPress: () => {
              onSave?.();
              onClose();
            }
          }]
        );
      }
    } catch (error) {
      console.error('Error updating profile:', error);
      Alert.alert('Error', 'Failed to update profile');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    // Check if there are unsaved changes
    const hasChanges = Object.keys(profileData).some(
      key => profileData[key as keyof ProfileData] !== originalData[key as keyof ProfileData]
    );

    if (hasChanges) {
      Alert.alert(
        'Unsaved Changes',
        'You have unsaved changes. Are you sure you want to close?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Discard Changes',
            style: 'destructive',
            onPress: () => {
              setProfileData(originalData);
              onClose();
            }
          }
        ]
      );
    } else {
      onClose();
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent={false}
      onRequestClose={handleClose}
    >
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.background.main} translucent={false} />

        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={handleClose}
            activeOpacity={0.7}
            hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
          >
            <ChevronLeft size={28} color={colors.text.primary} strokeWidth={2} />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Heading level={4} style={styles.headerTitle}>
              Edit Profile
            </Heading>
          </View>

          <View style={styles.headerRight}>
            <Button
              title="Save"
              variant="primary"
              size="sm"
              onPress={handleSave}
              disabled={loading}
              style={styles.saveButton}
            />
          </View>
        </View>

        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <AppText style={styles.loadingText}>Loading profile...</AppText>
          </View>
        ) : (
          <ScrollView style={styles.contentView} showsVerticalScrollIndicator={false}>
            {/* Profile Picture Section */}
            <View style={styles.section}>
              <AppText variant="small" style={styles.sectionTitle}>
                PROFILE PICTURE
              </AppText>
              <View style={styles.profilePictureContainer}>
                <TouchableOpacity
                  style={styles.profileImageButton}
                  onPress={handleImagePicker}
                  disabled={imagePickerLoading}
                >
                  {profileData.avatar_url ? (
                    <Image
                      source={{ uri: profileData.avatar_url }}
                      style={styles.profileImage}
                    />
                  ) : (
                    <View style={styles.profileImagePlaceholder}>
                      <User size={48} color={colors.text.secondary} />
                    </View>
                  )}

                  {/* Overlay */}
                  <View style={styles.profileImageOverlay}>
                    {imagePickerLoading ? (
                      <ActivityIndicator size="small" color="white" />
                    ) : (
                      <Camera size={20} color="white" />
                    )}
                  </View>
                </TouchableOpacity>

                <AppText variant="small" style={styles.profileImageHint}>
                  Tap to change profile picture
                </AppText>
              </View>
            </View>

            {/* Personal Information */}
            <View style={styles.section}>
              <AppText variant="small" style={styles.sectionTitle}>
                PERSONAL INFORMATION
              </AppText>

              <View style={styles.inputContainer}>
                <AppText style={styles.inputLabel}>Full Name *</AppText>
                <TextInput
                  style={styles.textInput}
                  value={profileData.full_name || ''}
                  onChangeText={(text) => setProfileData(prev => ({ ...prev, full_name: text }))}
                  placeholder="Enter your full name"
                  placeholderTextColor={colors.text.tertiary}
                  autoCapitalize="words"
                />
              </View>

            </View>

            {/* Bottom padding */}
            <View style={styles.bottomPadding} />
          </ScrollView>
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    paddingTop: 60,
    backgroundColor: colors.background.main,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border.light,
    minHeight: 100,
  },
  backButton: {
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 24,
    backgroundColor: 'transparent',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 16,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text.primary,
    textAlign: 'center',
  },
  headerRight: {
    width: 80,
    alignItems: 'flex-end',
  },
  saveButton: {
    minWidth: 60,
    paddingHorizontal: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  loadingText: {
    marginTop: 12,
    color: colors.text.secondary,
  },
  contentView: {
    flex: 1,
    paddingVertical: 20,
  },
  section: {
    marginBottom: 32,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.secondary,
    letterSpacing: 0.4,
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  profilePictureContainer: {
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  profileImageButton: {
    position: 'relative',
    marginBottom: 12,
  },
  profileImage: {
    width: 120,
    height: 120,
    borderRadius: 60,
  },
  profileImagePlaceholder: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: colors.border.light,
  },
  profileImageOverlay: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileImageHint: {
    color: colors.text.tertiary,
    textAlign: 'center',
  },
  inputContainer: {
    marginBottom: 20,
    paddingHorizontal: 20,
  },
  inputLabel: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.text.primary,
    marginBottom: 8,
  },
  textInput: {
    backgroundColor: colors.background.card,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: colors.text.primary,
    borderWidth: 1,
    borderColor: colors.border.light,
  },
  bottomPadding: {
    height: 40,
  },
});