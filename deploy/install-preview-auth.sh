#!/bin/bash
# Install only on the isolated preview virtual host. Run from the extracted source tree.
set -euo pipefail
cd "$(dirname "$0")/.."
conf=$(readlink -f /etc/nginx/sites-enabled/bettertimetable-te5t)
[[ -f "$conf" && -f /etc/nginx/te5t.htpasswd ]]
grep -q 'server_name te5t.bettertimetable.top;' "$conf"
grep -q 'auth_basic_user_file /etc/nginx/te5t.htpasswd;' "$conf"
[[ ! -e /etc/systemd/system/bt-preview-auth.service ]] || { echo 'Preview session service already exists; stop to review.'; exit 1; }
backup=$(mktemp -d /root/bt-preview-auth-backup.XXXXXX)
cp -p "$conf" "$backup/nginx.conf"
app=/var/www/bettertimetable/te5t/site/ios/app
cp -p "$app/sw.js" "$backup/sw.js"
rollback() {
  echo "Rolling back to existing Basic Auth; backup: $backup" >&2
  cp -p "$backup/nginx.conf" "$conf"
  cp -p "$backup/sw.js" "$app/sw.js"
  nginx -t && systemctl reload nginx || true
  systemctl disable --now bt-preview-auth.service || true
}
trap rollback ERR

install -d -m 755 /opt/bt-preview-auth
install -m 644 deploy/test-auth.py /opt/bt-preview-auth/test-auth.py
cat > /etc/systemd/system/bt-preview-auth.service <<'EOF'
[Unit]
Description=BetterTimetable isolated preview session authentication
After=network.target

[Service]
Type=simple
User=www-data
Group=www-data
ExecStart=/usr/bin/python3 /opt/bt-preview-auth/test-auth.py
StateDirectory=bt-preview-auth
StateDirectoryMode=0700
UMask=0077
Restart=on-failure
RestartSec=2
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
RestrictAddressFamilies=AF_INET AF_UNIX

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now bt-preview-auth.service
for i in {1..20}; do
  if [[ $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:18765/check) == 401 ]]; then break; fi
  sleep 1
done
[[ $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:18765/check) == 401 ]]

python3 - "$conf" <<'PY'
import pathlib, re, sys
p = pathlib.Path(sys.argv[1])
s = p.read_text()
pattern = r'(?m)^\s*auth_basic\s+[^;]+;\s*\n\s*auth_basic_user_file\s+/etc/nginx/te5t\.htpasswd;'
replacement = '''
    auth_request /__bt_session_check;
    error_page 401 = @bt_session_login;

    location = /__bt_session_check {
        internal;
        auth_request off;
        proxy_pass http://127.0.0.1:18765/check;
        proxy_pass_request_body off;
        proxy_set_header Content-Length "";
        proxy_set_header Cookie $http_cookie;
        proxy_intercept_errors off;
    }
    location @bt_session_login {
        return 302 /ios/app/login?next=$uri;
    }
    location = /ios/app/login {
        auth_request off;
        limit_req zone=bt_te5t_req burst=10 nodelay;
        limit_except GET POST { deny all; }
        client_max_body_size 4k;
        proxy_pass http://127.0.0.1:18765;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header Host $host;
        proxy_intercept_errors off;
        # Prevent the inherited form-action none policy from blocking login.
        # The gateway sends its own strict CSP and all security headers.
        add_header X-Robots-Tag "noindex, nofollow, noarchive" always;
    }'''
new, changed = re.subn(pattern, lambda _: replacement, s)
assert changed == 1, 'Unexpected authentication configuration; refusing to edit'
p.write_text(new)
PY
install -m 644 sw.js "$app/.sw.js.preview-auth"
mv "$app/.sw.js.preview-auth" "$app/sw.js"
nginx -t
systemctl reload nginx
# The reload signal is asynchronous; let the new workers accept requests.
sleep 3
base=https://te5t.bettertimetable.top
curl_local=(curl -sS --resolve te5t.bettertimetable.top:443:127.0.0.1)
[[ $("${curl_local[@]}" -o /dev/null -w '%{http_code}' "$base/ios/app/") == 302 ]]
[[ $("${curl_local[@]}" -o /dev/null -w '%{http_code}' "$base/ios/app/login") == 200 ]]
[[ $("${curl_local[@]}" -o /dev/null -w '%{http_code}' "$base/__bt_session_check") == 404 ]]
trap - ERR
echo "PREVIEW_AUTH_DEPLOYED; backup: $backup"

