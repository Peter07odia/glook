import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))
import expand_mens_style_catalog as m


class MensStyleSourcesTests(unittest.TestCase):
    def stock_product(self):
        return dict(id=1, title="Nike Air Force 1 '07 White", handle='nike-air-force-1-white', vendor='Nike', product_type='MENS FOOTWEAR',
                    body_html='<p>Leather sneakers.</p>', tags=['Vendor Style_CW2288-111'], options=[{'name':'Color','position':1,'values':['White']}],
                    variants=[{'id':10,'option1':'White','price':'150.00','available':False}],
                    images=[{'src':'https://cdn.shopify.com/s/files/CW2288-111_nike_af1_front.jpg','variant_ids':[]}])

    def test_stockist_price_brand_color_and_link_remain_bound_without_stock_gate(self):
        row=m.stockist_product(self.stock_product(),'sizeca')
        self.assertEqual((row['brand'],row['currency'],row['country'],row['color'],row['price']),('Nike','CAD','CA','White','150.00'))
        self.assertEqual(row['url'],'https://size.ca/products/nike-air-force-1-white')
        self.assertNotIn('Retailer best sellers',row['tags'])

    def test_conflicting_asset_is_removed_instead_of_misrepresenting_an_air_force(self):
        product=self.stock_product()
        wrong={'src':'https://cdn.shopify.com/s/files/FQ8243-025_nike_p6000_front.jpg','variant_ids':[]}
        product['images'].insert(0,wrong)
        row=m.stockist_product(product,'livestock')
        self.assertEqual(len(row['images']),1)
        self.assertIn('CW2288-111',row['images'][0])
        product['images']=[wrong]
        self.assertIsNone(m.stockist_product(product,'livestock'))

    def test_womens_and_child_shoes_do_not_enter_mens_catalog(self):
        for title in ('Nike WMNS Air Force 1','Nike Dunk Low (GS)','Nike Dunk Little Kids'):
            product=self.stock_product();product['title']=title
            self.assertIsNone(m.stockist_product(product,'nrml'))

    def test_ambiguous_multi_color_gallery_is_not_reused(self):
        product=self.stock_product();product['options'][0]['values'].append('Black')
        product['variants'].append({'id':11,'option1':'Black','price':'130.00'})
        self.assertIsNone(m.stockist_product(product,'sizeca'))

    def test_price_is_not_an_eligibility_cutoff(self):
        product=self.stock_product();product['variants'][0]['price']='650.00'
        row=m.stockist_product(product,'sizeca')
        self.assertEqual(row['price'],'650.00')

    def test_mens_sneaker_technology_and_sole_copy_do_not_imply_pumps_or_flats(self):
        self.assertEqual(m.mens_shoe_type('Reebok Pump Omni Zone II',description='A flat rubber sole.'),'sneaker')
        self.assertEqual(m.mens_shoe_type('New Balance 471',description='A flat sole inspired by runners.'),'sneaker')
        self.assertEqual(m.mens_shoe_type('Nike Calm 2.0',description='These slides are comfortable.'),'sandal')

    def test_nike_selected_color_and_full_gallery_are_verified(self):
        product={'styleColor':'CW2288-111','genders':['MEN'],'productInfo':{'fullTitle':"Nike Air Force 1 Men's Shoes",'productDescription':'Leather.'},'prices':{'currency':'USD','currentPrice':115},'productType':'FOOTWEAR','colorDescription':'White/White','contentImages':[{'cardType':'image','properties':{'squarish':{'url':'https://static.nike.com/a/images/t_default/front.jpg'}}},{'cardType':'video','properties':{}},{'cardType':'image','properties':{'squarish':{'url':'https://static.nike.com/a/images/t_default/back.jpg'}}}]}
        source='<script id="__NEXT_DATA__">'+json.dumps({'props':{'pageProps':{'styleColor':'CW2288-111','selectedProduct':product}}})+'</script>'
        row=m.nike_product(source,'https://www.nike.com/t/air-force/CW2288-111','CW2288-111')
        self.assertEqual(len(row['images']),2);self.assertEqual(row['price'],115)
        self.assertTrue(all('/t_PDP_1728_v1/' in url for url in row['images']))
        self.assertEqual(row['trendSources'],[])
        with self.assertRaises(ValueError):m.nike_product(source,'https://www.nike.com/t/air-force/CW2288-001','CW2288-001')


if __name__=='__main__':unittest.main()
