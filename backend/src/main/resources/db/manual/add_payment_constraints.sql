-- =============================================================================
-- Nestify — PAY-02 PostgreSQL Constraints & Partial Indexes for Payment Tables
-- =============================================================================
-- Reference: docs/database-design-final.md (Tables 14 & 15, Section 9)
--
-- Why this script exists:
--   Hibernate ddl-auto=update does NOT create PostgreSQL partial UNIQUE indexes
--   or reliably retrofit CHECK/UNIQUE constraints onto existing tables.
--   Flyway stays disabled (V1..V3 are historical placeholders), so apply this
--   idempotent script directly on PostgreSQL (test first on an isolated local
--   PostgreSQL database, NEVER experiment blindly on shared Neon).
--
-- Safety guarantees:
--   1. Runs a read-only pre-flight check FIRST and aborts with a detailed error
--      report if any legacy rows violate the invariants.
--   2. NEVER deletes, truncates, or silently modifies existing payment rows.
--   3. All ALTER TABLE / CREATE INDEX operations are idempotent (safe to re-run).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Pre-flight check: detect legacy violations without modifying or deleting data
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    v_dup_merchant_ref      BIGINT := 0;
    v_dup_client_key        BIGINT := 0;
    v_invalid_external_id   BIGINT := 0;
    v_dup_external_id       BIGINT := 0;
    v_multi_open_attempt    BIGINT := 0;
    v_multi_applied_payment BIGINT := 0;
    v_invalid_payment_rows  BIGINT := 0;
    v_dup_gateway_event_key BIGINT := 0;
    v_invalid_gateway_rows  BIGINT := 0;
    v_report                TEXT := '';
BEGIN
    IF to_regclass('public.payment_transactions') IS NULL THEN
        RAISE EXCEPTION 'Table public.payment_transactions does not exist. Start the backend once (ddl-auto=update) or create base schema first.';
    END IF;
    IF to_regclass('public.gateway_events') IS NULL THEN
        RAISE EXCEPTION 'Table public.gateway_events does not exist. Start the backend once (ddl-auto=update) or create base schema first.';
    END IF;

    -- 1a. Duplicate merchant_reference
    SELECT COUNT(*) INTO v_dup_merchant_ref
    FROM (
        SELECT merchant_reference
        FROM payment_transactions
        GROUP BY merchant_reference
        HAVING COUNT(*) > 1
    ) d;

    -- 1b. Duplicate (booking_id, kind, client_request_key)
    SELECT COUNT(*) INTO v_dup_client_key
    FROM (
        SELECT booking_id, kind, client_request_key
        FROM payment_transactions
        GROUP BY booking_id, kind, client_request_key
        HAVING COUNT(*) > 1
    ) d;

    -- 1c. Blank or placeholder '0' external_transaction_id
    SELECT COUNT(*) INTO v_invalid_external_id
    FROM payment_transactions
    WHERE external_transaction_id IS NOT NULL
      AND (btrim(external_transaction_id) = '' OR external_transaction_id = '0');

    -- 1d. Duplicate valid (processor, external_transaction_id)
    SELECT COUNT(*) INTO v_dup_external_id
    FROM (
        SELECT processor, external_transaction_id
        FROM payment_transactions
        WHERE external_transaction_id IS NOT NULL
          AND btrim(external_transaction_id) <> ''
          AND external_transaction_id <> '0'
        GROUP BY processor, external_transaction_id
        HAVING COUNT(*) > 1
    ) d;

    -- 1e. More than one open/in-flight attempt (CREATED/PENDING/UNKNOWN) per (booking_id, kind)
    SELECT COUNT(*) INTO v_multi_open_attempt
    FROM (
        SELECT booking_id, kind
        FROM payment_transactions
        WHERE status IN ('CREATED', 'PENDING', 'UNKNOWN')
        GROUP BY booking_id, kind
        HAVING COUNT(*) > 1
    ) d;

    -- 1f. More than one SUCCEEDED + APPLIED payment per (booking_id, kind)
    SELECT COUNT(*) INTO v_multi_applied_payment
    FROM (
        SELECT booking_id, kind
        FROM payment_transactions
        WHERE status = 'SUCCEEDED' AND allocation_status = 'APPLIED'
        GROUP BY booking_id, kind
        HAVING COUNT(*) > 1
    ) d;

    -- 1g. Row-level CHECK invariants on payment_transactions
    SELECT COUNT(*) INTO v_invalid_payment_rows
    FROM payment_transactions
    WHERE btrim(processor) = ''
       OR btrim(merchant_reference) = ''
       OR expected_amount_vnd <= 0
       OR (received_amount_vnd IS NOT NULL AND received_amount_vnd <= 0)
       OR (processing_fee_vnd IS NOT NULL AND processing_fee_vnd < 0)
       OR (refund_due_vnd IS NOT NULL AND refund_due_vnd < 0)
       OR (refund_due_vnd IS NOT NULL AND received_amount_vnd IS NOT NULL AND refund_due_vnd > received_amount_vnd)
       OR (status = 'SUCCEEDED' AND (received_amount_vnd IS NULL OR received_amount_vnd <= 0 OR succeeded_at IS NULL OR allocation_status IS NULL))
       OR (allocation_status IS NOT NULL AND status <> 'SUCCEEDED')
       OR (allocation_status = 'RETURN_REQUIRED' AND (status <> 'SUCCEEDED' OR refund_due_vnd IS NULL OR received_amount_vnd IS NULL OR refund_due_vnd <> received_amount_vnd OR refund_reason IS NULL))
       OR (refund_reason IS NOT NULL AND (refund_due_vnd IS NULL OR refund_due_vnd <= 0));

    -- 1h. Duplicate (processor, event_key) on gateway_events
    SELECT COUNT(*) INTO v_dup_gateway_event_key
    FROM (
        SELECT processor, event_key
        FROM gateway_events
        GROUP BY processor, event_key
        HAVING COUNT(*) > 1
    ) d;

    -- 1i. Row-level CHECK invariants on gateway_events
    SELECT COUNT(*) INTO v_invalid_gateway_rows
    FROM gateway_events
    WHERE btrim(processor) = ''
       OR btrim(event_key) = ''
       OR (processing_status = 'APPLIED' AND processed_at IS NULL)
       OR (event_type = 'PAYMENT' AND refund_id IS NOT NULL);

    IF v_dup_merchant_ref > 0 THEN
        v_report := v_report || format(' - duplicate merchant_reference groups: %s;', v_dup_merchant_ref);
    END IF;
    IF v_dup_client_key > 0 THEN
        v_report := v_report || format(' - duplicate (booking_id, kind, client_request_key) groups: %s;', v_dup_client_key);
    END IF;
    IF v_invalid_external_id > 0 THEN
        v_report := v_report || format(' - blank/zero external_transaction_id rows: %s;', v_invalid_external_id);
    END IF;
    IF v_dup_external_id > 0 THEN
        v_report := v_report || format(' - duplicate valid (processor, external_transaction_id) groups: %s;', v_dup_external_id);
    END IF;
    IF v_multi_open_attempt > 0 THEN
        v_report := v_report || format(' - (booking_id, kind) with >1 open attempt (CREATED/PENDING/UNKNOWN): %s;', v_multi_open_attempt);
    END IF;
    IF v_multi_applied_payment > 0 THEN
        v_report := v_report || format(' - (booking_id, kind) with >1 SUCCEEDED+APPLIED payment: %s;', v_multi_applied_payment);
    END IF;
    IF v_invalid_payment_rows > 0 THEN
        v_report := v_report || format(' - payment_transactions CHECK violation rows: %s;', v_invalid_payment_rows);
    END IF;
    IF v_dup_gateway_event_key > 0 THEN
        v_report := v_report || format(' - duplicate (processor, event_key) groups in gateway_events: %s;', v_dup_gateway_event_key);
    END IF;
    IF v_invalid_gateway_rows > 0 THEN
        v_report := v_report || format(' - gateway_events CHECK violation rows: %s;', v_invalid_gateway_rows);
    END IF;

    IF v_report <> '' THEN
        RAISE EXCEPTION 'PAY-02 constraint migration aborted (no data was deleted or modified). Resolve legacy violations first:%', v_report;
    END IF;

    RAISE NOTICE 'PAY-02 pre-flight check passed: 0 legacy constraint violations found.';
END $$;

-- -----------------------------------------------------------------------------
-- 2. Idempotent UNIQUE & CHECK constraints on payment_transactions
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payment_transactions'::regclass
          AND contype = 'u'
          AND conkey = ARRAY[(
              SELECT attnum FROM pg_attribute
              WHERE attrelid = 'public.payment_transactions'::regclass
                AND attname = 'merchant_reference'
                AND NOT attisdropped
          )]
    ) THEN
        ALTER TABLE public.payment_transactions
            ADD CONSTRAINT uk_payment_transactions_merchant_reference
            UNIQUE (merchant_reference);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payment_transactions'::regclass
          AND conname = 'uk_payment_transactions_booking_kind_client_key'
    ) THEN
        ALTER TABLE public.payment_transactions
            ADD CONSTRAINT uk_payment_transactions_booking_kind_client_key
            UNIQUE (booking_id, kind, client_request_key);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payment_transactions'::regclass
          AND conname = 'ck_payment_transactions_processor_nonblank'
    ) THEN
        ALTER TABLE public.payment_transactions
            ADD CONSTRAINT ck_payment_transactions_processor_nonblank
            CHECK (TRIM(processor) <> '');
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payment_transactions'::regclass
          AND conname = 'ck_payment_transactions_merchant_ref_nonblank'
    ) THEN
        ALTER TABLE public.payment_transactions
            ADD CONSTRAINT ck_payment_transactions_merchant_ref_nonblank
            CHECK (TRIM(merchant_reference) <> '');
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payment_transactions'::regclass
          AND conname = 'ck_payment_transactions_expected_amount_pos'
    ) THEN
        ALTER TABLE public.payment_transactions
            ADD CONSTRAINT ck_payment_transactions_expected_amount_pos
            CHECK (expected_amount_vnd > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payment_transactions'::regclass
          AND conname = 'ck_payment_transactions_received_amount_pos'
    ) THEN
        ALTER TABLE public.payment_transactions
            ADD CONSTRAINT ck_payment_transactions_received_amount_pos
            CHECK (received_amount_vnd IS NULL OR received_amount_vnd > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payment_transactions'::regclass
          AND conname = 'ck_payment_transactions_processing_fee_nonneg'
    ) THEN
        ALTER TABLE public.payment_transactions
            ADD CONSTRAINT ck_payment_transactions_processing_fee_nonneg
            CHECK (processing_fee_vnd IS NULL OR processing_fee_vnd >= 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payment_transactions'::regclass
          AND conname = 'ck_payment_transactions_refund_due_nonneg'
    ) THEN
        ALTER TABLE public.payment_transactions
            ADD CONSTRAINT ck_payment_transactions_refund_due_nonneg
            CHECK (refund_due_vnd IS NULL OR refund_due_vnd >= 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payment_transactions'::regclass
          AND conname = 'ck_payment_transactions_refund_le_received'
    ) THEN
        ALTER TABLE public.payment_transactions
            ADD CONSTRAINT ck_payment_transactions_refund_le_received
            CHECK (refund_due_vnd IS NULL OR received_amount_vnd IS NULL OR refund_due_vnd <= received_amount_vnd);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payment_transactions'::regclass
          AND conname = 'ck_payment_transactions_succeeded_fields'
    ) THEN
        ALTER TABLE public.payment_transactions
            ADD CONSTRAINT ck_payment_transactions_succeeded_fields
            CHECK (
                status <> 'SUCCEEDED'
                OR (
                    received_amount_vnd IS NOT NULL
                    AND received_amount_vnd > 0
                    AND succeeded_at IS NOT NULL
                    AND allocation_status IS NOT NULL
                )
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payment_transactions'::regclass
          AND conname = 'ck_payment_transactions_allocation_only_succeeded'
    ) THEN
        ALTER TABLE public.payment_transactions
            ADD CONSTRAINT ck_payment_transactions_allocation_only_succeeded
            CHECK (allocation_status IS NULL OR status = 'SUCCEEDED');
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payment_transactions'::regclass
          AND conname = 'ck_payment_transactions_return_required_refund'
    ) THEN
        ALTER TABLE public.payment_transactions
            ADD CONSTRAINT ck_payment_transactions_return_required_refund
            CHECK (
                allocation_status IS NULL
                OR allocation_status <> 'RETURN_REQUIRED'
                OR (
                    status = 'SUCCEEDED'
                    AND refund_due_vnd IS NOT NULL
                    AND received_amount_vnd IS NOT NULL
                    AND refund_due_vnd = received_amount_vnd
                    AND refund_reason IS NOT NULL
                )
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payment_transactions'::regclass
          AND conname = 'ck_payment_transactions_refund_reason_requires_due'
    ) THEN
        ALTER TABLE public.payment_transactions
            ADD CONSTRAINT ck_payment_transactions_refund_reason_requires_due
            CHECK (refund_reason IS NULL OR (refund_due_vnd IS NOT NULL AND refund_due_vnd > 0));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.payment_transactions'::regclass
          AND conname = 'ck_payment_transactions_external_id_valid'
    ) THEN
        ALTER TABLE public.payment_transactions
            ADD CONSTRAINT ck_payment_transactions_external_id_valid
            CHECK (external_transaction_id IS NULL OR (TRIM(external_transaction_id) <> '' AND external_transaction_id <> '0'));
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 3. Idempotent UNIQUE & CHECK constraints on gateway_events
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.gateway_events'::regclass
          AND conname = 'uk_gateway_events_processor_event_key'
    ) THEN
        ALTER TABLE public.gateway_events
            ADD CONSTRAINT uk_gateway_events_processor_event_key
            UNIQUE (processor, event_key);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.gateway_events'::regclass
          AND conname = 'ck_gateway_events_processor_nonblank'
    ) THEN
        ALTER TABLE public.gateway_events
            ADD CONSTRAINT ck_gateway_events_processor_nonblank
            CHECK (TRIM(processor) <> '');
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.gateway_events'::regclass
          AND conname = 'ck_gateway_events_event_key_nonblank'
    ) THEN
        ALTER TABLE public.gateway_events
            ADD CONSTRAINT ck_gateway_events_event_key_nonblank
            CHECK (TRIM(event_key) <> '');
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.gateway_events'::regclass
          AND conname = 'ck_gateway_events_applied_processed_at'
    ) THEN
        ALTER TABLE public.gateway_events
            ADD CONSTRAINT ck_gateway_events_applied_processed_at
            CHECK (processing_status <> 'APPLIED' OR processed_at IS NOT NULL);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.gateway_events'::regclass
          AND conname = 'ck_gateway_events_payment_no_refund_link'
    ) THEN
        ALTER TABLE public.gateway_events
            ADD CONSTRAINT ck_gateway_events_payment_no_refund_link
            CHECK (event_type <> 'PAYMENT' OR refund_id IS NULL);
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 4. Partial UNIQUE indexes (PostgreSQL-specific; NOT created by ddl-auto=update)
-- -----------------------------------------------------------------------------

-- 4a. Unique gateway transaction ID per processor when a real external ID exists (excludes NULL, blank, and VNPay '0')
CREATE UNIQUE INDEX IF NOT EXISTS uk_payment_transactions_processor_external_tx_id
    ON public.payment_transactions (processor, external_transaction_id)
    WHERE external_transaction_id IS NOT NULL
      AND btrim(external_transaction_id) <> ''
      AND external_transaction_id <> '0';

-- 4b. At most ONE open/in-flight payment attempt (CREATED / PENDING / UNKNOWN) per (booking_id, kind)
CREATE UNIQUE INDEX IF NOT EXISTS uk_payment_transactions_one_open_per_booking_kind
    ON public.payment_transactions (booking_id, kind)
    WHERE status IN ('CREATED', 'PENDING', 'UNKNOWN');

-- 4c. At most ONE SUCCEEDED + APPLIED payment per (booking_id, kind)
--     Duplicate / mismatched / late SUCCEEDED + RETURN_REQUIRED transactions remain allowed so real collected money is never lost.
CREATE UNIQUE INDEX IF NOT EXISTS uk_payment_transactions_one_applied_per_booking_kind
    ON public.payment_transactions (booking_id, kind)
    WHERE status = 'SUCCEEDED'
      AND allocation_status = 'APPLIED';

-- -----------------------------------------------------------------------------
-- 5. Supporting query indexes (database-design-final.md Section 9)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_payment_transactions_booking_kind_status
    ON public.payment_transactions (booking_id, kind, status);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_status_created_at
    ON public.payment_transactions (status, created_at);

CREATE INDEX IF NOT EXISTS idx_gateway_events_status_received_at
    ON public.gateway_events (processing_status, received_at);

CREATE INDEX IF NOT EXISTS idx_gateway_events_payment_transaction_id
    ON public.gateway_events (payment_transaction_id);

CREATE INDEX IF NOT EXISTS idx_gateway_events_refund_id
    ON public.gateway_events (refund_id);

CREATE INDEX IF NOT EXISTS idx_gateway_events_merchant_reference
    ON public.gateway_events (merchant_reference);

COMMIT;

-- =============================================================================
-- Diagnostic read-only queries (run manually if Section 1 reports violations):
-- =============================================================================
-- -- Duplicate (booking_id, kind, client_request_key):
-- SELECT booking_id, kind, client_request_key, array_agg(id ORDER BY id) AS ids
-- FROM payment_transactions GROUP BY booking_id, kind, client_request_key HAVING COUNT(*) > 1;
--
-- -- Multiple open attempts per (booking_id, kind):
-- SELECT booking_id, kind, array_agg(id ORDER BY id) AS ids
-- FROM payment_transactions WHERE status IN ('CREATED', 'PENDING', 'UNKNOWN')
-- GROUP BY booking_id, kind HAVING COUNT(*) > 1;
--
-- -- Multiple SUCCEEDED + APPLIED per (booking_id, kind):
-- SELECT booking_id, kind, array_agg(id ORDER BY id) AS ids
-- FROM payment_transactions WHERE status = 'SUCCEEDED' AND allocation_status = 'APPLIED'
-- GROUP BY booking_id, kind HAVING COUNT(*) > 1;
--
-- -- Invalid or duplicate external_transaction_id:
-- SELECT id, processor, external_transaction_id FROM payment_transactions
-- WHERE external_transaction_id IS NOT NULL AND (btrim(external_transaction_id) = '' OR external_transaction_id = '0');
-- SELECT processor, external_transaction_id, array_agg(id ORDER BY id) AS ids
-- FROM payment_transactions WHERE external_transaction_id IS NOT NULL AND btrim(external_transaction_id) <> '' AND external_transaction_id <> '0'
-- GROUP BY processor, external_transaction_id HAVING COUNT(*) > 1;
--
-- -- Duplicate gateway_events (processor, event_key):
-- SELECT processor, event_key, array_agg(id ORDER BY id) AS ids
-- FROM gateway_events GROUP BY processor, event_key HAVING COUNT(*) > 1;
