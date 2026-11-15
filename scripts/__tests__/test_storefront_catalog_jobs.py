import sys
from pathlib import Path
import unittest
from unittest.mock import patch, Mock
import tempfile
import json
import contextlib
import io

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import collect_storefront_catalogs as jobs


class JobTests(unittest.TestCase):
    def test_completed_products_resume_without_network_and_progress_report_is_valid(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            url = 'https://us.boohoo.com/product/boohoo-maxi-dress_test'
            d = root/'discovery'/'boohoo';d.mkdir(parents=True)
            (d/'product-links.json').write_text(json.dumps([url]))
            product = dict(id='p',name='Maxi dress',description='A dress',categories=[],variants=[
                dict(id='sku',sku='sku',attributes=dict(size='M',colour='red',department='Clothing',categoryTaxonomy='Dresses'),
                     prices=dict(centAmount=4990,currencyCode='USD',country='us',fractionalDigits=2),
                     isOnStock=False,availableQuantity=0,images=[])])
            response = Mock();response.json.return_value={'product':product}
            with patch.object(jobs.Transport,'get',return_value=response) as get,contextlib.redirect_stdout(io.StringIO()):
                first = jobs.run('boohoo',root,1,'test')
                second = jobs.run('boohoo',root,1,'test')
            self.assertEqual(get.call_count,1)
            self.assertTrue(first['productTraversalComplete'])
            self.assertEqual(second['processed'],1)
            self.assertEqual(second['variantCount'],1)
            self.assertFalse(second['productionReady'])
            self.assertTrue((root/'boohoo/US/latest-traversed.json').exists())

    def test_access_limit_stops_store_and_does_not_commit_completion(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);d=root/'discovery'/'boohoo';d.mkdir(parents=True)
            (d/'product-links.json').write_text(json.dumps(['https://us.boohoo.com/product/boohoo-maxi-dress_test']))
            with patch.object(jobs.Transport,'get',side_effect=ValueError('Access/rate limit: HTTP 429')),contextlib.redirect_stdout(io.StringIO()):
                report=jobs.run('boohoo',root,1,'test')
            self.assertEqual(report['state'],'access-limited')
            self.assertEqual(report['failures'],1)
            self.assertFalse((root/'boohoo/US/latest-traversed.json').exists())


if __name__=='__main__':
    unittest.main()
