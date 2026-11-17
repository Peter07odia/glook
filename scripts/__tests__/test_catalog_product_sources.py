import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from catalog_product_sources import Document, normalize_remix_product, extract_houseofcb, resolve_flight
from catalog_product_sources import extract_balenciaga


class ProductSourceTests(unittest.TestCase):
    def test_remix_stock_price_and_colour_are_per_variant(self):
        def variant(id, size, available, quantity):
            return dict(id=id, sku=id, attributes=dict(size=size, colourLabel='Red'),
                isOnStock=available, availableQuantity=quantity,
                prices=dict(centAmount=3120, fractionalDigits=2, currencyCode='USD', country='us'), images=[])
        p = normalize_remix_product(dict(id='dress', name='Dress', description='A dress',
            variants=[variant('s','S',True,3),variant('m','M',False,0)]), 'https://example.com/product/dress')
        self.assertEqual([v['available'] for v in p['variants']], [True,False])
        self.assertEqual(p['variants'][0]['price'], '31.2')
        self.assertEqual(p['variants'][1]['reportedQuantity'], 0)

    def test_houseofcb_display_currency_price_wins_over_internal_base(self):
        import json
        data = dict(product_id=1, pageTitle='Dress', currency='USD', rawPriceCurrency=499,
                    rawPrice=332.67, price='USD $499', rawVariants={},
                    sizes=[dict(variantId='m',name='M')], hasStock=1)
        flight = 'a:'+json.dumps(data)+'\n'
        source = '<script>self.__next_f.push('+json.dumps([1,flight])+')</script>'
        p = extract_houseofcb(Document(source), 'https://example.com/dress')
        self.assertEqual(p['price'], 499)
        self.assertIsNone(p['variants'][0]['available'])

    def test_houseofcb_description_text_row_is_resolved(self):
        import json
        text = '<p>Vegan leather midi dress.</p>\n<ul><li>Ruched – “fitted” bodice</li></ul>'
        data = dict(product_id=2, pageTitle='Dress', currency='USD', rawPriceCurrency=1, rawPrice=1,
                    price='USD $1', rawVariants={}, sizes=[], description='$ac')
        size = format(len(text.encode('utf-8')), 'x')
        flight = 'ac:T'+size+','+text+'a:'+json.dumps(data)+'\n'
        source = '<script>self.__next_f.push('+json.dumps([1,flight])+')</script>'
        p = extract_houseofcb(Document(source), 'https://example.com/dress')
        self.assertIn('Vegan leather midi dress.', p['description'])
        self.assertIn('“fitted” bodice', p['description'])
        self.assertNotIn('$ac', p['description'])

    def test_flight_references_are_resolved_without_javascript_execution(self):
        chunks = {'b9': ['$', 'section', None, {'children': {'price': 62}}]}
        self.assertEqual(resolve_flight('$b9:props:children:price',chunks),62)
        self.assertEqual(resolve_flight('$missing:props',chunks),'$missing:props')

    def test_numeric_sku_does_not_hide_group_size_options(self):
        import json
        product={'@type':'Product','sku':'814266102','name':'Hoodie','offers':{},'color':'White'}
        url='https://www.balenciaga.com/en-us/hoodie-white-803264TUVJ99000.html'
        option='https://www.balenciaga.com/on/demandware.store/Product-Variation?dwvar_803264TUVJ99000_size=XS&amp;pid=803264TUVJ99000'
        source='<script type="application/ld+json">'+json.dumps(product)+'</script><select><option value="'+option+'" data-attr-value="XS">XS</option></select>'
        p=extract_balenciaga(Document(source),url)
        self.assertEqual(p['id'],'803264TUVJ99000')
        self.assertEqual(p['variants'][0]['size'],'XS')
        self.assertIsNone(p['variants'][0]['available'])


if __name__ == '__main__':
    unittest.main()
