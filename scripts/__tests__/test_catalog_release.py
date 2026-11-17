import importlib.util, unittest, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parents[1]))
spec=importlib.util.spec_from_file_location('catalog_release',Path(__file__).parents[1]/'catalog_release.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class ReleaseTests(unittest.TestCase):
 def item(self,**extra):return dict(id='1',title='Satin maxi dress',url='https://shop.example/products/dress',department='women',price=50,currency='USD',images=['https://img.example/front.jpg'],description='Satin fabric.',**extra)
 def test_stock_is_not_a_gate(self):
  p=m.normalize('dynamite',self.item(),collected='2026-11-15T00:00:00Z')
  self.assertEqual(p['price'],'50.00');self.assertNotIn('sizes',p['enrichedData']);self.assertEqual(p['catalog']['category'],'dresses')
 def test_wrong_currency_and_children_are_rejected(self):
  p=self.item();p['currency']='CAD';self.assertIsNone(m.normalize('dynamite',p))
  p=self.item();p['title']='Girls satin dress';self.assertIsNone(m.normalize('dynamite',p))
 def test_selected_color_photo_and_price_stay_together(self):
  p=self.item();p['url']+='?colour=stone';p['variants']=[{'colorCode':'black','price':30,'currency':'USD','images':['https://img/black']},{'colorCode':'stone','color':'Stone','price':42,'currency':'USD','images':['https://img/stone']}]
  n=m.normalize('plt',p);self.assertEqual(n['image'],'https://img/stone');self.assertEqual(n['price'],'42.00')
 def test_unknown_selected_color_is_not_guessed(self):
  p=self.item();p['url']+='?colour=stone';p['variants']=[{'colorCode':'black','price':30,'currency':'USD','images':['https://img/black']}]
  self.assertIsNone(m.normalize('plt',p))
 def test_dress_shirt_is_a_top(self):
  p=self.item();p['title']='Luxe Stretch Mandarin Dress Shirt'
  self.assertEqual(m.category(p),'tops')
 def test_printed_shirt_is_not_footwear(self):
  p=self.item();p['title']="Men's Silver Slipper Oversized T-shirt"
  self.assertEqual(m.category(p),'tops')
 def test_department_and_footwear_are_separate(self):
  p=self.item();p['title']="Men's leather boot";p['department']='men'
  n=m.normalize('timberland',p);self.assertEqual(n['catalog']['kind'],'footwear');self.assertEqual(n['catalog']['department'],'men')
 def test_accessories_do_not_capture_clothing_styling_words(self):
  self.assertEqual(m.category({'title':'Satin maxi dress with scarf'}),'dresses')
  self.assertIsNone(m.category({'title':'Cosmetic Pink Cap Sleeve Bandage'}))
  self.assertEqual(m.category({'title':'Leather shoulder bag'}),'accessories')
 def test_jewelry_sets_are_accessories_and_clothing_details_remain_clothing(self):
  for title in ('Came Home Late Bracelet Set','Iced Hoop 5 Piece Earring Set','Layered Ring Set'):
   self.assertEqual(m.category({'title':title}),'accessories')
  self.assertEqual(m.category({'title':'Ring Detail Dress Set'}),'dresses')
 def test_trending_requires_source_tags(self):
  p=self.item();p['tags']=['new-arrivals','TTS Best Sellers','trending']
  n=m.normalize('dynamite',p)
  self.assertEqual(n['catalog']['trendSignals'],['TTS Best Sellers','trending'])
  self.assertEqual(m.normalize('dynamite',self.item())['catalog']['trendSignals'],[])
 def test_explicit_womens_footwear_overrides_ambiguous_dress_product_type(self):
  p=self.item();p.update(title='Gemmha Pointy Toe Pumps',productType='Dress',footwearType='pump',classification='non-clothing-or-underwear')
  n=m.normalize('ninewest',p)
  self.assertEqual(n['catalog']['kind'],'footwear');self.assertEqual(n['catalog']['footwearType'],'pump')
 def test_existing_adult_pumps_are_eligible_without_stock_checks(self):
  p=self.item();p.update(title='Patent leather pumps',classification='non-clothing-or-underwear',url='https://www.miumiu.com/us/en/p/shoe',priceEntries=[{'usage':'Offer','value':'1200'}])
  n=m.normalize('miumiu',p);self.assertEqual(n['catalog']['kind'],'footwear')
 def test_verified_bestseller_collection_provenance_is_preserved(self):
  p=self.item();p.update(tags=['Retailer best sellers'],trendSources=['https://shop.example/collections/best-sellers'])
  n=m.normalize('dynamite',p);self.assertEqual(n['catalog']['trendSources'],p['trendSources'])
 def test_retailer_does_not_replace_explicit_product_brand(self):
  p=self.item();p.update(title='Steve Madden Lythia Lace Platform Pumps')
  n=m.normalize('fashionnova',p);self.assertEqual(n['brand'],'Steve Madden');self.assertEqual(n['catalog']['retailer'],'fashionnova')
 def test_thumbnail_renditions_do_not_become_extra_gallery_photos(self):
  base='https://cdn.shopify.com/s/files/1/test/files/front.jpg?v=123'
  photos=m.urls([base+'&width=461&height=691&crop=center',base+'&width=100&height=150&crop=center'],'https://shop.example')
  self.assertEqual(photos,[base+'&width=1600'])
 def test_retailers_interleave_instead_of_grouping_by_store(self):
  products=[]
  for store in ['one','two']:
   for c in ['tops','dresses']:
    products.append({'id':store+c,'enrichedData':{'images':['img']},'catalog':{'retailer':store,'category':c}})
  self.assertEqual([p['catalog']['retailer'] for p in m.balance(products)],['one','two','one','two'])
 def test_large_womens_collection_does_not_consume_mens_allowance(self):
  products=[{'id':f'{dept}-{i}','enrichedData':{'images':['img']},'catalog':{'retailer':'one','department':dept,'category':'tops','kind':'clothing'}} for dept in ('women','men') for i in range(450)]
  selected=m.balance(products)
  self.assertEqual(sum(p['catalog']['department']=='men' for p in selected),400)
  self.assertEqual(sum(p['catalog']['department']=='women' for p in selected),400)
 def test_expanded_mens_colorways_are_not_cut_back_to_the_old_shoe_sample(self):
  products=[{'id':f'{dept}-{i}','enrichedData':{'images':['img']},'catalog':{'retailer':'nike','department':dept,'category':'footwear','kind':'footwear'}} for dept in ('women','men') for i in range(300)]
  selected=m.balance(products)
  self.assertEqual(sum(p['catalog']['department']=='men' for p in selected),300)
  self.assertEqual(sum(p['catalog']['department']=='women' for p in selected),120)
 def test_stockist_manufacturer_and_actual_retailer_stay_distinct(self):
  p=self.item();p.update(title='Samba OG Shoes',department='men',footwearType='sneaker',brand='Adidas',url='https://size.ca/products/samba',currency='CAD')
  n=m.normalize('sizeca',p,'CA')
  self.assertEqual(n['brand'],'Adidas');self.assertEqual(n['catalog']['retailer'],'sizeca')
  self.assertEqual(n['catalog']['currency'],'CAD');self.assertEqual(n['url'],p['url'])
 def test_football_jerseys_are_clothing(self):
  self.assertEqual(m.category({'title':"Portugal Home Men's Soccer Jersey"}),'tops')
if __name__=='__main__':unittest.main()
