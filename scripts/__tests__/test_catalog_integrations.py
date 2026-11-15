import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('catalog', Path(__file__).resolve().parents[1]/'catalog_integrations.py')
catalog = importlib.util.module_from_spec(spec)
spec.loader.exec_module(catalog)


class CatalogTests(unittest.TestCase):
    def test_empty_terminal_page_required_even_after_short_page(self):
        seen = []
        def fetch(page):
            seen.append(page)
            return [{'id': page}] if page < 3 else []
        rows, pages = catalog.collect_pages(fetch)
        self.assertEqual(seen, [1, 2, 3])
        self.assertEqual(len(rows), 2)
        self.assertEqual(pages[-1]['count'], 0)

    def test_ignored_page_parameter_is_failure(self):
        with self.assertRaisesRegex(ValueError, 'Repeated'):
            catalog.collect_pages(lambda page: [{'id': 1}])

    def test_overlap_during_catalog_churn_is_not_complete(self):
        with self.assertRaisesRegex(ValueError, 'overlapping'):
            catalog.collect_pages(lambda page: [{'id': 1}, {'id': page+1}])

    def test_safety_ceiling_cannot_silently_truncate(self):
        with self.assertRaisesRegex(ValueError, 'incomplete'):
            catalog.collect_pages(lambda page: [{'id': page}], max_pages=2)

    def fixture(self):
        return dict(id=1, title='Midi dress', handle='midi-dress', product_type='Dresses',
            options=[dict(name='Size', position=1), dict(name='Color', position=2)],
            body_html='<p>A dress.</p>', images=[], variants=[dict(id=9, option1='M', option2='Red',
            price='49.90', available=False)])

    def test_sold_out_variant_preserved_and_unknown_quantity_not_invented(self):
        p = catalog.normalize_shopify(self.fixture(), 'https://example.com', 'USD')
        self.assertEqual(p['variants'][0]['options'], {'Size': 'M', 'Color': 'Red'})
        self.assertFalse(p['variants'][0]['available'])
        self.assertIsNone(p['variants'][0]['quantity'])
        self.assertEqual(p['variants'][0]['price'], '49.90')

    def test_missing_stock_is_not_assumed_available(self):
        p = self.fixture(); del p['variants'][0]['available']
        with self.assertRaisesRegex(ValueError, 'availability missing'):
            catalog.normalize_shopify(p, 'https://example.com', 'USD')

    def test_children_and_accessories_not_in_adult_clothing(self):
        self.assertEqual(catalog.classify(dict(title='Baby knit dress')), 'children')
        self.assertEqual(catalog.classify(dict(title='Gold earrings')), 'non-clothing-or-underwear')
        self.assertEqual(catalog.classify(dict(title='Satin maxi dress')), 'adult-clothing')
        self.assertEqual(catalog.classify(dict(title='Halterneck mini dress in baby pink')), 'adult-clothing')

    def test_failed_refresh_preserves_previous_complete_pointer(self):
        import tempfile
        from unittest.mock import patch, Mock
        import json
        with tempfile.TemporaryDirectory() as directory:
            pointer = Path(directory)/'meshki'/'US'/'latest-complete.json'
            pointer.parent.mkdir(parents=True)
            pointer.write_text(json.dumps({'run':'previous-good'}))
            session = Mock()
            with patch.object(catalog.requests, 'Session', return_value=session), \
                 patch.object(catalog.Transport, 'get', side_effect=ValueError('Access/rate limit: HTTP 403')):
                report = catalog.shopify_run('meshki', directory, 'new-failed', 'US')
            self.assertFalse(report['complete'])
            self.assertEqual(json.loads(pointer.read_text()), {'run':'previous-good'})

    def test_http_200_verification_header_is_not_product_success(self):
        import tempfile
        from unittest.mock import patch, Mock
        response=Mock(status_code=200,content=b'challenge',
                      headers={'x-amzn-waf-action':'challenge'})
        session=Mock();session.get.return_value=response
        with tempfile.TemporaryDirectory() as directory:
            catalog.LOCAL.session=session
            with self.assertRaisesRegex(ValueError,'Access/rate limit'):
                catalog.Transport(directory).get('https://example.com/product')

    def test_refresh_detects_stock_change_and_removal(self):
        p = catalog.normalize_shopify(self.fixture(), 'https://example.com', 'USD')
        import copy
        new = copy.deepcopy(p); new['variants'][0]['available'] = True
        diff = catalog.compare_snapshots([p], [new])
        self.assertEqual(diff['changed'], ['1'])
        self.assertEqual(catalog.compare_snapshots([p], [])['removed'], ['1'])


if __name__ == '__main__':
    unittest.main()
