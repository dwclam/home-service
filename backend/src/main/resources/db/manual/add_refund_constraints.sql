-- PAY-09. Run as a single transaction before starting with ddl-auto=validate.
BEGIN;

CREATE TABLE IF NOT EXISTS booking_refund_accounts (
    booking_id BIGINT PRIMARY KEY REFERENCES bookings(id),
    bank_name VARCHAR(100) NOT NULL CHECK (btrim(bank_name) <> ''),
    account_number_encrypted TEXT NOT NULL CHECK (btrim(account_number_encrypted) <> ''),
    account_holder_name VARCHAR(150) NOT NULL CHECK (btrim(account_holder_name) <> ''),
    submitted_by_customer_id BIGINT NOT NULL REFERENCES accounts(id),
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE refunds
    ADD COLUMN IF NOT EXISTS bank_name_snapshot VARCHAR(100),
    ADD COLUMN IF NOT EXISTS bank_account_number_encrypted_snapshot TEXT,
    ADD COLUMN IF NOT EXISTS bank_account_holder_name_snapshot VARCHAR(150),
    ADD COLUMN IF NOT EXISTS failure_code VARCHAR(40);

DO $$
DECLARE
    rule RECORD;
    invalid_rows BOOLEAN;
BEGIN
    FOR rule IN SELECT * FROM (VALUES
        ('ck_refunds_processor_nonblank', $check$TRIM(processor) <> ''$check$),
        ('ck_refunds_merchant_ref_nonblank', $check$TRIM(merchant_refund_reference) <> ''$check$),
        ('ck_refunds_amount_pos', $check$amount_vnd > 0$check$),
        ('ck_refunds_settled_amount_pos', $check$settled_amount_vnd IS NULL OR settled_amount_vnd > 0$check$),
        ('ck_refunds_fee_nonneg', $check$processing_fee_vnd IS NULL OR processing_fee_vnd >= 0$check$),
        ('ck_refunds_succeeded_fields', $check$status <> 'SUCCEEDED' OR (settled_amount_vnd IS NOT NULL AND settled_amount_vnd > 0 AND settled_at IS NOT NULL)$check$),
        ('ck_refunds_settled_only_succeeded', $check$status = 'SUCCEEDED' OR (settled_amount_vnd IS NULL AND settled_at IS NULL)$check$),
        ('ck_refunds_external_id_nonblank', $check$external_refund_id IS NULL OR TRIM(external_refund_id) <> ''$check$)
    ) AS rules(name, expression)
    LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'refunds'::regclass AND conname = rule.name) THEN
            EXECUTE format('SELECT EXISTS (SELECT 1 FROM refunds WHERE NOT (%s))', rule.expression) INTO invalid_rows;
            IF invalid_rows THEN
                RAISE EXCEPTION 'Review legacy refunds violating % before applying PAY-09', rule.name;
            END IF;
            EXECUTE format('ALTER TABLE refunds ADD CONSTRAINT %I CHECK (%s)', rule.name, rule.expression);
        END IF;
    END LOOP;

    IF EXISTS (SELECT 1 FROM refunds WHERE status IN ('PENDING', 'UNKNOWN')
               GROUP BY payment_transaction_id HAVING count(*) > 1) THEN
        RAISE EXCEPTION 'Review multiple open refunds on the same payment before applying PAY-09';
    END IF;
    IF EXISTS (SELECT 1 FROM refunds WHERE external_refund_id IS NOT NULL AND btrim(external_refund_id) <> ''
               GROUP BY processor, external_refund_id HAVING count(*) > 1) THEN
        RAISE EXCEPTION 'Review duplicate external refund IDs before applying PAY-09';
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uk_refunds_processor_external_refund_id
    ON refunds (processor, external_refund_id)
    WHERE external_refund_id IS NOT NULL AND btrim(external_refund_id) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uk_refunds_one_open_per_payment_tx
    ON refunds (payment_transaction_id) WHERE status IN ('PENDING', 'UNKNOWN');
CREATE INDEX IF NOT EXISTS idx_refunds_payment_status ON refunds (payment_transaction_id, status);
CREATE INDEX IF NOT EXISTS idx_refunds_status_requested_at ON refunds (status, requested_at);

COMMIT;
