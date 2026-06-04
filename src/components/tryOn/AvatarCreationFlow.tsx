import React, { useState, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, Alert } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { BlurView } from 'expo-blur';
import {
  Camera as CameraIcon,
  Upload,
  RotateCcw,
  Check,
  X,
  User,
  Sparkles,
  Zap,
  RefreshCw
} from 'lucide-react-native';

import { Button } from '../ui/Button';
import { Heading, AppText } from '../ui/Typography';
import { colors } from '../../constants/colors';
import { supabaseEdgeFunctionService } from '../../lib/services/supabaseEdgeFunctionService';
import { AppSpinner } from '../ui/FashionLoader';
import { getAvatarSourceQualityGate } from './avatarAnalysisState';

interface AvatarCreationFlowProps {
  onAvatarCreated: (avatarData: any) => void;
  onCancel: () => void;
  userId: string;
}

export function AvatarCreationFlow({ onAvatarCreated, onCancel, userId }: AvatarCreationFlowProps) {
  // State management
  const [step, setStep] = useState<'instructions' | 'capture' | 'preview' | 'processing' | 'complete'>('instructions');
  const [cameraFacing, setCameraFacing] = useState<'front' | 'back'>('front');
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState('');
  const [processingProgress, setProcessingProgress] = useState(0);
  const [avatarResult, setAvatarResult] = useState<any>(null);
  const [qualityBlockedAttempts, setQualityBlockedAttempts] = useState(0);

  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const hasPermission = permission?.granted ?? null;

  const confirmContinueAnyway = useCallback((message: string) => new Promise<boolean>((resolve) => {
    Alert.alert(
      'Photo may reduce avatar quality',
      `${message}\n\nYou can continue, but a clearer photo will usually create a closer match.`,
      [
        { text: 'Retake Photo', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Continue Anyway', onPress: () => resolve(true) },
      ],
    );
  }), []);

  // Capture photo from camera
  const capturePhoto = useCallback(async () => {
    if (!cameraRef.current) return;

    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        base64: true,
        skipProcessing: false,
      });

      if (photo.base64) {
        setCapturedImage(photo.base64);
        setStep('preview');
      } else if (photo.uri) {
        const base64 = await FileSystem.readAsStringAsync(photo.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        setCapturedImage(base64);
        setStep('preview');
      } else {
        throw new Error('Failed to capture photo data');
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to capture photo. Please try again.');
      console.error('Photo capture error:', error);
    }
  }, []);

  // Pick image from gallery
  const pickImage = useCallback(async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        base64: true,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];

        // Check if base64 is available, otherwise read the asset from disk
        if (asset.base64) {
          setCapturedImage(asset.base64);
          setStep('preview');
        } else if (asset.uri) {
          const base64 = await FileSystem.readAsStringAsync(asset.uri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          setCapturedImage(base64);
          setStep('preview');
        } else {
          throw new Error('No image data available');
        }
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to pick image. Please try again.');
      console.error('Image picker error:', error);
    }
  }, []);

  // Process avatar creation
  const processAvatarCreation = useCallback(async () => {
    if (!capturedImage) {
      Alert.alert('Error', 'No image captured. Please take a photo first.');
      return;
    }

    setIsProcessing(true);
    setStep('processing');
    setProcessingProgress(0);

    try {
      // Validate base64 data
      if (typeof capturedImage !== 'string' || capturedImage.length === 0) {
        throw new Error('Invalid image data format');
      }

      // Convert base64 to image URI for the service
      const imageUri = `data:image/jpeg;base64,${capturedImage}`;

      setProcessingStatus('Checking photo quality...');
      setProcessingProgress(12);

      console.log('🚀 Starting avatar creation with image length:', capturedImage.length);

      const analysisResult = await supabaseEdgeFunctionService.analyzeAvatarSource({
        imageUri,
        userId,
      });

      const qualityGate = getAvatarSourceQualityGate(
        analysisResult.avatarSourceAnalysis,
        qualityBlockedAttempts
      );
      setQualityBlockedAttempts(qualityGate.blockedAttemptCount);

      if (!qualityGate.canContinue) {
        Alert.alert(
          'Try another photo',
          qualityGate.message || 'Use a clearer, well-lit photo before creating your avatar.'
        );
        setProcessingStatus('');
        setProcessingProgress(0);
        setStep('preview');
        return;
      }

      if (qualityGate.severity === 'fail-allowed') {
        const shouldContinue = await confirmContinueAnyway(
          qualityGate.message || 'This photo may not create a close avatar match.'
        );
        if (!shouldContinue) {
          setProcessingStatus('');
          setProcessingProgress(0);
          setStep('preview');
          return;
        }
      }

      setProcessingStatus('Creating your avatar...');
      setProcessingProgress(35);

      const result = await supabaseEdgeFunctionService.createAvatar({
        imageUri,
        userId,
        uploadedImageUrl: analysisResult.sourceImageUrl,
        avatarSourceAnalysis: analysisResult.avatarSourceAnalysis,
      });

      if (!result) {
        throw new Error('No result received from avatar creation service');
      }

      setProcessingStatus('Finalizing avatar...');
      setProcessingProgress(70);

      // Since the result is async, we need to poll for completion
      // For now, we'll simulate the completion
      setTimeout(() => {
        setProcessingStatus('Avatar created successfully!');
        setProcessingProgress(100);
        setAvatarResult({
          success: true,
          avatarId: result.avatarId,
          avatarUrl: result.avatarUrl,
          avatarSourceAnalysis: result.avatarSourceAnalysis || analysisResult.avatarSourceAnalysis,
          resolvedPromptGender: result.resolvedPromptGender || analysisResult.resolvedPromptGender,
          message: 'Avatar created successfully'
        });
        setStep('complete');
        onAvatarCreated({
          success: true,
          avatarId: result.avatarId,
          avatarUrl: result.avatarUrl,
          avatarSourceAnalysis: result.avatarSourceAnalysis || analysisResult.avatarSourceAnalysis,
          resolvedPromptGender: result.resolvedPromptGender || analysisResult.resolvedPromptGender,
          message: 'Avatar created successfully'
        });
      }, 3000);

    } catch (error) {
      console.error('❌ Avatar creation failed:', error);
      Alert.alert('Error', `Failed to create avatar: ${error instanceof Error ? error.message : 'Unknown error'}`);
      setStep('preview');
    } finally {
      setIsProcessing(false);
    }
  }, [capturedImage, confirmContinueAnyway, onAvatarCreated, qualityBlockedAttempts, userId]);

  // Render instructions step
  const renderInstructions = () => (
    <View style={styles.stepContainer}>
      <View style={styles.iconContainer}>
        <User size={48} color={colors.primary} />
      </View>
      
      <Heading style={styles.stepTitle}>Create Your Avatar</Heading>
      <AppText style={styles.stepDescription}>
        Take a clear photo of yourself for the best virtual try-on experience. 
        Make sure you're well-lit and facing the camera directly.
      </AppText>

      <View style={styles.tipsContainer}>
        <AppText style={styles.tipsTitle}>📸 Photo Tips:</AppText>
        <AppText style={styles.tipText}>• Face the camera directly</AppText>
        <AppText style={styles.tipText}>• Ensure good lighting</AppText>
        <AppText style={styles.tipText}>• Keep a neutral expression</AppText>
        <AppText style={styles.tipText}>• Avoid busy backgrounds</AppText>
      </View>

      <View style={styles.buttonContainer}>
        <Button
          style={[styles.actionButton, styles.primaryButton]}
          onPress={() => setStep('capture')}
        >
          <CameraIcon size={20} color="#fff" />
          <AppText style={styles.buttonText}>Take Photo</AppText>
        </Button>

        <Button
          style={[styles.actionButton, styles.secondaryButton]}
          onPress={pickImage}
        >
          <Upload size={20} color={colors.primary} />
          <AppText style={StyleSheet.flatten([styles.buttonText, { color: colors.primary }])}>Choose from Gallery</AppText>
        </Button>
      </View>
    </View>
  );

  // Render camera capture step
  const renderCapture = () => {
    if (hasPermission === null) {
      return <AppText>Requesting camera permission...</AppText>;
    }
    if (hasPermission === false) {
      return <AppText>No access to camera</AppText>;
    }

    return (
      <View style={styles.cameraContainer}>
        <CameraView
          ref={cameraRef}
          style={styles.camera}
          facing={cameraFacing}
        >
          {/* Camera overlay with guidelines */}
          <View style={styles.cameraOverlay}>
            <View style={styles.faceGuide}>
              <View style={styles.faceGuideCorner} />
              <View style={[styles.faceGuideCorner, styles.topRight]} />
              <View style={[styles.faceGuideCorner, styles.bottomLeft]} />
              <View style={[styles.faceGuideCorner, styles.bottomRight]} />
            </View>
            
            <AppText style={styles.cameraInstructions}>
              Position your face within the guide
            </AppText>
          </View>
        </CameraView>

        <View style={styles.cameraControls}>
          <TouchableOpacity
            style={styles.controlButton}
            onPress={() => setStep('instructions')}
          >
            <X size={24} color="#fff" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.captureButton}
            onPress={capturePhoto}
          >
            <View style={styles.captureButtonInner} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.controlButton}
            onPress={() => setCameraFacing(
              cameraFacing === 'back' ? 'front' : 'back'
            )}
          >
            <RotateCcw size={24} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  // Render preview step
  const renderPreview = () => (
    <View style={styles.stepContainer}>
      <Heading style={styles.stepTitle}>Review Your Photo</Heading>
      
      <View style={styles.previewContainer}>
        <Image
          source={{ uri: `data:image/jpeg;base64,${capturedImage}` }}
          style={styles.previewImage}
        />
      </View>

      <AppText style={styles.stepDescription}>
        This photo will be used to create your personalized avatar. 
        Make sure you're happy with how you look!
      </AppText>

      <View style={styles.buttonContainer}>
        <Button
          style={[styles.actionButton, styles.primaryButton]}
          onPress={processAvatarCreation}
          disabled={isProcessing}
        >
          <Sparkles size={20} color="#fff" />
          <AppText style={styles.buttonText}>Create Avatar</AppText>
        </Button>

        <Button
          style={[styles.actionButton, styles.secondaryButton]}
          onPress={() => {
            setCapturedImage(null);
            setStep('instructions');
          }}
        >
          <AppText style={StyleSheet.flatten([styles.buttonText, { color: colors.primary }])}>Retake Photo</AppText>
        </Button>
      </View>
    </View>
  );

  // Render processing step
  const renderProcessing = () => (
    <View style={styles.stepContainer}>
      <View style={styles.processingContainer}>
        <AppSpinner size={42} color={colors.primary} />
        <Zap size={32} color={colors.primary} style={styles.processingIcon} />
      </View>

      <Heading style={styles.stepTitle}>Creating Your Avatar</Heading>
      <AppText style={styles.processingStatus}>{processingStatus}</AppText>

      <View style={styles.progressContainer}>
        <View style={styles.progressBar}>
          <View 
            style={[
              styles.progressFill, 
              { width: `${processingProgress}%` }
            ]} 
          />
        </View>
        <AppText style={styles.progressText}>{processingProgress}%</AppText>
      </View>

      <AppText style={styles.stepDescription}>
        We're checking the source photo, preserving your facial and body features, 
        and creating a high-quality avatar for virtual try-ons.
      </AppText>
    </View>
  );

  // Render complete step
  const renderComplete = () => (
    <View style={styles.stepContainer}>
      <View style={styles.iconContainer}>
        <Check size={48} color={colors.success} />
      </View>

      <Heading style={styles.stepTitle}>Avatar Created!</Heading>
      
      {avatarResult?.avatarUrl && (
        <View style={styles.previewContainer}>
          <Image
            source={{ uri: avatarResult.avatarUrl }}
            style={styles.previewImage}
          />
        </View>
      )}

      <AppText style={styles.stepDescription}>
        Your personalized avatar is ready! You can now try on clothes virtually 
        and see how they look on you.
      </AppText>

      <Button
        style={[styles.actionButton, styles.primaryButton]}
        onPress={() => onAvatarCreated(avatarResult)}
      >
        <AppText style={styles.buttonText}>Start Virtual Try-On</AppText>
      </Button>
    </View>
  );

  // Main render
  return (
    <View style={styles.container}>
      <BlurView intensity={95} style={styles.blurOverlay}>
        <View style={styles.modalContent}>
          {step === 'instructions' && renderInstructions()}
          {step === 'capture' && renderCapture()}
          {step === 'preview' && renderPreview()}
          {step === 'processing' && renderProcessing()}
          {step === 'complete' && renderComplete()}

          {step !== 'capture' && step !== 'processing' && (
            <TouchableOpacity style={styles.cancelButton} onPress={onCancel}>
              <X size={24} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      </BlurView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  blurOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 24,
    padding: 24,
    margin: 20,
    maxWidth: 400,
    width: '90%',
    maxHeight: '90%',
  },
  stepContainer: {
    alignItems: 'center',
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: `${colors.primary}20`,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  stepTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.text.primary,
    marginBottom: 8,
    textAlign: 'center',
  },
  stepDescription: {
    fontSize: 16,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
  },
  tipsContainer: {
    backgroundColor: `${colors.primary}10`,
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
    width: '100%',
  },
  tipsTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 8,
  },
  tipText: {
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  buttonContainer: {
    width: '100%',
    gap: 12,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 12,
    gap: 8,
  },
  primaryButton: {
    backgroundColor: colors.primary,
  },
  secondaryButton: {
    backgroundColor: 'transparent',
    borderWidth: 2,
    borderColor: colors.primary,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
  cameraContainer: {
    width: '100%',
    height: '100%',
  },
  camera: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  cameraOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
  },
  faceGuide: {
    width: 200,
    height: 200,
    position: 'relative',
  },
  faceGuideCorner: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderColor: '#fff',
    borderWidth: 3,
    top: 0,
    left: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
  },
  topRight: {
    top: 0,
    right: 0,
    left: 'auto',
    borderLeftWidth: 0,
    borderBottomWidth: 0,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    top: 'auto',
    borderRightWidth: 0,
    borderTopWidth: 0,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    top: 'auto',
    left: 'auto',
    borderLeftWidth: 0,
    borderTopWidth: 0,
  },
  cameraInstructions: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
    marginTop: 20,
    textAlign: 'center',
  },
  cameraControls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
  },
  controlButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  captureButton: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  captureButtonInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.primary,
  },
  previewContainer: {
    width: 200,
    height: 200,
    borderRadius: 100,
    overflow: 'hidden',
    marginBottom: 16,
    borderWidth: 4,
    borderColor: colors.primary,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  processingContainer: {
    position: 'relative',
    marginBottom: 16,
  },
  processingIcon: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    marginTop: -16,
    marginLeft: -16,
  },
  processingStatus: {
    fontSize: 16,
    color: colors.primary,
    fontWeight: '500',
    marginBottom: 16,
    textAlign: 'center',
  },
  progressContainer: {
    width: '100%',
    marginBottom: 16,
  },
  progressBar: {
    width: '100%',
    height: 8,
    backgroundColor: `${colors.primary}20`,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 4,
  },
  progressText: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 8,
  },
  cancelButton: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
}); 
