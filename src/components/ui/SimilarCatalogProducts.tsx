import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { catalogBrowseService } from '../../services/catalogBrowseService';
import { similarCatalogItems, productColors } from '../../lib/catalogDiscovery';
import type { SearchResult } from '../../services/search/GoogleSearchService';
import { formatProductPrice, getProductDisplayTitle, type PresentedProduct } from './productPresentation';
interface Props { product: PresentedProduct; onSelect: (p:SearchResult)=>void; onAvailabilityChange?:(available:boolean)=>void }
export default function SimilarCatalogProducts({product,onSelect,onAvailabilityChange}:Props) {
 const [items,setItems]=useState<SearchResult[]>([]),[loading,setLoading]=useState(true),[opening,setOpening]=useState<string|null>(null),[error,setError]=useState(false),[colorNote,setColorNote]=useState('Explore other brands');
 useEffect(()=>{let active=true;setItems([]);setLoading(true);setError(false);onAvailabilityChange?.(false);
  const {price,...rest}=product;
  void catalogBrowseService.loadIndex().then(index=>{if(active){
    const source=index.find(p=>p.id===product.id||Boolean(product.url&&p.url===product.url));
    const hero={...source,...rest,catalog:{...source?.catalog,...rest.catalog},price:price===undefined?undefined:String(price)} as Partial<SearchResult>;
    const matches=similarCatalogItems(hero,index),colors=productColors(hero);
    setItems(matches);onAvailabilityChange?.(matches.length>0);
    const sameColor=matches.filter(p=>productColors(p).some(c=>colors.includes(c))).length;
    setColorNote(colors.length&&matches.length ? sameColor===0 ? 'Closest styles in other colors' : sameColor<matches.length ? 'Matching colors first, then similar styles' : 'Explore other brands' : 'Explore other brands');
   }})
   .catch(()=>{if(active)setError(true);}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[product.id,onAvailabilityChange]);
 const open=async(item:SearchResult)=>{if(opening)return;setOpening(item.id);setError(false);try{onSelect(await catalogBrowseService.getFullProduct(item));}catch{setError(true);}finally{setOpening(null);}};
 if(!loading&&!items.length&&!error)return null;
 return <View style={styles.section}><Text style={styles.heading}>Similar styles</Text><Text style={styles.subtitle}>{colorNote}</Text>
  {loading?<ActivityIndicator size="small" color="#737985" style={styles.loader}/>:null}
  {items.length?<FlatList key={product.id} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}
   data={items} keyExtractor={item=>item.id} initialNumToRender={4} maxToRenderPerBatch={4} windowSize={3}
   extraData={opening} ItemSeparatorComponent={()=><View style={{width:12}}/>}
   renderItem={({item})=><TouchableOpacity key={item.id} style={styles.card} accessibilityRole="button" accessibilityLabel={`View similar item ${item.title} by ${item.brand}`} accessibilityState={{busy:opening===item.id}} onPress={()=>void open(item)}>
   <View style={styles.photo}><Image source={{uri:item.image}} contentFit="contain" cachePolicy="memory-disk" style={StyleSheet.absoluteFill}/>{opening===item.id?<ActivityIndicator style={StyleSheet.absoluteFill} color="#111827"/>:null}</View>
   <Text style={styles.brand} numberOfLines={1}>{item.brand}</Text><Text style={styles.name} numberOfLines={2}>{getProductDisplayTitle(item)}</Text><Text style={styles.price}>{formatProductPrice(item.price,item.currency)}</Text>
  </TouchableOpacity>} />:null}
  {error?<Text style={styles.error}>Similar items couldn’t load. Reopen this item to try again.</Text>:null}
 </View>;
}
const styles=StyleSheet.create({section:{paddingTop:18,paddingBottom:20,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:'#E4E6EA'},heading:{fontSize:16,fontWeight:'600',color:'#111827',paddingHorizontal:16},subtitle:{fontSize:12,lineHeight:18,color:'#767C87',paddingHorizontal:16,marginTop:3,marginBottom:14},rail:{paddingHorizontal:16},card:{width:138},photo:{height:184,borderRadius:12,overflow:'hidden',backgroundColor:'#F6F6F6'},brand:{fontSize:12,fontWeight:'600',color:'#111827',marginTop:9},name:{fontSize:12,lineHeight:17,color:'#767C87',marginTop:3},price:{fontSize:12,fontWeight:'500',color:'#111827',marginTop:4},loader:{padding:24},error:{fontSize:12,lineHeight:18,color:'#767C87',padding:16}});
