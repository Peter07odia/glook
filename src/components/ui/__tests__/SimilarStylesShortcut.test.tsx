import React from 'react';
import {AccessibilityInfo,Animated,AppState,Text,TouchableOpacity} from 'react-native';
import {act,create,type ReactTestRenderer} from 'react-test-renderer';
import SimilarStylesShortcut from '../SimilarStylesShortcut';
describe('Similar styles arrow motion',()=>{
 let renderer:ReactTestRenderer;
 beforeEach(()=>{AppState.currentState='active';jest.spyOn(AccessibilityInfo,'addEventListener').mockReturnValue({remove:jest.fn()} as unknown as ReturnType<typeof AccessibilityInfo.addEventListener>);jest.spyOn(AppState,'addEventListener').mockReturnValue({remove:jest.fn()});});
 afterEach(async()=>{await act(async()=>renderer?.unmount());jest.restoreAllMocks();});
 it('stays still and jumps without animation with Reduce Motion enabled',async()=>{
  jest.spyOn(AccessibilityInfo,'isReduceMotionEnabled').mockResolvedValue(true);const loop=jest.spyOn(Animated,'loop'),press=jest.fn();
  await act(async()=>{renderer=create(<SimilarStylesShortcut visible onPress={press}/>);});
  expect(renderer.root.findAllByType(Text)).toHaveLength(0);
  await act(async()=>{renderer.root.findByType(TouchableOpacity).props.onPress();});
  expect(loop).not.toHaveBeenCalled();expect(press).toHaveBeenCalledWith(false);
 });
 it('pulses only while visible and stops on dismissal',async()=>{
  jest.spyOn(AccessibilityInfo,'isReduceMotionEnabled').mockResolvedValue(false);const start=jest.fn(),stop=jest.fn();
  jest.spyOn(Animated,'loop').mockReturnValue({start,stop,reset:jest.fn()});
  await act(async()=>{renderer=create(<SimilarStylesShortcut visible onPress={jest.fn()}/>);});
  expect(start).toHaveBeenCalledTimes(1);
  await act(async()=>{renderer.update(<SimilarStylesShortcut visible={false} onPress={jest.fn()}/>);});
  expect(stop).toHaveBeenCalled();expect(renderer.toJSON()).toBeNull();
 });
});
