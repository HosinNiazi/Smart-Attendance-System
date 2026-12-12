-- 029 package 3: grade objections, official corrections, PKI and academic status
--
-- `migrate.js` re-runs every file on every run, so every statement below must be
-- idempotent.

/* ----------------------------- grade objections ---------------------------- */

CREATE TABLE IF NOT EXISTS grade_objections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  sheet_id UUID NOT NULL REFERENCES grade_sheets(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  term_id UUID REFERENCES academic_terms(id) ON DELETE SET NULL,
  grade_item_id UUID REFERENCES grade_items(id) ON DELETE SET NULL,
  item_title TEXT,
  current_score NUMERIC(6,2),
  requested_score NUMERIC(6,2),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'under_review', 'accepted', 'rejected', 'withdrawn')),
  response TEXT,
  responded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS grade_objections_org_idx
  ON grade_objections (organization_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS grade_objections_student_idx
  ON grade_objections (student_id, created_at DESC);

-- One open objection per student per component (or per course when no component
-- is named). Resolved objections are kept forever as history.
CREATE UNIQUE INDEX IF NOT EXISTS grade_objections_open_uidx
  ON grade_objections (
    student_id,
    sheet_id,
    COALESCE(grade_item_id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  WHERE status IN ('pending', 'under_review');

/* ------------------------------ academic status ---------------------------- */

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS academic_status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE students
  ADD COLUMN IF NOT EXISTS academic_status_updated_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'students'::regclass
       AND conname = 'students_academic_status_check'
  ) THEN
    ALTER TABLE students
      ADD CONSTRAINT students_academic_status_check
      CHECK (academic_status IN ('active', 'suspended', 'withdrawn', 'graduated'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS students_academic_status_idx
  ON students (organization_id, academic_status);

/* ------------------------- PKI signatures on transcripts ------------------- */

CREATE TABLE IF NOT EXISTS pki_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kid TEXT NOT NULL UNIQUE,
  algorithm TEXT NOT NULL DEFAULT 'RSA-SHA256',
  public_key TEXT NOT NULL,
  -- The private key is encrypted with AES-256-GCM before it ever reaches the
  -- database; the wrapping key is derived from the transcript signing secret.
  private_key_encrypted TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  retired_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS pki_keys_active_idx
  ON pki_keys (retired_at, created_at DESC);

ALTER TABLE transcripts
  ADD COLUMN IF NOT EXISTS pki_signature TEXT;
ALTER TABLE transcripts
  ADD COLUMN IF NOT EXISTS pki_key_id TEXT;
ALTER TABLE transcripts
  ADD COLUMN IF NOT EXISTS pki_algorithm TEXT;
ALTER TABLE transcripts
  ADD COLUMN IF NOT EXISTS correction_reason TEXT;

ALTER TABLE grade_sheets
  ADD COLUMN IF NOT EXISTS pki_signature TEXT;
ALTER TABLE grade_sheets
  ADD COLUMN IF NOT EXISTS pki_key_id TEXT;
ALTER TABLE grade_sheets
  ADD COLUMN IF NOT EXISTS pki_algorithm TEXT;

CREATE INDEX IF NOT EXISTS transcripts_key_idx
  ON transcripts (pki_key_id);

/* --------------------- correction action in score history ------------------ */

DO $$
DECLARE
  con RECORD;
  def TEXT;
BEGIN
  FOR con IN
    SELECT conname, pg_get_constraintdef(oid) AS def
      FROM pg_constraint
     WHERE conrelid = 'grade_score_history'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ~ 'action'
  LOOP
    IF position('correction' IN con.def) = 0 THEN
      EXECUTE format('ALTER TABLE grade_score_history DROP CONSTRAINT %I', con.conname);
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'grade_score_history'::regclass
       AND conname = 'grade_score_history_action_check'
  ) THEN
    ALTER TABLE grade_score_history
      ADD CONSTRAINT grade_score_history_action_check
      CHECK (action IN ('save', 'clear', 'import', 'attendance', 'correction'));
  END IF;
END $$;
