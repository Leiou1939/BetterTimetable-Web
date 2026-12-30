import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('preview_auth', pathlib.Path(__file__).with_name('test-auth.py'))
auth = importlib.util.module_from_spec(spec)
spec.loader.exec_module(auth)


class SessionTests(unittest.TestCase):
    def test_expiry_and_revocation(self):
        key = b'k' * 32
        users = {'ZHR': 'oldhash'}
        token = auth.issue(key, 'ZHR', users['ZHR'], 100)
        self.assertTrue(auth.validate(key, token, users, 100))
        self.assertTrue(auth.validate(key, token, users, 100 + auth.TTL - 1))
        self.assertFalse(auth.validate(key, token, users, 100 + auth.TTL))
        self.assertFalse(auth.validate(key, token, {}, 100))
        self.assertFalse(auth.validate(key, token, {'ZHR': 'newhash'}, 100))
        self.assertFalse(auth.validate(b'x' * 32, token, users, 100))
        self.assertFalse(auth.validate(key, token[:-1] + ('0' if token[-1] != '0' else '1'), users, 100))
        self.assertFalse(auth.validate(key, 'malformed', users, 100))

    def test_cookie_and_redirect(self):
        c = auth.cookie(auth.COOKIE, 'token', auth.TTL)
        for attr in ('Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=2592000'):
            self.assertIn(attr, c)
        self.assertEqual(auth.destination('//example.com'), auth.APP)
        self.assertEqual(auth.destination('https://example.com'), auth.APP)
        self.assertEqual(auth.destination('/'), '/')
        self.assertEqual(auth.destination('/ios/app/index.html'), '/ios/app/index.html')

    def test_rate_limit(self):
        auth.FAILURES.clear()
        for _ in range(8):
            self.assertFalse(auth.limit('ip1', 'user', record=True))
        self.assertTrue(auth.limit('ip1', 'user'))
        self.assertFalse(auth.limit('ip2', 'user'))


if __name__ == '__main__':
    unittest.main()
