import os
import unittest
from unittest.mock import patch

from main import main, shared_site, site_config, source_url


class SourceTests(unittest.TestCase):
    @patch.dict(os.environ, clear=True)
    @patch('main.requests.get')
    def test_source_priority(self, get):
        get.return_value.status_code = 404
        with self.assertRaisesRegex(ValueError, 'CDN_REPO'):
            source_url()
        os.environ.update(GITHUB_REPOSITORY_OWNER='alice', CDN_REPO='', CDN_SOURCE_URL='')
        self.assertEqual(source_url(), 'https://raw.githubusercontent.com/alice/CDN/main/links/active.json')
        self.assertEqual(get.call_args.args[0], 'https://api.github.com/repos/alice/FriendLinks/contents/config.yml')
        os.environ['DISPATCH_CDN_REPO'] = 'org/published'
        self.assertIn('/org/published/main/', source_url())
        os.environ['CDN_REPO'] = 'org/assets'
        self.assertEqual(source_url(), 'https://raw.githubusercontent.com/org/assets/main/links/active.json')
        os.environ['CDN_SOURCE_URL'] = 'https://example.org/list.json'
        self.assertEqual(source_url(), 'https://example.org/list.json')
        self.assertEqual(get.call_count, 1)

    @patch.dict(os.environ, GITHUB_REPOSITORY_OWNER='alice', FRIEND_LINKS_REPO='team/links', clear=True)
    @patch('main.requests.get')
    def test_follow_upstream_config(self, get):
        get.return_value.content = b'cdn: {repo: org/custom}'
        self.assertEqual(source_url(), 'https://raw.githubusercontent.com/org/custom/main/links/active.json')
        self.assertEqual(get.call_args.args[0], 'https://api.github.com/repos/team/links/contents/config.yml')
        for content in (b'cdn: {repo: ""}', b'issues: {}'):
            get.return_value.content = content
            self.assertIn('/team/CDN/main/', source_url())
        for content in (b'cdn: [broken', b'cdn: {repo: ../other}', b'cdn: {repo: 42}'):
            get.return_value.content = content
            with self.assertRaises(ValueError):
                source_url()
        from requests import Timeout
        get.side_effect = Timeout()
        with self.assertRaisesRegex(ValueError, 'config.yml'):
            source_url()

    @patch.dict(os.environ, CDN_SOURCE_URL='https://example.org/list.json')
    @patch('main.fetch_origin_data', return_value=[])
    @patch('main.load_previous_results', return_value={})
    @patch('main.handle_api_requests', return_value=[])
    @patch('main.save_results')
    def test_status_page_links_to_the_fetched_source(self, save, api, previous, fetch):
        main()
        fetch.assert_called_once_with('https://example.org/list.json')
        self.assertEqual(save.call_args.args[0]['source_url'], 'https://example.org/list.json')

    @patch.dict(os.environ, GITHUB_REPOSITORY='alice/renamed', clear=True)
    def test_site_links_follow_fork(self):
        site = site_config()
        self.assertEqual(site['owner'], 'alice')
        self.assertEqual(site['project'], 'https://github.com/alice/renamed')
        self.assertEqual(site['apply'], 'https://github.com/alice/FriendLinks/issues/new?template=template_friend.yaml')
        os.environ.update(FRIEND_LINKS_REPO='team/links', SITE_NAME='Alice 的博客')
        self.assertEqual(site_config()['owner'], 'Alice 的博客')
        self.assertIn('/team/links/issues/new?', site_config()['apply'])
        os.environ['FRIEND_LINKS_REPO'] = 'invalid'
        with self.assertRaisesRegex(ValueError, 'FRIEND_LINKS_REPO'):
            site_config()

    @patch.dict(os.environ, GITHUB_REPOSITORY='alice/status', clear=True)
    @patch('main.requests.get')
    def test_shared_site_and_local_overrides(self, get):
        url = 'https://example.org/links/active.json'
        get.return_value.json.return_value = {'title': '本站', 'issues_repo': 'org/apply'}
        site = shared_site(url)
        self.assertEqual(get.call_args.args[0], 'https://example.org/links/site.json')
        self.assertEqual(site_config(site)['owner'], '本站')
        self.assertIn('/org/apply/', site_config(site)['apply'])
        os.environ.update(SITE_NAME='Local', FRIEND_LINKS_REPO='me/links')
        self.assertEqual(site_config(site)['owner'], 'Local')
        self.assertIn('/me/links/', site_config(site)['apply'])
        os.environ['SITE_SOURCE_URL'] = 'off'
        self.assertEqual(shared_site(url), {})
        self.assertEqual(get.call_count, 1)

    @patch.dict(os.environ, GITHUB_REPOSITORY='alice/status', clear=True)
    @patch('main.requests.get')
    def test_unavailable_or_invalid_site_does_not_block_status(self, get):
        from requests import Timeout
        get.side_effect = Timeout()
        self.assertEqual(site_config(shared_site('https://cdn.test/active.json'))['owner'], 'alice')
        self.assertEqual(site_config({'title': [], 'issues_repo': 'bad'})['owner'], 'alice')
        self.assertEqual(shared_site('https://cdn.test/other.json'), {})
        self.assertEqual(get.call_count, 1)

    def test_invalid_source(self):
        for settings in ({'CDN_REPO': 'assets'}, {'CDN_SOURCE_URL': 'https://'}):
            with patch.dict(os.environ, settings, clear=True), self.assertRaises(ValueError):
                source_url()
