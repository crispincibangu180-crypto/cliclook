#====================================================================================================
# START - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================

# THIS SECTION CONTAINS CRITICAL TESTING INSTRUCTIONS FOR BOTH AGENTS
# BOTH MAIN_AGENT AND TESTING_AGENT MUST PRESERVE THIS ENTIRE BLOCK

# Communication Protocol:
# If the `testing_agent` is available, main agent should delegate all testing tasks to it.
#
# You have access to a file called `test_result.md`. This file contains the complete testing state
# and history, and is the primary means of communication between main and the testing agent.
#
# Main and testing agents must follow this exact format to maintain testing data. 
# The testing data must be entered in yaml format Below is the data structure:
# 
## user_problem_statement: {problem_statement}
## backend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.py"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## frontend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.js"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## metadata:
##   created_by: "main_agent"
##   version: "1.0"
##   test_sequence: 0
##   run_ui: false
##
## test_plan:
##   current_focus:
##     - "Task name 1"
##     - "Task name 2"
##   stuck_tasks:
##     - "Task name with persistent issues"
##   test_all: false
##   test_priority: "high_first"  # or "sequential" or "stuck_first"
##
## agent_communication:
##     -agent: "main"  # or "testing" or "user"
##     -message: "Communication message between agents"

# Protocol Guidelines for Main agent
#
# 1. Update Test Result File Before Testing:
#    - Main agent must always update the `test_result.md` file before calling the testing agent
#    - Add implementation details to the status_history
#    - Set `needs_retesting` to true for tasks that need testing
#    - Update the `test_plan` section to guide testing priorities
#    - Add a message to `agent_communication` explaining what you've done
#
# 2. Incorporate User Feedback:
#    - When a user provides feedback that something is or isn't working, add this information to the relevant task's status_history
#    - Update the working status based on user feedback
#    - If a user reports an issue with a task that was marked as working, increment the stuck_count
#    - Whenever user reports issue in the app, if we have testing agent and task_result.md file so find the appropriate task for that and append in status_history of that task to contain the user concern and problem as well 
#
# 3. Track Stuck Tasks:
#    - Monitor which tasks have high stuck_count values or where you are fixing same issue again and again, analyze that when you read task_result.md
#    - For persistent issues, use websearch tool to find solutions
#    - Pay special attention to tasks in the stuck_tasks list
#    - When you fix an issue with a stuck task, don't reset the stuck_count until the testing agent confirms it's working
#
# 4. Provide Context to Testing Agent:
#    - When calling the testing agent, provide clear instructions about:
#      - Which tasks need testing (reference the test_plan)
#      - Any authentication details or configuration needed
#      - Specific test scenarios to focus on
#      - Any known issues or edge cases to verify
#
# 5. Call the testing agent with specific instructions referring to test_result.md
#
# IMPORTANT: Main agent must ALWAYS update test_result.md BEFORE calling the testing agent, as it relies on this file to understand what to test next.

#====================================================================================================
# END - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================



#====================================================================================================
# Testing Data - Main Agent and testing sub agent both should log testing data below this section
#====================================================================================================

user_problem_statement: |
  cliclook V2 — Plateforme de financement participatif hybride (TikTok-style feed + Facebook-style controls)
  pour la jeunesse africaine (RDC focus). Le projet inclut un système de scoring (ClicPoints/CP),
  modèles de financement tiered, KYC, anti-fraude (ChaCha20 + IsolationForest), Stripe et Mobile Money.

  Dernière itération (v1.5 → v2.0) ajoute :
  - Nouveau taux : 1 CP = 1 Mo = 0.01 USD (was 0.001)
  - Suppression de compte utilisateur
  - Photo de profil personnalisée (galerie/caméra)
  - Sélecteur pays (30 pays, RDC en tête)
  - Vérification OTP par email
  - Privacy économique (raised_amount masqué pour visiteurs)
  - Dashboard administrateur avec 11-part revenue split
  - Logique premium gating (1 an app + 1 mois trial utilisateur)
  - Messagerie 1:1 + invitations
  - Logique multi-pays + multi-langue

backend:
  - task: "Email OTP (send + verify)"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: "NA"
          agent: "main"
          comment: "POST /api/auth/otp/send et POST /api/auth/otp/verify implémentés. Code logué dans backend.err.log en preview (pas de SMTP configuré). TTL=10min, hash SHA-256+salt, max 5 tentatives."
        - working: true
          agent: "testing"
          comment: "All OTP scenarios pass: /auth/otp/send returns 200 {ok:true, ttl_minutes:10}; code extracted from backend.err.log via OTP-PREVIEW grep; /auth/otp/verify with correct code returns 200 {ok:true, verified:true}; /auth/me reports email_verified=true; re-verify with same code returns 400 'Ce code a déjà été utilisé'; invalid code returns 400 'Code incorrect.'. Full flow verified end-to-end."
  - task: "Delete account (DELETE /api/users/me)"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: "NA"
          agent: "main"
          comment: "Suppression hard de l'utilisateur + projets + dons + interactions + messages + invitations + notifications + transactions."
        - working: true
          agent: "testing"
          comment: "Registered fresh user delete_me_<ts>@test.com, called DELETE /users/me with Bearer token → 200 {ok:true, deleted:true, user_id:...}. Subsequent POST /auth/login with same credentials returns 401 confirming hard delete + cascade."
  - task: "Profile picture upload (PATCH /api/users/me)"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: "NA"
          agent: "main"
          comment: "PATCH accepte name, bio, picture (base64 ou URL, max 1.5Mo encodé), country (ISO-2)."
        - working: true
          agent: "testing"
          comment: "PATCH /users/me: name update OK (Cibangu Test), country=CM accepted, small base64 picture accepted (200), 3MB picture rejected with 413 'Image trop volumineuse'. Minor: invalid country code 'XX' sent alone returns 400 'Aucune donnée à mettre à jour' instead of the spec's silent 200 — because the server-side validation drops the bad country, leaving updates={}. Not a blocker in practice (frontend always sends additional fields), but worth a minor patch if strict silent behaviour is required: return current profile when country is the only field and is invalid."
  - task: "Countries list (GET /api/meta/countries)"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "medium"
    needs_retesting: false
    status_history:
        - working: true
          agent: "main"
          comment: "30 pays africains + diaspora, RDC en première position avec drapeaux emoji."
  - task: "Admin dashboard stats (GET /api/admin/stats)"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: "NA"
          agent: "main"
          comment: "Stats globales, répartition 11 parts (creator/platform/telecom/gov/maint/dev/community/investor/ambassador/AI/reserve), users par pays, dons récents. Restreint role=admin."
        - working: true
          agent: "testing"
          comment: "Creator gets 403 'Accès admin requis'. Admin gets 200 with all required keys: users{total,verified}, projects{total}, donations{total_usd,count}, credits{total_circulating, rate_per_usd=100}, revenue_split_11 (sums to 1.0 within 1e-6), current_split_projection, by_country, premium_active=false (2026-06-19 < 2026-06-01+180d), app_launch_date=2026-06-01, recent_donations array."
  - task: "Feature gating (1 year app + 1 month trial)"
    implemented: true
    working: true
    file: "/app/backend/finance.py"
    stuck_count: 0
    priority: "medium"
    needs_retesting: false
    status_history:
        - working: true
          agent: "main"
          comment: "Premium activé 6 mois après APP_LAUNCH_DATE (2026-06-01). Chaque user a 30j de trial. Features critiques: live_streaming, video_conference, video_comment_long, unlimited_uploads."
  - task: "Messaging (POST /api/messages, inbox, thread)"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "medium"
    needs_retesting: false
    status_history:
        - working: "NA"
          agent: "main"
          comment: "DM basique avec push notifs. Inbox aggregation par peer (latest per thread)."
        - working: true
          agent: "testing"
          comment: "Creator → investor: POST /messages returns 200 with msg id. GET /messages/inbox returns 1 thread w/ peer=investor. Investor GET /messages/with/<creator_id> returns the message {text:'Salut, ça va ?'}. read flag flips from false→true after investor reads."
  - task: "Invitations (send, respond, list)"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "medium"
    needs_retesting: false
    status_history:
        - working: "NA"
          agent: "main"
          comment: "Status pending → accepted|refused. Notifications push aux 2 parties."
        - working: true
          agent: "testing"
          comment: "POST /invitations creates inv with status=pending. Investor GET /invitations/me sees the pending invitation. POST /invitations/{id}/respond?decision=accepted returns 200 {status:accepted}. Creator GET /invitations/me confirms updated status=accepted."
  - task: "11-part revenue ledger on donations"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: "NA"
          agent: "main"
          comment: "Chaque donation insère un doc dans revenue_ledger avec splits dict. Vérifier que les splits somment au total amount_usd."
        - working: true
          agent: "testing"
          comment: "Endpoint /api/wallet/donate does NOT exist; review-request payload {project_id, amount, method:credits} was mapped to POST /api/donations (the one that writes revenue_ledger). Investor donated $2.50 → 200, donation status=completed. Admin stats donations.total_usd increased from 79.0 → 81.5 (delta = +$2.50 exactly). REVENUE_SPLIT_11 sums to 1.0 within 1e-6. Note for main agent: POST /api/credits/donate (credits-based path) does NOT insert into revenue_ledger — consider adding the ledger write there too for consistency if credits donations should also be tracked."
  - task: "Privacy on raised_amount for visitors"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: "NA"
          agent: "main"
          comment: "project_to_public() retourne raised_amount=null si viewer != creator. progress_pct toujours visible. is_owner flag exposé."
        - working: true
          agent: "testing"
          comment: "GET /projects/feed without auth: all 10 projects have raised_amount=None, is_owner=false, progress_pct is numeric 0..100. GET /projects/feed with creator token: creator's own projects have raised_amount as number and is_owner=true; non-owned projects keep raised_amount=null. Privacy filter works as designed."
  - task: "New credit rate (1 CP = 0.01 USD)"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "main"
          comment: "CREDIT_USD_RATE=100. Packages mis à jour (spark 30/0.30, starter 110/1, boost 575/5, champion 1300/10, patron 7000/50). Bonus % conservés. Welcome credits réduit de 200→20."

frontend:
  - task: "Register screen with country picker"
    implemented: true
    working: true
    file: "/app/frontend/app/register.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "main"
          comment: "Country picker modal avec drapeaux. RDC default. Redirige vers /verify-otp après inscription."
  - task: "OTP verification screen"
    implemented: true
    working: true
    file: "/app/frontend/app/verify-otp.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "main"
          comment: "6 boîtes de saisie avec auto-focus + paste, resend cooldown 30s, option skip."
  - task: "Profile picture upload + delete account"
    implemented: true
    working: true
    file: "/app/frontend/app/(tabs)/profile.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "main"
          comment: "Camera badge sur avatar, expo-image-picker, base64 upload. Bouton 'Supprimer mon compte' avec double confirmation."
  - task: "Admin dashboard page"
    implemented: true
    working: true
    file: "/app/frontend/app/admin.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        - working: true
          agent: "main"
          comment: "Stats users/projets/dons/CP, répartition 11 parts avec bars, breakdown pays, dons récents. Protégé role=admin."
  - task: "Messages inbox + DM thread"
    implemented: true
    working: true
    file: "/app/frontend/app/messages.tsx & /app/frontend/app/dm/[id].tsx"
    stuck_count: 0
    priority: "medium"
    needs_retesting: false
    status_history:
        - working: true
          agent: "main"
          comment: "Inbox aggregée par peer. Thread DM avec bulles mine/their, send + scroll auto."

metadata:
  created_by: "main_agent"
  version: "2.0"
  test_sequence: 0
  run_ui: false

test_plan:
  current_focus: []
  stuck_tasks: []
  test_all: false
  test_priority: "high_first"

agent_communication:
    - agent: "main"
      message: |
        cliclook V2 — Implementation complète des features Msg 418 + V3.4 doc:
        * Nouveau taux 1 CP = 0.01 USD (rate 100:1)
        * Email OTP (send + verify) — code logué en preview (no SMTP)
        * Suppression compte + photo profil (base64) + sélecteur pays (30 pays)
        * Dashboard admin avec répartition 11 parts (creator 35%, platform 20%, telecom/gov 10%, maintenance 7%, dev 3%, ...)
        * Privacy économique: raised_amount masqué pour visiteurs (only owner sees $)
        * Feature gating premium (active 6 mois post launch + trial 30j user)
        * Messagerie 1:1 + invitations accepter/refuser
        * Revenue ledger sur dons (splits 11 parts persistés)

        À tester en priorité:
        1. POST /api/auth/otp/send + verify (le code est dans backend.err.log)
        2. PATCH /api/users/me (picture + country)
        3. DELETE /api/users/me (cascade delete owned content)
        4. GET /api/admin/stats avec admin@cliclook.com
        5. Donation flow → vérifier revenue_ledger collection
        6. GET /api/projects/{id} avec viewer ≠ creator → raised_amount doit être null
        7. POST /api/messages + GET /api/messages/inbox
        8. POST /api/invitations + respond

    - agent: "main"
      message: |
        ## V2.1 — Architecture financière complète (continuation V3.4 doc)

        Implémenté:
        * Multi-gateway: Stripe (live) + Mobile Money (MOCKED) + Bank Transfer (MOCKED)
          - GET /api/payments/providers
          - POST /api/payments/checkout/session
          - GET /api/payments/checkout/status/{session_id}
        * Investor portfolio: /api/investor/portfolio
          - total contribué + ROI projeté (4% pool)
          - liste projets avec my_share_pct et projected_roi_usd
        * Creator financials: /api/projects/{id}/financials
          - aggregation revenue_ledger par projet
          - 11 parts ventilées avec montants USD
          - top 10 backers (avec country code)
          - réservé créateur + admin
        * Admin balances: /api/admin/balances
          - developer_pool {earned, paid_out, available}
          - maintenance_pool {earned, paid_out, available}
          - platform/government/telecom totals
        * Developer payout: POST /api/admin/dev/payout (MOCKED status pending_real_payout)
        * Infra auto-pay: POST /api/admin/infra/auto-pay (MOCKED status pending_real_payment)
        * FIFO credit batches: GET /api/wallet/batches
          - chaque achat crée un batch
          - sorted by purchased_at ASC pour consommation FIFO

        Pages frontend nouvelles:
        * /investor — Portefeuille investisseur (hero KPIs + projets)
        * /project/{id}/financials — Dashboard finances créateur (11 parts + top backers)
        * Bouton "Voir mes finances" sur project detail (créateur uniquement)
        * Lien "Mon portefeuille investisseur" dans profile

        Bugfix critical:
        * api.ts: removed `auth: false` from /projects/feed, /projects/discover, /projects/{id},
          /users/{id}/projects so backend can resolve viewer identity via get_optional_user.
          Cela permet à `is_owner` et `raised_amount` (visible) de bien fonctionner.

        Tous endpoints testés via curl. Frontend vérifié via screenshots:
        * Investor portfolio: $49 total, $1.96 ROI, 1 projet, 16 contributions
        * Project financials: $2.50 revenus, ta part créateur $0.88 (35%), 11 parts ventilées,
          top backers Aïssa Mwilambwe ($49) + Cibangu Mwanza ($21.50)
        * Project detail (owner view): "$4271 / $8000" raised affiché + bouton "Voir mes finances"
    - agent: "testing"
      message: |
        Backend V2 tests run via /app/backend_test.py — 32/33 assertions PASS.

        ✅ OTP send+verify (code grep from backend.err.log works, reuse blocked w/ 400 'déjà utilisé', invalid code 400, email_verified flag flips on /auth/me)
        ✅ PATCH /users/me: name, country=CM, base64 picture, 3MB picture rejected with 413
        ✅ DELETE /users/me: hard delete returns {ok,deleted}; re-login fails 401
        ✅ GET /meta/countries: 30 entries, RDC first, default=CD, keys {code,name_fr,flag,phone}
        ✅ GET /admin/stats: creator→403, admin→200 with all required keys; revenue_split_11 sums to 1.0; premium_active=false (current date 2026-06-19, launch+180d=2026-11-28)
        ✅ GET /feature/gate: live_streaming and basic_thing both locked=false in current pre-premium window
        ✅ Donation $2.50 → admin stats total_usd increased by exactly $2.50 (revenue_ledger row written)
        ✅ Privacy: anonymous viewer sees raised_amount=null/is_owner=false; creator sees raised_amount on own projects
        ✅ Messaging: send, inbox aggregation, /messages/with read flag flip
        ✅ Invitations: create→pending, respond?decision=accepted, both parties see updated status

        Notes for main agent:
        - Endpoint /api/wallet/donate does NOT exist (review spec mentioned it); used /api/donations
          which is the path that writes the revenue_ledger. The /api/credits/donate path does NOT
          insert into revenue_ledger — consider adding ledger write there for consistency if
          credit-based donations should also be tracked in the 11-part split.
        - Minor PATCH /users/me edge case: sending ONLY {country: "XX"} (invalid) returns 400
          'Aucune donnée à mettre à jour' because the bad country is silently dropped from the
          update dict and no other fields remain. Spec asked for silent 200. Trivial fix if needed:
          when country is the only provided field and is invalid, return current profile instead
          of raising 400. Frontend always sends additional fields so this is non-blocking.
        - No critical issues. All high-priority backend tasks now working.
