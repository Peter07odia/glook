import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parents[1]))
import expand_brand_catalog as m


class BrandCatalogTests(unittest.TestCase):
    def schema(self,currency='CAD',price=112,handle='black-dress'):
        return '<script type="application/ld+json">'+json.dumps({'@type':'ProductGroup','hasVariant':[{'@type':'Product','url':'https://shop.example/products/'+handle+'?variant=10','offers':{'@type':'Offer','priceCurrency':currency,'price':price}}]})+'</script>'

    def seed(self):
        return {'title':'Black Dress','handle':'black-dress','product_type':'Dresses','vendor':'Princess Polly','body_html':'<p>Selected black dress</p>','options':[{'name':'Color','position':1}],
                'variants':[{'id':10,'option1':'Black','price':'80.00'},{'id':11,'option1':'Red','price':'90.00'}],
                'images':[{'src':'https://img.example/black-front.jpg','variant_ids':[10]},{'src':'https://img.example/black-back.jpg','variant_ids':[10]},{'src':'https://img.example/red.jpg','variant_ids':[11]}]}

    def test_variant_product_url_supplies_parent_bound_offer_currency(self):
        rows=m.extract_shopify('princesspolly',self.schema(),self.seed(),['women'],'https://shop.example/products/black-dress')
        self.assertEqual(len(rows),1)
        self.assertEqual((rows[0]['price'],rows[0]['currency'],rows[0]['country']),(112,'CAD','CA'))
        self.assertEqual(rows[0]['images'],['https://img.example/black-front.jpg','https://img.example/black-back.jpg'])
        self.assertEqual(rows[0]['url'],'https://shop.example/products/black-dress?variant=10')

    def test_unrelated_product_or_unsupported_currency_cannot_supply_price(self):
        for source in [self.schema(handle='red-dress'),self.schema(currency='EUR')]:
            with self.assertRaises(ValueError):m.schema_offers(source,'black-dress')

    def test_unisex_is_explicit_and_gets_distinct_department_offers(self):
        self.assertEqual(m.departments('jaded',{'tags':[]}),[])
        deps=m.departments('jaded',{'tags':['unisex']})
        rows=m.extract_shopify('jaded',self.schema(),self.seed(),deps,'https://shop.example/products/black-dress')
        normalized=[m.normalize('jaded',r,r['country'])for r in rows]
        self.assertEqual(len({p['id']for p in normalized}),2)
        self.assertEqual({p['catalog']['department']for p in normalized},{'men','women'})

    def test_store_brand_does_not_replace_other_manufacturers(self):
        self.assertFalse(m.allowed_vendor('princesspolly',{'vendor':'Therapy'}))
        self.assertFalse(m.allowed_vendor('kith',{'vendor':'Agolde'}))
        self.assertTrue(m.allowed_vendor('kith',{'vendor':'Kith Women'}))

    def test_singular_source_pant_is_clothing(self):
        self.assertEqual(m.category({'title':'COTTON FLEECE STRAIGHT LEG PANT','productType':'BOTTOMS'}),'trousers')

    def test_source_accessory_pin_set_is_not_a_clothing_set(self):
        self.assertEqual(m.category({'title':'HEIRLOOM PIN SET - BRUSHED BRASS','productType':'ACCESSORIES'}),'accessories')

    def test_all_price_levels_remain_eligible(self):
        rows=m.extract_shopify('represent',self.schema(price=2200),self.seed(),['men'],'https://shop.example/products/black-dress')
        self.assertEqual(rows[0]['price'],2200)


if __name__=='__main__':unittest.main()
