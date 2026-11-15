import React from 'react';
import {TouchableOpacity} from 'react-native';
import {act,create,type ReactTestRenderer} from 'react-test-renderer';
import ProductColorPicker from '../ProductColorPicker';
import {catalogBrowseService} from '../../../services/catalogBrowseService';
jest.mock('expo-image',()=>({Image:'ExpoImage'}));
jest.mock('../../../services/catalogBrowseService',()=>({catalogBrowseService:{loadIndex:jest.fn(),getFullProduct:jest.fn()}}));
const plum:any={id:'plum',title:'Dress',image:'https://photo/plum',price:'175',url:'https://shop/plum',catalog:{colorFamilyId:'dress',currentColor:'Plum',country:'US',currency:'USD',department:'women'}};
const ivory:any={...plum,id:'ivory',image:'https://photo/ivory',price:'180',url:'https://shop/ivory',catalog:{...plum.catalog,currentColor:'Ivory'}};
describe('product color switching',()=>{
 let renderer:ReactTestRenderer;
 beforeEach(()=>{jest.clearAllMocks();(catalogBrowseService.loadIndex as jest.Mock).mockResolvedValue([plum,ivory]);});
 afterEach(async()=>{await act(async()=>renderer?.unmount());});
 it('hydrates the selected color and returns its own full photos, price and exact link',async()=>{
  const full={...ivory,enrichedData:{images:['https://photo/ivory-front','https://photo/ivory-back']}},select=jest.fn();
  (catalogBrowseService.getFullProduct as jest.Mock).mockResolvedValue(full);
  await act(async()=>{renderer=create(<ProductColorPicker product={plum} maxWidth={200} onSelect={select}/>);});
  expect(renderer.root.findAllByType(TouchableOpacity)).toHaveLength(1);
  await act(async()=>{renderer.root.findByProps({testID:'color-stack'}).props.onPress();});
  const button=renderer.root.findAllByType(TouchableOpacity).find(n=>n.props.accessibilityLabel==='Choose Ivory color')!;
  await act(async()=>{await button.props.onPress();});
  expect(catalogBrowseService.getFullProduct).toHaveBeenCalledWith(ivory);expect(select).toHaveBeenCalledWith(full);
  expect(renderer.root.findByProps({testID:'color-stack'})).toBeTruthy();
 });
 it('ignores a late color response after closing the view',async()=>{
  let resolve!:(p:any)=>void;const select=jest.fn();
  (catalogBrowseService.getFullProduct as jest.Mock).mockReturnValue(new Promise(r=>{resolve=r;}));
  await act(async()=>{renderer=create(<ProductColorPicker product={plum} maxWidth={200} onSelect={select}/>);});
  await act(async()=>{renderer.root.findByProps({testID:'color-stack'}).props.onPress();});
  await act(async()=>{renderer.root.findAllByType(TouchableOpacity)[1].props.onPress();});
  expect(renderer.root.findByProps({testID:'color-stack'}).props.accessibilityState.busy).toBe(true);
  await act(async()=>renderer.unmount());
  await act(async()=>resolve(ivory));expect(select).not.toHaveBeenCalled();
 });
 it('expands the stack and closes it when the current color is chosen without fetching again',async()=>{
  const select=jest.fn();
  await act(async()=>{renderer=create(<ProductColorPicker product={plum} maxWidth={200} onSelect={select}/>);});
  await act(async()=>{renderer.root.findByProps({testID:'color-stack'}).props.onPress();});
  expect(renderer.root.findAllByType(TouchableOpacity)).toHaveLength(2);
  await act(async()=>{renderer.root.findAllByType(TouchableOpacity)[0].props.onPress();});
  expect(renderer.root.findAllByType(TouchableOpacity)).toHaveLength(1);
  expect(catalogBrowseService.getFullProduct).not.toHaveBeenCalled();expect(select).not.toHaveBeenCalled();
 });
 it('hides unsupported colors',async()=>{
  (catalogBrowseService.loadIndex as jest.Mock).mockResolvedValue([plum]);
  await act(async()=>{renderer=create(<ProductColorPicker product={plum} maxWidth={200} onSelect={jest.fn()}/>);});
  expect(renderer.toJSON()).toBeNull();
 });
});
