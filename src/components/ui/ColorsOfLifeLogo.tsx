import React from 'react';
import { View, Platform } from 'react-native';

// Conditional imports based on platform
let Svg: any, Circle: any, Path: any, RadialGradient: any, LinearGradient: any, Stop: any, Defs: any, G: any;

if (Platform.OS === 'web') {
  // Use web adapters
  Svg = require('../../../web/src/adapters/react-native-svg').default;
  const { Circle: WebCircle, Path: WebPath } = require('../../../web/src/adapters/react-native-svg');
  Circle = WebCircle;
  Path = WebPath;
  // For web, we'll use regular HTML SVG elements for gradients
} else {
  // Use react-native-svg for mobile
  const svgComponents = require('react-native-svg');
  Svg = svgComponents.default || svgComponents.Svg;
  Circle = svgComponents.Circle;
  Path = svgComponents.Path;
  RadialGradient = svgComponents.RadialGradient;
  LinearGradient = svgComponents.LinearGradient;
  Stop = svgComponents.Stop;
  Defs = svgComponents.Defs;
  G = svgComponents.G;
}

interface ColorsOfLifeLogoProps {
  size?: number;
}

const ColorsOfLifeLogo: React.FC<ColorsOfLifeLogoProps> = ({ size = 100 }) => {
  if (Platform.OS === 'web') {
    // Use the web-specific component
    const WebLogo = require('../../../web/src/components/ColorsOfLifeLogo').default;
    return <WebLogo size={size} />;
  }

  // Mobile version with react-native-svg
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 200 200">
        <Defs>
          <RadialGradient id="gradient1" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#7928CA" stopOpacity={1} />
            <Stop offset="100%" stopColor="#FF0080" stopOpacity={1} />
          </RadialGradient>
          <LinearGradient id="innerGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#7928CA" stopOpacity={1} />
            <Stop offset="50%" stopColor="#FF0080" stopOpacity={1} />
            <Stop offset="100%" stopColor="#FF6B35" stopOpacity={1} />
          </LinearGradient>
        </Defs>
        
        <G id="colors-of-life-logo">
          {/* Outer ring */}
          <Circle cx="100" cy="100" r="95" fill="url(#gradient1)" stroke="white" strokeWidth="2"/>
          
          {/* Inner white circle */}
          <Circle cx="100" cy="100" r="35" fill="white"/>
          
          {/* Color segments */}
          <Path d="M 100 5 A 95 95 0 0 1 169.3 41.2 L 124.6 70.6 A 50 50 0 0 0 100 50 Z" fill="#FF0080"/>
          <Path d="M 169.3 41.2 A 95 95 0 0 1 169.3 158.8 L 124.6 129.4 A 50 50 0 0 0 124.6 70.6 Z" fill="#FF6B35"/>
          <Path d="M 169.3 158.8 A 95 95 0 0 1 30.7 158.8 L 75.4 129.4 A 50 50 0 0 0 124.6 129.4 Z" fill="#4CAF50"/>
          <Path d="M 30.7 158.8 A 95 95 0 0 1 30.7 41.2 L 75.4 70.6 A 50 50 0 0 0 75.4 129.4 Z" fill="#00BCD4"/>
          <Path d="M 30.7 41.2 A 95 95 0 0 1 100 5 L 100 50 A 50 50 0 0 0 75.4 70.6 Z" fill="#7928CA"/>
          
          {/* Inner decorative elements */}
          <Circle cx="100" cy="100" r="15" fill="url(#innerGradient)" opacity={0.8}/>
          <Circle cx="100" cy="100" r="8" fill="white"/>
        </G>
      </Svg>
    </View>
  );
};

export default ColorsOfLifeLogo;