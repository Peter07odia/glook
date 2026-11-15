import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, StyleSheet, TouchableOpacity } from 'react-native';
import Svg, { Path } from 'react-native-svg';
export default function SimilarStylesShortcut({visible,onPress}:{visible:boolean;onPress:(animated:boolean)=>void}){
 const opacity=useRef(new Animated.Value(1)).current;
 const [reduced,setReduced]=useState(true),[active,setActive]=useState(AppState.currentState==='active');
 useEffect(()=>{let mounted=true;void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(mounted)setReduced(value);}).catch(()=>{});
  const motion=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduced),app=AppState.addEventListener('change',state=>setActive(state==='active'));
  return()=>{mounted=false;motion.remove();app.remove();};
 },[]);
 useEffect(()=>{
  opacity.setValue(1);if(!visible||reduced||!active)return;
  const animation=Animated.loop(Animated.sequence([Animated.timing(opacity,{toValue:0.4,duration:850,useNativeDriver:true}),Animated.timing(opacity,{toValue:1,duration:850,useNativeDriver:true})]));
  animation.start();return()=>{animation.stop();opacity.setValue(1);};
 },[visible,reduced,active,opacity]);
 if(!visible)return null;
 return <TouchableOpacity testID="similar-styles-shortcut" accessibilityRole="button" accessibilityLabel="Jump to similar styles" accessibilityHint="Scrolls to similar items in this product view" onPress={()=>onPress(!reduced)} style={styles.button}>
  <Animated.View style={{opacity}}><Svg width={24} height={28} viewBox="0 0 24 28" fill="none">
   <Path d="M4 4l8 8 8-8M4 10l8 8 8-8M4 16l8 8 8-8" stroke="#343434" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" />
  </Svg></Animated.View>
 </TouchableOpacity>;
}
const styles=StyleSheet.create({button:{width:44,height:44,alignItems:'center',justifyContent:'flex-end'}});
