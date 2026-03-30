import React, { useEffect, useState } from 'react';
import {
  Image,
  ImageErrorEventData,
  ImageLoadEventData,
  ImageProps,
  ImageSourcePropType,
  NativeSyntheticEvent,
} from 'react-native';

export interface AssetBackedImageSlot {
  primary: ImageSourcePropType;
  fallback: ImageSourcePropType;
}

interface AssetBackedImageProps extends Omit<ImageProps, 'source'> {
  asset: AssetBackedImageSlot;
  onLoad?: (event: NativeSyntheticEvent<ImageLoadEventData>) => void;
  onError?: (event: NativeSyntheticEvent<ImageErrorEventData>) => void;
}

export default function AssetBackedImage({
  asset,
  onLoad,
  onError,
  ...props
}: AssetBackedImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [asset]);

  return (
    <Image
      {...props}
      source={failed ? asset.fallback : asset.primary}
      onLoad={onLoad}
      onError={(event) => {
        if (!failed) {
          setFailed(true);
        }
        onError?.(event);
      }}
    />
  );
}
