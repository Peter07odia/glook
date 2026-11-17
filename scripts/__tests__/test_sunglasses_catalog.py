import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0,str(Path(__file__).parents[1]))
import expand_sunglasses_catalog as m


class SunglassesSourcesTests(unittest.TestCase):
    def product(self):
        return {'id':101,'title':'Aviator','handle':'aviator','description':'Metal frame.',
                'variants':[{'id':10,'title':'Black / Grey','options':['Black','Grey'],'price':38100,'sku':'A1','featured_image':{'id':20,'src':'https://img.example/black-front.jpg'}},
                            {'id':11,'title':'Black / Blue','options':['Black','Blue'],'price':40000,'sku':'A2','featured_image':{'id':22,'src':'https://img.example/blue-front.jpg'}}],
                'media':[{'id':20,'media_type':'image','alt':'color: Black / Grey','preview_image':{'src':'https://img.example/black-front.jpg'}},
                         {'id':21,'media_type':'image','alt':'color: Black / Grey','preview_image':{'src':'https://img.example/black-side.jpg'}},
                         {'id':22,'media_type':'image','alt':'color: Black / Blue','preview_image':{'src':'https://img.example/blue-front.jpg'}}]}

    def source(self,currency='CAD'):
        product=self.product()
        money={'id':101,'variants':[{'id':10,'price':{'amount':381,'currencyCode':'CAD'}},{'id':11,'price':{'amount':400,'currencyCode':'CAD'}}]}
        schema={'@type':'Product','offers':{'priceCurrency':currency,'price':'381'}}
        return '<meta property="og:price:currency" content="USD"><script>var product='+json.dumps(product)+';var money='+json.dumps(money)+'</script><script type="application/ld+json">'+json.dumps(schema)+'</script>'

    def test_selected_color_gallery_does_not_mix_lens_colors(self):
        p=self.product()
        self.assertEqual(m.selected_gallery(p,p['variants'][0]),['https://img.example/black-front.jpg','https://img.example/black-side.jpg'])
        self.assertEqual(m.selected_gallery(p,p['variants'][1]),['https://img.example/blue-front.jpg'])

    def test_regional_product_money_wins_over_base_currency_meta(self):
        rows=m.extract_offers('illesteva',self.source(),{'id':101,'title':'Aviator'},['men','women'])
        self.assertEqual(len(rows),4)
        self.assertEqual((rows[0]['currency'],rows[0]['price'],rows[0]['country']),('CAD',381,'CA'))
        self.assertTrue(all('?variant=' in row['url'] for row in rows))

    def test_disagreeing_currencies_do_not_get_relabelled(self):
        self.assertEqual(m.extract_offers('illesteva',self.source('USD'),{'id':101,'title':'Aviator'},['men']),[])

    def test_verified_unisex_offers_get_distinct_ids_and_same_real_shopping_link(self):
        rows=m.extract_offers('illesteva',self.source(),{'id':101,'title':'Aviator'},['men','women'])[:2]
        products=[m.normalize('illesteva',row,row['country']) for row in rows]
        self.assertNotEqual(products[0]['id'],products[1]['id'])
        self.assertEqual(products[0]['url'],products[1]['url'])
        self.assertEqual({p['catalog']['department'] for p in products},{'men','women'})
        self.assertTrue(all(p['catalog']['kind']=='accessories' for p in products))

    def test_unknown_gender_and_optical_products_are_not_assigned_to_both_departments(self):
        self.assertEqual(m.departments('diff',{'tags':[]}),[])
        self.assertEqual(m.departments('lespecs',{'tags':['Gender:Female']}),['women'])
        self.assertEqual(m.departments('lespecs',{'tags':['Gender:Uni-Sex']}),['men','women'])
        self.assertFalse(m.eligible('lespecs',{'title':'Frames','product_type':'Le Specs Optical','tags':['Class:Optical']}))
        self.assertFalse(m.eligible('quay',{'title':'Kids sunglasses','product_type':'Sunglasses','tags':[]}))


if __name__=='__main__':unittest.main()
