# Auth Testing Playbook (cliclook)

This playbook covers BOTH:
1. JWT email/password authentication
2. Emergent-managed Google OAuth (session_token cookie + bearer fallback)

---

## 1. Seed / Test Credentials
Maintained in `/app/memory/test_credentials.md`

- Admin (JWT):
  - email: `admin@cliclook.com`
  - password: `Admin@2026!`
  - role: `admin`
- Demo Creator (JWT):
  - email: `creator@cliclook.com`
  - password: `Creator@2026!`
  - role: `creator`
- Demo Investor (JWT):
  - email: `investor@cliclook.com`
  - password: `Investor@2026!`
  - role: `investor`

Google OAuth: any allowed Google account (no app-managed password).

---

## 2. JWT API tests

```bash
# Register
curl -X POST $BASE/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"new@test.com","password":"Test@2026!","name":"New User"}'

# Login (cookie)
curl -c cookies.txt -X POST $BASE/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@cliclook.com","password":"Admin@2026!"}'

# Me with cookie
curl -b cookies.txt $BASE/api/auth/me

# Me with bearer (mobile uses bearer)
TOKEN=$(curl -s -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d '{"email":"admin@cliclook.com","password":"Admin@2026!"}' | jq -r .access_token)
curl -H "Authorization: Bearer $TOKEN" $BASE/api/auth/me
```

Verify:
- bcrypt hash starts with `$2b$`
- Index `users.email` is unique
- Brute force: 5 wrong attempts -> 15 min lockout

---

## 3. Google OAuth flow (mobile)

Mobile flow uses Emergent Auth via `expo-web-browser`:
1. App calls `WebBrowser.openAuthSessionAsync` with `https://auth.emergentagent.com/?redirect=<deep-link>`
2. Provider returns `#session_id=...` to deep link
3. App POSTs `/api/auth/google/session` with `{ session_id }`
4. Backend exchanges with `https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data` and returns `{ access_token, user }`

Test (manual):
```bash
curl -X POST $BASE/api/auth/google/session \
  -H "Content-Type: application/json" \
  -d '{"session_id":"<session_id from URL fragment>"}'
```

---

## 4. Mobile token storage
- Use `expo-secure-store`, NEVER AsyncStorage for tokens.
- Key: `cliclook_token`.
- Sent as `Authorization: Bearer <token>` on every API call.

---

## 5. Failure indicators
- ❌ /api/auth/me returns 401 with valid token -> check JWT_SECRET, token expiry
- ❌ Login locked -> check `login_attempts` collection
- ❌ Google session 400 -> session_id already consumed (single use)
