import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parents[1]))
from catalog_background import extract_page
from finder_product_sources import extract_finder_product


class FinderCurrencyTests(unittest.TestCase):
    def page(self, currency, price='22.95'):
        return '<script type="application/ld+json">'+json.dumps({
            '@type':'Product','name':'Red vest','sku':'vest-red',
            'color':'Red','image':['https://cdn.shopify.com/s/files/red.jpg'],
            'offers':{'price':price,'priceCurrency':currency},
        })+'</script>'

    def test_catalog_retains_its_existing_currency_gate(self):
        for currency in ('USD','CAD'):
            self.assertIsNotNone(extract_page(self.page(currency),'https://shop.example/products/vest','test','men'))
        for currency in ('EUR','GBP','JPY','INR'):
            self.assertIsNone(extract_page(self.page(currency),'https://shop.example/products/vest','test','men'))

    def test_only_finder_accepts_additional_source_currencies_without_inventing_a_country(self):
        for currency in ('USD','CAD','EUR','GBP','JPY','INR','AED'):
            result=extract_finder_product(self.page(currency),'https://shop.example/products/vest','test')
            self.assertEqual(result['currency'],currency)
            self.assertEqual(result['price'],'22.95')
            self.assertIsNone(result['country'])
            self.assertEqual(result['shippingToUser'],'unknown')
        normalized=extract_finder_product(self.page(' eur '),'https://shop.example/products/vest','test')
        self.assertEqual(normalized['currency'],'EUR')

    def test_missing_ambiguous_invalid_money_and_surface_are_rejected(self):
        for currency in (None,'$','ZZZ','XXX'):
            self.assertIsNone(extract_finder_product(self.page(currency),'https://shop.example/products/vest','test'))
        for price in ('NaN','Infinity','-5','free',None):
            self.assertIsNone(extract_finder_product(self.page('EUR',price),'https://shop.example/products/vest','test'))
        with self.assertRaises(ValueError):
            extract_page(self.page('EUR'),'https://shop.example/products/vest','test','men',surface='typo')


if __name__=='__main__':unittest.main()
