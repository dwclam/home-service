import { execFileSync, execSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const BASE_URL = 'http://localhost:5173'
export const API_URL = 'http://localhost:5173/api'
export const BACKEND_URL = 'http://localhost:8080'
export const MAILPIT_URL = 'http://localhost:8025/api/v1'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '../../..')
const BACKEND_DIR = path.join(REPO_ROOT, 'backend')
const DB_CONTAINER = 'home-service-db'

export function runSql(sql) {
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      DB_CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'home_service',
      '-v',
      'ON_ERROR_STOP=1',
      '-t',
      '-A',
    ],
    {
      input: sql,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    }
  ).trim()
}

export function sqlQuote(val) {
  return `'${String(val).replace(/'/g, "''")}'`
}

export function createEphemeralAdmin(email, password) {
  const cpFile = path.join(BACKEND_DIR, 'target', 'admin-classpath.txt')
  if (!fs.existsSync(cpFile)) {
    execSync(
      './mvnw -q -DskipTests compile dependency:build-classpath -DincludeScope=runtime -Dmdep.outputFile=target/admin-classpath.txt',
      { cwd: BACKEND_DIR, stdio: 'inherit' }
    )
  }
  const classpathDeps = fs.readFileSync(cpFile, 'utf8').trim()
  const cp = `target/classes:${classpathDeps}`
  return execFileSync(
    'java',
    ['-cp', cp, 'com.homeservice.admin.tool.CreateAdmin'],
    {
      cwd: BACKEND_DIR,
      env: {
        ...process.env,
        ADMIN_EMAIL: email,
        ADMIN_PASS: password,
      },
      encoding: 'utf8',
    }
  ).trim()
}

export async function waitForMailpitMessage(email, { subjectIncludes = '', afterIso = null, excludeIds = new Set(), timeoutMs = 15000 } = {}) {
  const deadline = Date.now() + timeoutMs
  const afterMs = afterIso ? new Date(afterIso).getTime() : 0

  while (Date.now() < deadline) {
    const res = await fetch(`${MAILPIT_URL}/messages?limit=50`)
    if (res.ok) {
      const payload = await res.json()
      const messages = payload?.messages || []
      for (const msg of messages) {
        if (excludeIds.has(msg.ID)) continue
        const toMatched = (msg.To || []).some(
          (recipient) => recipient.Address?.toLowerCase() === email.toLowerCase()
        )
        if (!toMatched) continue
        if (
          subjectIncludes &&
          !String(msg.Subject || '')
            .toLowerCase()
            .includes(subjectIncludes.toLowerCase())
        ) {
          continue
        }
        const createdMs = msg.Created ? new Date(msg.Created).getTime() : 0
        if (afterMs && createdMs && createdMs < afterMs - 2000) continue

        const detailRes = await fetch(`${MAILPIT_URL}/message/${msg.ID}`)
        if (detailRes.ok) {
          return await detailRes.json()
        }
      }
    }
    await new Promise((r) => setTimeout(r, 350))
  }
  throw new Error(`Mailpit timeout waiting for email to ${email} (${subjectIncludes || 'any'})`)
}

export async function fetchOtpFromMailpit(email, opts = {}) {
  const msg = await waitForMailpitMessage(email, opts)
  const textBody = String(msg.Text || '')
  const textOtp = textBody.match(/\b(\d{6})\b/)
  if (textOtp) return { otp: textOtp[1], messageId: msg.ID }

  const htmlBody = String(msg.HTML || '')
  const targeted = htmlBody.match(/Mã xác thực[\s\S]{0,400}?>\s*(\d{6})\s*</i)
  if (targeted) return { otp: targeted[1], messageId: msg.ID }

  const stripped = htmlBody.replace(/<[^>]+>/g, ' ')
  const fallback = stripped.match(/\b(\d{6})\b/)
  if (fallback) return { otp: fallback[1], messageId: msg.ID }
  throw new Error(`Could not extract 6-digit OTP from Mailpit message for ${email}`)
}

export async function fetchProviderTempPassword(email, opts = {}) {
  const msg = await waitForMailpitMessage(email, {
    subjectIncludes: 'được duyệt',
    ...opts,
  })
  const htmlBody = String(msg.HTML || '')
  const htmlMatch = htmlBody.match(/Mật khẩu tạm(?:\s*thời)?:\s*<strong>([^<]+)<\/strong>/i)
  if (htmlMatch) return { tempPassword: htmlMatch[1].trim(), messageId: msg.ID }

  const textBody = String(msg.Text || '')
  const textMatch = textBody.match(/Mật khẩu tạm(?:\s*thời)?:\s*(\S+)/i)
  if (textMatch) return { tempPassword: textMatch[1].trim(), messageId: msg.ID }

  throw new Error(`Could not extract temp password from approval email for ${email}`)
}

export function promoteBookingConfirmedWithDepositPayment(bookingId, customerAccountId, depositAmountVnd, { shiftToNow = true } = {}) {
  const merchantRef = `E2ETESTB${bookingId}T${Date.now()}`
  const clientKey = crypto.randomUUID()
  const timeClause = shiftToNow
    ? `, starts_at = NOW() - INTERVAL '5 minutes', ends_at = NOW() + INTERVAL '55 minutes'`
    : ''

  const paymentId = runSql(`
    BEGIN;
    UPDATE bookings
       SET status = 'CONFIRMED',
           gross_collected_vnd = ${Number(depositAmountVnd)},
           updated_at = NOW()
           ${timeClause}
     WHERE id = ${Number(bookingId)};

    INSERT INTO booking_status_history
      (booking_id, from_status, to_status, actor_type, actor_account_id, reason_code, note, created_at)
    VALUES
      (${Number(bookingId)}, 'PENDING_DEPOSIT', 'CONFIRMED', 'SYSTEM', ${Number(customerAccountId)}, NULL, 'E2E xác nhận cọc VNPay kiểm thử', NOW());

    WITH ins AS (
      INSERT INTO payment_transactions
        (booking_id, kind, processor, merchant_reference, client_request_key,
         expected_amount_vnd, received_amount_vnd, status, allocation_status,
         refund_due_vnd, gateway_paid_at, succeeded_at, expires_at, created_at, updated_at)
      VALUES
        (${Number(bookingId)}, 'DEPOSIT', 'VNPAY', ${sqlQuote(merchantRef)}, ${sqlQuote(clientKey)},
         ${Number(depositAmountVnd)}, ${Number(depositAmountVnd)}, 'SUCCEEDED', 'APPLIED',
         0, NOW(), NOW(), NOW() + INTERVAL '15 minutes', NOW(), NOW())
      RETURNING id
    )
    SELECT id FROM ins;
    COMMIT;
  `)

  const lines = paymentId
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^\d+$/.test(l))
  return Number(lines[lines.length - 1])
}

export async function createApiCustomer({ email, password, displayName, phone }) {
  const csrfRes = await fetch(`${API_URL}/auth/csrf`)
  const csrfCookie = (csrfRes.headers.getSetCookie?.() || [])
    .map((raw) => raw.split(';')[0])
    .join('; ')
  const csrfJson = await csrfRes.json()

  const regRes = await fetch(`${API_URL}/auth/register/customer`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: csrfCookie,
      [csrfJson.headerName || 'X-CSRF-TOKEN']: csrfJson.token,
    },
    body: JSON.stringify({ email, password, displayName, phone }),
  })
  if (regRes.status !== 201) {
    throw new Error(`Register target customer failed: ${regRes.status} ${await regRes.text()}`)
  }
  const regData = await regRes.json()
  const { otp } = await fetchOtpFromMailpit(email)

  const csrfRes2 = await fetch(`${API_URL}/auth/csrf`, {
    headers: { Cookie: csrfCookie },
  })
  const csrfJson2 = await csrfRes2.json()
  const cookies2 = [csrfCookie, ...(csrfRes2.headers.getSetCookie?.() || []).map((r) => r.split(';')[0])]
    .filter(Boolean)
    .join('; ')

  const verifyRes = await fetch(`${API_URL}/auth/verify-email`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookies2,
      [csrfJson2.headerName || 'X-CSRF-TOKEN']: csrfJson2.token,
    },
    body: JSON.stringify({
      email,
      code: otp,
      registrationToken: regData.registrationToken,
    }),
  })
  if (verifyRes.status !== 200) {
    throw new Error(`Verify target customer failed: ${verifyRes.status} ${await verifyRes.text()}`)
  }
}

export async function providerReplyInConversation({ email, password, conversationId, body }) {
  const jar = new Map()
  const mergeCookies = (res) => {
    for (const raw of res.headers.getSetCookie?.() || []) {
      const pair = raw.split(';')[0]
      const eq = pair.indexOf('=')
      if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
    }
  }
  const cookieHeader = () =>
    Array.from(jar.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ')

  const getCsrf = async () => {
    const r = await fetch(`${API_URL}/auth/csrf`, { headers: { Cookie: cookieHeader() } })
    mergeCookies(r)
    return await r.json()
  }

  let csrf = await getCsrf()
  let loginRes = await fetch(`${API_URL}/auth/login/provider`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader(),
      [csrf.headerName || 'X-CSRF-TOKEN']: csrf.token,
    },
    body: JSON.stringify({ email, password }),
  })
  if (loginRes.status === 429) {
    const retrySec = Number(loginRes.headers.get('retry-after')) || 15
    await new Promise((r) => setTimeout(r, (retrySec + 1) * 1000))
    csrf = await getCsrf()
    loginRes = await fetch(`${API_URL}/auth/login/provider`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader(),
        [csrf.headerName || 'X-CSRF-TOKEN']: csrf.token,
      },
      body: JSON.stringify({ email, password }),
    })
  }
  mergeCookies(loginRes)
  if (!loginRes.ok) {
    throw new Error(`Provider API login failed: ${loginRes.status}`)
  }
  const loginJson = await loginRes.json()
  const token = loginJson.accessToken

  // Mark read first so customer gets READ receipt via WebSocket
  await fetch(`${API_URL}/v1/provider/conversations/${conversationId}/read`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Cookie: cookieHeader(),
    },
  })

  // Send message so customer gets MESSAGE_CREATED realtime via STOMP /ws
  const sendRes = await fetch(
    `${API_URL}/v1/provider/conversations/${conversationId}/messages`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        Cookie: cookieHeader(),
      },
      body: JSON.stringify({ body }),
    }
  )
  if (!sendRes.ok) {
    throw new Error(`Provider send chat failed: ${sendRes.status} ${await sendRes.text()}`)
  }

  csrf = await getCsrf()
  await fetch(`${API_URL}/auth/logout`, {
    method: 'POST',
    headers: {
      Cookie: cookieHeader(),
      [csrf.headerName || 'X-CSRF-TOKEN']: csrf.token,
    },
  })
}

export function formatIsoDatePlusDays(daysFromNow) {
  const d = new Date(Date.now() + daysFromNow * 24 * 3600 * 1000)
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return {
    iso: `${yyyy}-${mm}-${dd}`,
    vi: `${dd}/${mm}/${yyyy}`,
    shortVi: `${dd}/${mm}`,
  }
}

export function cleanupE2eDatabase(runId) {
  const emailLike = `e2e.%.${runId}@nestify.local`
  const catPrefix = `e2e-cat-${runId}%`

  runSql(`
    BEGIN;

    CREATE TEMP TABLE tmp_e2e_accounts AS
      SELECT id, email FROM accounts WHERE email LIKE ${sqlQuote(emailLike)};

    CREATE TEMP TABLE tmp_e2e_apps AS
      SELECT id, email FROM provider_applications WHERE email LIKE ${sqlQuote(emailLike)};

    CREATE TEMP TABLE tmp_e2e_categories AS
      SELECT id FROM categories WHERE slug LIKE ${sqlQuote(catPrefix)};

    CREATE TEMP TABLE tmp_e2e_services AS
      SELECT id FROM services
       WHERE provider_id IN (SELECT id FROM tmp_e2e_accounts)
          OR category_id IN (SELECT id FROM tmp_e2e_categories);

    CREATE TEMP TABLE tmp_e2e_bookings AS
      SELECT id FROM bookings
       WHERE customer_id IN (SELECT id FROM tmp_e2e_accounts)
          OR provider_id IN (SELECT id FROM tmp_e2e_accounts)
          OR service_id IN (SELECT id FROM tmp_e2e_services);

    CREATE TEMP TABLE tmp_e2e_complaints AS
      SELECT id FROM complaints
       WHERE customer_id IN (SELECT id FROM tmp_e2e_accounts)
          OR booking_id IN (SELECT id FROM tmp_e2e_bookings)
          OR assigned_admin_id IN (SELECT id FROM tmp_e2e_accounts);

    CREATE TEMP TABLE tmp_e2e_conversations AS
      SELECT id FROM conversations
       WHERE customer_id IN (SELECT id FROM tmp_e2e_accounts)
          OR provider_id IN (SELECT id FROM tmp_e2e_accounts)
          OR complaint_id IN (SELECT id FROM tmp_e2e_complaints);

    CREATE TEMP TABLE tmp_e2e_payments AS
      SELECT id FROM payment_transactions WHERE booking_id IN (SELECT id FROM tmp_e2e_bookings);

    CREATE TEMP TABLE tmp_e2e_refunds AS
      SELECT id FROM refunds
       WHERE payment_transaction_id IN (SELECT id FROM tmp_e2e_payments)
          OR processed_by_admin_id IN (SELECT id FROM tmp_e2e_accounts);

    DELETE FROM gateway_events
     WHERE payment_transaction_id IN (SELECT id FROM tmp_e2e_payments)
        OR refund_id IN (SELECT id FROM tmp_e2e_refunds);

    DELETE FROM refunds WHERE id IN (SELECT id FROM tmp_e2e_refunds);

    DELETE FROM payouts
     WHERE booking_id IN (SELECT id FROM tmp_e2e_bookings)
        OR provider_id IN (SELECT id FROM tmp_e2e_accounts)
        OR approved_by_admin_id IN (SELECT id FROM tmp_e2e_accounts)
        OR verified_by_admin_id IN (SELECT id FROM tmp_e2e_accounts);

    DELETE FROM reviews
     WHERE booking_id IN (SELECT id FROM tmp_e2e_bookings)
        OR hidden_by_admin_id IN (SELECT id FROM tmp_e2e_accounts);

    DELETE FROM messages
     WHERE conversation_id IN (SELECT id FROM tmp_e2e_conversations)
        OR booking_id IN (SELECT id FROM tmp_e2e_bookings)
        OR sender_id IN (SELECT id FROM tmp_e2e_accounts);

    DELETE FROM conversations WHERE id IN (SELECT id FROM tmp_e2e_conversations);

    DELETE FROM complaints WHERE id IN (SELECT id FROM tmp_e2e_complaints);

    DELETE FROM payment_transactions WHERE id IN (SELECT id FROM tmp_e2e_payments);

    DELETE FROM booking_status_history
     WHERE booking_id IN (SELECT id FROM tmp_e2e_bookings)
        OR actor_account_id IN (SELECT id FROM tmp_e2e_accounts);

    DELETE FROM booking_refund_accounts
     WHERE booking_id IN (SELECT id FROM tmp_e2e_bookings)
        OR submitted_by_customer_id IN (SELECT id FROM tmp_e2e_accounts);

    UPDATE bookings
       SET terminated_by_account_id = NULL
     WHERE terminated_by_account_id IN (SELECT id FROM tmp_e2e_accounts)
       AND id NOT IN (SELECT id FROM tmp_e2e_bookings);

    UPDATE bookings
       SET settled_by_admin_id = NULL
     WHERE settled_by_admin_id IN (SELECT id FROM tmp_e2e_accounts)
       AND id NOT IN (SELECT id FROM tmp_e2e_bookings);

    DELETE FROM bookings WHERE id IN (SELECT id FROM tmp_e2e_bookings);

    DELETE FROM customer_addresses WHERE customer_id IN (SELECT id FROM tmp_e2e_accounts);
    DELETE FROM service_images WHERE service_id IN (SELECT id FROM tmp_e2e_services);
    DELETE FROM services WHERE id IN (SELECT id FROM tmp_e2e_services);
    DELETE FROM provider_availability WHERE provider_id IN (SELECT id FROM tmp_e2e_accounts);

    UPDATE provider_profiles
       SET bank_verified_by_admin_id = NULL
     WHERE bank_verified_by_admin_id IN (SELECT id FROM tmp_e2e_accounts)
       AND account_id NOT IN (SELECT id FROM tmp_e2e_accounts);

    DELETE FROM provider_profiles
     WHERE account_id IN (SELECT id FROM tmp_e2e_accounts)
        OR application_id IN (SELECT id FROM tmp_e2e_apps);

    UPDATE provider_applications
       SET decided_by_admin_id = NULL
     WHERE decided_by_admin_id IN (SELECT id FROM tmp_e2e_accounts);

    DELETE FROM email_challenges
     WHERE account_id IN (SELECT id FROM tmp_e2e_accounts)
        OR provider_application_id IN (SELECT id FROM tmp_e2e_apps)
        OR email LIKE ${sqlQuote(emailLike)};

    DELETE FROM provider_applications WHERE id IN (SELECT id FROM tmp_e2e_apps);
    DELETE FROM refresh_tokens WHERE account_id IN (SELECT id FROM tmp_e2e_accounts);
    DELETE FROM admin_audit_logs WHERE admin_id IN (SELECT id FROM tmp_e2e_accounts);
    DELETE FROM accounts WHERE id IN (SELECT id FROM tmp_e2e_accounts);
    DELETE FROM email_identities WHERE email LIKE ${sqlQuote(emailLike)};

    UPDATE categories
       SET parent_id = NULL
     WHERE parent_id IN (SELECT id FROM tmp_e2e_categories);

    DELETE FROM categories WHERE id IN (SELECT id FROM tmp_e2e_categories);

    COMMIT;
  `)
}
