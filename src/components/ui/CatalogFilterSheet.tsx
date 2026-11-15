import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronDown, ChevronUp, X, Check } from 'lucide-react-native';
import { COLOR_SWATCHES, FOOTWEAR_TYPES, PRICE_BRACKETS, EMPTY_CATALOG_FILTERS, type CatalogFilters } from '../../lib/catalogDiscovery';
interface Props { defaultDepartment?: CatalogFilters['department']; visible: boolean; value: CatalogFilters; facets: { brands: string[]; colors: string[]; styles: string[]; footwearTypes?: string[] }; count: number; onChange: (f: CatalogFilters)=>void; onClose: ()=>void }
const LABELS: Record<string,string> = { all:'All', women:'Women', men:'Men', recommended:'Recommended', newest:'Recently added' };
export default function CatalogFilterSheet({visible,value,facets,count,onChange,onClose,defaultDepartment='all'}:Props) {
 const [open,setOpen]=useState<string|null>(null),[draft,setDraft]=useState({...EMPTY_CATALOG_FILTERS,...value});
 useEffect(()=>{if(visible)setDraft({...EMPTY_CATALOG_FILTERS,...value});},[visible,value]);
 // Live preview lets the footer count and available facets remain truthful.
 const update=(patch:Partial<CatalogFilters>)=>{const next={...draft,...patch};setDraft(next);onChange(next);};
 useEffect(()=>{if(visible)setOpen(null);},[visible]);
 const toggle=(key:'brands'|'colors'|'styles',name:string)=>update({[key]:draft[key].includes(name)?draft[key].filter(v=>v!==name):[...draft[key],name]});
 const select=(key:'department'|'sort'|'priceBracket',option:string)=>{
  if(key==='department'){update({department:option as CatalogFilters['department'],brands:[],colors:[],styles:[]});return;}
  if(key==='priceBracket'){update({priceBracket:option as CatalogFilters['priceBracket']});return;}
  update({sort:option as CatalogFilters['sort']});
 };
 const choices=(key:'department'|'sort'|'priceBracket',options:string[])=> <View style={styles.wrap}>{options.map(option=><TouchableOpacity key={option} accessibilityRole="button" accessibilityLabel={key==='priceBracket'?PRICE_BRACKETS[option as CatalogFilters['priceBracket']].label:LABELS[option]||option} accessibilityState={{selected:draft[key]===option}} onPress={()=>select(key,option)} style={[styles.pill,draft[key]===option&&styles.selected]}><Text style={[styles.pillText,draft[key]===option&&styles.selectedText]}>{key==='priceBracket'?PRICE_BRACKETS[option as CatalogFilters['priceBracket']].label:LABELS[option]||option}</Text></TouchableOpacity>)}</View>;
 const section=(label:string,summary:string,body:React.ReactNode)=><View key={label} style={styles.section}>
  <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${label} filter`} accessibilityState={{expanded:open===label}} onPress={()=>setOpen(open===label?null:label)} style={styles.row}>
   <Text style={styles.label}>{label}</Text><Text numberOfLines={1} style={styles.summary}>{summary}</Text>{open===label?<ChevronUp size={17} color="#727780"/>:<ChevronDown size={17} color="#727780"/>}
  </TouchableOpacity>{open===label?<View style={styles.body}>{body}</View>:null}
 </View>;
 return <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
  <SafeAreaView edges={['top','bottom']} style={styles.screen}>
   <View style={styles.header}><Text style={styles.title}>Filters</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Close filters" onPress={onClose} style={styles.close}><X size={22}/></TouchableOpacity></View>
   <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    {section('Department',LABELS[draft.department],choices('department',['all','women','men']))}
    {facets.footwearTypes?.length ? section('Shoe type',(draft.shoeTypes||[]).map(v=>FOOTWEAR_TYPES[v]).join(', ')||'Any',<View style={styles.wrap}>{facets.footwearTypes.map(type=><TouchableOpacity key={type} accessibilityRole="button" accessibilityLabel={`Filter shoe type ${FOOTWEAR_TYPES[type]}`} accessibilityState={{selected:draft.shoeTypes?.includes(type)||false}} onPress={()=>update({shoeTypes:draft.shoeTypes?.includes(type)?draft.shoeTypes.filter(v=>v!==type):[...(draft.shoeTypes||[]),type]})} style={[styles.pill,draft.shoeTypes?.includes(type)&&styles.selected]}><Text style={[styles.pillText,draft.shoeTypes?.includes(type)&&styles.selectedText]}>{FOOTWEAR_TYPES[type]}</Text></TouchableOpacity>)}</View>) : null}
    {section('Brands',draft.brands.join(', ')||'All available',<View style={styles.wrap}>{facets.brands.map(brand=><TouchableOpacity key={brand} accessibilityRole="button" accessibilityLabel={`Filter brand ${brand}`} accessibilityState={{selected:draft.brands.includes(brand)}} onPress={()=>toggle('brands',brand)} style={[styles.pill,draft.brands.includes(brand)&&styles.selected]}><Text style={[styles.pillText,draft.brands.includes(brand)&&styles.selectedText]}>{brand}</Text></TouchableOpacity>)}</View>)}
    {section('Color',draft.colors.join(', ')||'Any',<View style={styles.wrap}>{facets.colors.map(color=>{const selected=draft.colors.includes(color);return <TouchableOpacity key={color} accessibilityRole="button" accessibilityLabel={`Filter color ${color}`} accessibilityState={{selected}} onPress={()=>toggle('colors',color)} style={[styles.colorPill,selected&&{borderColor:'#111827',backgroundColor:COLOR_SWATCHES[color]}]}>
     {selected?<Check size={14} color={['Black','Brown','Blue','Red','Green','Purple'].includes(color)?'#fff':'#111827'}/>:<View style={[styles.swatch,{backgroundColor:COLOR_SWATCHES[color]}]}/>}
     <Text style={[styles.pillText,selected&&['Black','Brown','Blue','Red','Green','Purple'].includes(color)&&styles.selectedText]}>{color}</Text></TouchableOpacity>;})}</View>)}
    {section('Style',draft.styles.join(', ')||'Any',<View style={styles.wrap}>{facets.styles.map(style=><TouchableOpacity key={style} accessibilityRole="button" accessibilityLabel={`Filter style ${style}`} accessibilityState={{selected:draft.styles.includes(style)}} onPress={()=>toggle('styles',style)} style={[styles.pill,draft.styles.includes(style)&&styles.selected]}><Text style={[styles.pillText,draft.styles.includes(style)&&styles.selectedText]}>{style}</Text></TouchableOpacity>)}</View>)}
    {section('Price',(PRICE_BRACKETS[draft.priceBracket] || PRICE_BRACKETS.all).label,<>
     {choices('priceBracket',Object.keys(PRICE_BRACKETS))}
     <Text style={styles.hint}>Brackets use each item’s listed price.</Text>
    </>)}
    {section('Sort',LABELS[draft.sort],choices('sort',['recommended','newest']))}
   </ScrollView>
   <View style={styles.footer}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Reset filters" onPress={()=>update({...EMPTY_CATALOG_FILTERS,department:defaultDepartment,shoeTypes:[]})} style={styles.reset}><Text style={styles.resetText}>Reset</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" accessibilityLabel={`Show ${count} items`} onPress={onClose} style={styles.apply}><Text style={styles.selectedText}>Show {count.toLocaleString()} items</Text></TouchableOpacity></View>
  </SafeAreaView>
 </Modal>;
}
const styles=StyleSheet.create({screen:{flex:1,backgroundColor:'#fff'},header:{paddingHorizontal:20,minHeight:60,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},title:{fontSize:20,fontWeight:'600',color:'#111827'},close:{width:44,height:44,alignItems:'center',justifyContent:'center'},content:{paddingHorizontal:20,paddingBottom:24},section:{borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'#E2E4E8'},row:{minHeight:60,flexDirection:'row',alignItems:'center',gap:12},label:{fontSize:15,fontWeight:'500',color:'#111827'},summary:{flex:1,textAlign:'right',fontSize:13,color:'#747984'},body:{paddingBottom:20,gap:12},wrap:{flexDirection:'row',flexWrap:'wrap',gap:8},pill:{paddingHorizontal:13,paddingVertical:10,borderRadius:22,borderWidth:1,borderColor:'#E0E2E6',backgroundColor:'#FAFAFA'},pillText:{fontSize:13,color:'#222833'},selected:{backgroundColor:'#111827',borderColor:'#111827'},selectedText:{color:'#fff',fontSize:13,fontWeight:'500'},colorPill:{paddingHorizontal:12,minHeight:40,borderRadius:22,borderWidth:1,borderColor:'#E0E2E6',flexDirection:'row',alignItems:'center',gap:7},swatch:{width:13,height:13,borderRadius:7,borderWidth:StyleSheet.hairlineWidth,borderColor:'#B5B8BC'},hint:{fontSize:12,lineHeight:18,color:'#747984'},footer:{flexDirection:'row',gap:12,padding:16,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:'#E2E4E8'},reset:{minHeight:48,paddingHorizontal:20,justifyContent:'center'},resetText:{fontSize:14,color:'#111827'},apply:{flex:1,minHeight:48,borderRadius:26,alignItems:'center',justifyContent:'center',backgroundColor:'#111827'}});
