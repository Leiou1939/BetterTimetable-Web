"""Loopback-only session gateway for password-protected preview deployments."""
import base64
import hashlib
import hmac
import html
import os
import secrets
import time
from collections import defaultdict, deque
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

LOGIN = '/ios/app/login'
APP = '/ios/app/'
COOKIE = '__Host-bt-preview'
CSRF = '__Host-bt-preview-csrf'
TTL = 30 * 86400
AUTH_FILE = Path(os.getenv('BT_AUTH_FILE', '/etc/nginx/te5t.htpasswd'))
STATE = Path(os.getenv('STATE_DIRECTORY', '/var/lib/bt-preview-auth'))
FAILURES = defaultdict(deque)
WINDOW = 900


def accounts():
    return dict(line.split(':', 1) for line in AUTH_FILE.read_text().splitlines() if ':' in line)


def secret_key():
    path = STATE / 'session.key'
    if not path.exists():
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'wb') as f:
            f.write(secrets.token_bytes(32))
    key = path.read_bytes()
    if len(key) != 32:
        raise RuntimeError('invalid session key')
    return key


def signature(key, payload, password_hash):
    return hmac.new(key, payload.encode() + b'\0' + password_hash.encode(), hashlib.sha256).hexdigest()


def issue(key, username, password_hash, now=None):
    username = base64.urlsafe_b64encode(username.encode()).decode().rstrip('=')
    payload = f'{username}.{int(time.time() if now is None else now) + TTL}.{secrets.token_hex(16)}'
    return payload + '.' + signature(key, payload, password_hash)


def validate(key, token, users, now=None):
    try:
        name, expiry, nonce, sig = token.split('.')
        username = base64.urlsafe_b64decode(name + '=' * (-len(name) % 4)).decode()
        expiry = int(expiry)
        current = int(time.time() if now is None else now)
        if not current < expiry <= current + TTL or username not in users:
            return False
        return hmac.compare_digest(signature(key, f'{name}.{expiry}.{nonce}', users[username]), sig)
    except (ValueError, UnicodeError, TypeError):
        return False


def destination(value):
    return value if value in ('/', APP, APP + 'index.html') else APP


def cookie(name, value, age):
    return f'{name}={value}; Path=/; Max-Age={age}; Secure; HttpOnly; SameSite=Lax'


def read_cookies(header):
    c = SimpleCookie()
    try:
        c.load(header or '')
    except Exception:
        pass
    return {name: morsel.value for name, morsel in c.items()}


def rate_keys(ip, user):
    return (('ip', ip), ('user', user))


def limit(ip, user, record=False):
    now = time.monotonic()
    for k in list(FAILURES):
        q = FAILURES[k]
        while q and q[0] <= now - WINDOW:
            q.popleft()
        if not q:
            del FAILURES[k]
    keys = rate_keys(ip, user)
    if len(FAILURES) > 4096 or any(len(FAILURES.get(k, ())) >= n for k, n in zip(keys, (8, 25))):
        return True
    if record:
        for k in keys:
            FAILURES[k].append(now)
    return False


def page(csrf, next_path, message=''):
    escape = html.escape
    return f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>星启课表 · 测试登录</title><style>
*{{box-sizing:border-box}}body{{margin:0;min-height:100dvh;display:grid;place-items:center;background:#f5f7fb;color:#183044;font:16px system-ui,-apple-system,sans-serif;padding:24px}}main{{width:min(100%,360px);background:white;padding:28px;border-radius:24px;box-shadow:0 12px 45px #18304412}}h1{{font-size:24px;margin:0 0 6px}}p{{color:#607487;font-size:14px;margin:0 0 25px}}label{{display:block;font-size:14px;font-weight:650;margin:14px 0 7px}}input,button{{width:100%;font:inherit;border-radius:12px;padding:13px;border:1px solid #d6e0e9}}input:focus{{outline:2px solid #326ece;outline-offset:1px}}button{{margin-top:20px;background:#2369ce;color:white;font-weight:700;border:0}}button:active{{opacity:.8}}.err{{color:#a32730;margin:12px 0 0}}
</style></head><body><main><h1>星启课表</h1><p>Web Beta 0.1.0 · 测试登录</p><form method="post" action="{LOGIN}"><input type="hidden" name="csrf" value="{escape(csrf)}"><input type="hidden" name="next" value="{escape(next_path)}"><label for="u">用户名</label><input id="u" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="64"><label for="p">密码</label><input id="p" name="password" type="password" autocomplete="current-password" required maxlength="128"><button type="submit">登录</button>{f'<p class="err" role="alert">{escape(message)}</p>' if message else ''}</form></main></body></html>'''.encode('utf-8')


class Handler(BaseHTTPRequestHandler):
    server_version = 'PreviewAuth'
    sys_version = ''

    def log_message(self, *_):
        pass  # Never log passwords, cookies, or form contents.

    def send(self, status, body=b'', headers=()):
        self.send_response(status)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Cache-Control', 'no-store, private')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Robots-Tag', 'noindex, nofollow, noarchive')
        self.send_header('Strict-Transport-Security', 'max-age=604800')
        self.send_header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'")
        self.send_header('Content-Length', str(len(body)))
        for name, value in headers:
            self.send_header(name, value)
        self.end_headers()
        if body and self.command != 'HEAD':
            self.wfile.write(body)

    def show(self, next_path, status=200, message=''):
        csrf = secrets.token_urlsafe(32)
        self.send(status, page(csrf, next_path, message), [('Set-Cookie', cookie(CSRF, csrf, 900))])

    def do_GET(self):
        parts = urlsplit(self.path)
        cookies = read_cookies(self.headers.get('Cookie'))
        if parts.path == '/check':
            try:
                ok = validate(self.server.key, cookies.get(COOKIE, ''), accounts())
                self.send(204 if ok else 401)
            except OSError:
                self.send(503)
        elif parts.path == LOGIN:
            next_path = destination(parse_qs(parts.query).get('next', [''])[0])
            self.show(next_path)
        else:
            self.send(404)

    do_HEAD = do_GET

    def do_POST(self):
        if urlsplit(self.path).path != LOGIN:
            return self.send(404)
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 4096 or self.headers.get('Content-Type', '').split(';')[0] != 'application/x-www-form-urlencoded':
                return self.send(400)
            form = parse_qs(self.rfile.read(length).decode(), max_num_fields=8)
            val = lambda k: form.get(k, [''])[0]
            next_path, user, password = destination(val('next')), val('username'), val('password')
            csrf = read_cookies(self.headers.get('Cookie')).get(CSRF, '')
            if not csrf or not hmac.compare_digest(csrf.encode(), val('csrf').encode()) or len(user) > 64 or not 0 < len(password) <= 128:
                return self.show(next_path, 400, '登录页面已过期，请重试')
            ip = self.headers.get('X-Real-IP', self.client_address[0])
            if limit(ip, user):
                return self.show(next_path, 429, '尝试次数过多，请 15 分钟后重试')
            users = accounts()
            # Existing preview passwords are system crypt SHA-512 hashes.
            import crypt
            stored = users.get(user, next(iter(users.values()), '$6$invalid$invalid'))
            result = crypt.crypt(password, stored)
            if user not in users or not result or not hmac.compare_digest(result, stored):
                limit(ip, user, record=True)
                return self.show(next_path, 403, '用户名或密码错误')
            token = issue(self.server.key, user, stored)
            self.send(303, headers=[('Location', next_path), ('Set-Cookie', cookie(COOKIE, token, TTL)), ('Set-Cookie', cookie(CSRF, '', 0))])
        except (ValueError, UnicodeError):
            self.send(400)
        except OSError:
            self.send(503)


if __name__ == '__main__':
    server = HTTPServer(('127.0.0.1', 18765), Handler)
    server.key = secret_key()
    server.serve_forever()
