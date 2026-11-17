import importlib.util,sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parents[1]))
spec=importlib.util.spec_from_file_location('expand_style_catalog',Path(__file__).parents[1]/'expand_style_catalog.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class SourceTests(unittest.TestCase):
 def product(self):
  return dict(id=1,title='Pointed pumps',handle='red-pumps',product_type='Dress',body_html='<p>Suede pumps.</p>',tags=[],options=[{'name':'Color','position':1}],variants=[{'id':10,'option1':'Red','price':'49.00','available':False},{'id':11,'option1':'Blue','price':'39.00'}],images=[{'src':'https://img/red.jpg','variant_ids':[10]},{'src':'https://img/blue.jpg','variant_ids':[11]}])
 def test_selected_color_price_and_gallery_are_bound_without_stock_gate(self):
  p=m.shopify_product(self.product(),'ninewest','https://ninewest.com','pump')
  self.assertEqual(p['color'],'Red');self.assertEqual(p['price'],'49.00');self.assertEqual(p['images'],['https://img/red.jpg']);self.assertEqual(p['footwearType'],'pump');self.assertNotIn('sizes',p)
 def test_ambiguous_unbound_multi_color_gallery_is_rejected(self):
  p=self.product();p['images']=[{'src':'https://img/unknown.jpg','variant_ids':[]}]
  self.assertIsNone(m.shopify_product(p,'ninewest','https://ninewest.com','pump'))
 def test_children_are_excluded(self):
  p=self.product();p['title']='Girls pumps'
  self.assertIsNone(m.shopify_product(p,'ninewest','https://ninewest.com','pump'))
 def test_explicit_mens_collection_keeps_its_department(self):
  p=self.product();p.update(title='Suede shirt',product_type='Tops')
  n=m.shopify_product(p,'amiri','https://amiri.com',department='men')
  self.assertEqual(n['department'],'men');self.assertIsNone(n['footwearType'])
  with self.assertRaises(ValueError):m.shopify_product(p,'amiri','https://amiri.com',department='all')
 def test_bestseller_membership_retains_the_official_collection(self):
  url='https://ninewest.com/collections/best-sellers-collection'
  p=m.shopify_product(self.product(),'ninewest','https://ninewest.com','pump',url)
  self.assertEqual(p['trendSources'],[url]);self.assertIn('Retailer best sellers',p['tags'])
if __name__=='__main__':unittest.main()
