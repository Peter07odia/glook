import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from link_catalog_colors import simple_family,key,Families
class CatalogColorTests(unittest.TestCase):
 def test_same_meshki_style_and_base_title_share_family(self):
  a=simple_family('meshki',{'title':'Milasandra Pleated Knit Dress - Plum','variants':[{'sku':'DR11226KD8-PLM-XXS'}]})
  b=simple_family('meshki',{'title':'Milasandra Pleated Knit Dress - Ivory','variants':[{'sku':'DR11226KD8-IVR-XXS'}]})
  self.assertEqual(a[0],b[0]);self.assertEqual(a[1],'Plum');self.assertEqual(b[1],'Ivory')
 def test_matching_names_do_not_override_different_retailer_style_ids(self):
  a=simple_family('meshki',{'title':'Knit Dress - Plum','variants':[{'sku':'DR1234-PLM-S'}]})
  b=simple_family('meshki',{'title':'Knit Dress - Ivory','variants':[{'sku':'DR5678-IVR-S'}]})
  self.assertNotEqual(a[0],b[0])
 def test_gap_product_query_identifies_actual_product(self):
  self.assertNotEqual(key('gap','US','https://gap.com/browse/product.do?pid=123'),key('gap','US','https://gap.com/browse/product.do?pid=456'))
 def test_footwear_requires_explicit_group_tag_matching_product_name(self):
  self.assertEqual(simple_family('stevemadden',{'title':'DAVINA BLACK PATENT','tags':['YGroup_davina','*unrelated style*'],'color':'BLACK PATENT'}),('retailer-group:davina','BLACK PATENT'))
  self.assertEqual(simple_family('stevemadden',{'title':'DAVINA BLACK PATENT','tags':['YGroup_other']}),(None,None))
 def test_only_explicit_peer_links_are_unioned(self):
  families=Families();families.union('prada:US:a','prada:US:b')
  self.assertEqual(families.find('prada:US:a'),families.find('prada:US:b'))
  self.assertNotEqual(families.find('prada:US:a'),families.find('prada:CA:b'))
if __name__=='__main__':unittest.main()
