-- 027 grade & transcript data integrity
--
-- Package 1 of the grades roadmap: make published transcripts genuinely
-- immutable, guarantee a single current term and keep an audit trail of every
-- score change.
--
-- `migrate.js` re-runs every file on every run, so every statement below must be
-- idempotent.

/* --------------------------- one current term ------------------------------ */

-- Older data (or a race) can leave more than one current term per faculty. Keep
-- only the newest one before the partial unique index is created.
UPDATE academic_terms AS t
   SET is_current = false
 WHERE t.is_current = true
   AND t.id NOT IN (
     SELECT DISTINCT ON (organization_id) id
       FROM academic_terms
      WHERE is_current = true
      ORDER BY organization_id, created_at DESC NULLS LAST, id
   );

CREATE UNIQUE INDEX IF NOT EXISTS academic_terms_current_uidx
  ON academic_terms (organization_id)
  WHERE is_current = true;

/* ----------------------- versioned transcript snapshots -------------------- */

-- A transcript used to be one row per (student, term) that was overwritten in
-- place. Now every re-issue creates a new version and archives the previous
-- one, so a printed transcript can never silently change.
ALTER TABLE transcripts
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE transcripts
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE transcripts
  ADD COLUMN IF NOT EXISTS superseded_at TIMESTAMPTZ;
ALTER TABLE transcripts
  ADD COLUMN IF NOT EXISTS reissue_reason TEXT;

-- Drop the old UNIQUE (student_id, term_id) constraint (its name is generated,
-- so look it up instead of guessing).
DO $$
DECLARE
  con RECORD;
BEGIN
  FOR con IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'transcripts'::regclass
       AND contype = 'u'
       AND pg_get_constraintdef(oid) ~ 'student_id.*term_id'
  LOOP
    EXECUTE format('ALTER TABLE transcripts DROP CONSTRAINT %I', con.conname);
  END LOOP;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'transcripts'::regclass
       AND conname = 'transcripts_status_check'
  ) THEN
    ALTER TABLE transcripts
      ADD CONSTRAINT transcripts_status_check
      CHECK (status IN ('active', 'superseded'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS transcripts_student_term_version_uidx
  ON transcripts (student_id, term_id, version);

-- At most one active (current) transcript per student and term.
CREATE UNIQUE INDEX IF NOT EXISTS transcripts_active_uidx
  ON transcripts (student_id, term_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS transcripts_term_idx
  ON transcripts (organization_id, term_id, status);

/* --------------------------- grade score history --------------------------- */

CREATE TABLE IF NOT EXISTS grade_score_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  grade_item_id UUID REFERENCES grade_items(id) ON DELETE SET NULL,
  student_id UUID REFERENCES students(id) ON DELETE CASCADE,
  item_title TEXT,
  student_name TEXT,
  old_score NUMERIC(6,2),
  new_score NUMERIC(6,2),
  action TEXT NOT NULL CHECK (action IN ('save', 'clear', 'import')),
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS grade_score_history_course_idx
  ON grade_score_history (course_id, created_at DESC);
CREATE INDEX IF NOT EXISTS grade_score_history_student_idx
  ON grade_score_history (student_id, created_at DESC);
